// Decoder mínimo do protobuf do webcast/im/fetch do TikTok (chat da
// LIVE), sem dependência nova. Usado só pela rota /api/live-jubileu.
// FetchResponse: 1=messages[], 2=cursor, 5=internalExt.
// Message: 1=method, 2=payload, 6=isHistory.
// WebcastChatMessage: 2=user, 3=content. User: 3=nickName, 38=uniqueId.

export type LiveComment = { user: string; text: string };

type Field = { no: number; wire: number; varint?: number; bytes?: Uint8Array };

function readVarint(buf: Uint8Array, pos: number): [number, number] {
  // Número comum basta: só lemos tags, tamanhos e flags pequenos
  // (ids grandes são ignorados; precisão além de 2^53 não importa aqui).
  let result = 0;
  let shift = 0;
  let i = pos;
  while (i < buf.length) {
    const b = buf[i++];
    result += (b & 0x7f) * 2 ** shift;
    if (!(b & 0x80)) break;
    shift += 7;
    if (shift > 63) break;
  }
  return [result, i];
}

function parseFields(buf: Uint8Array): Field[] {
  const fields: Field[] = [];
  let pos = 0;
  while (pos < buf.length) {
    const [tag, afterTag] = readVarint(buf, pos);
    pos = afterTag;
    const no = Math.floor(tag / 8);
    const wire = tag % 8;
    if (no <= 0) break;
    if (wire === 0) {
      const [v, next] = readVarint(buf, pos);
      pos = next;
      fields.push({ no, wire, varint: v });
    } else if (wire === 2) {
      const [len, afterLen] = readVarint(buf, pos);
      pos = afterLen;
      const n = Number(len);
      if (n < 0 || pos + n > buf.length) break;
      fields.push({ no, wire, bytes: buf.subarray(pos, pos + n) });
      pos += n;
    } else if (wire === 1) {
      pos += 8;
    } else if (wire === 5) {
      pos += 4;
    } else {
      break;
    }
  }
  return fields;
}

const decoder = new TextDecoder("utf-8", { fatal: false });
function asString(f?: Field): string {
  return f?.bytes ? decoder.decode(f.bytes) : "";
}
function field(fields: Field[], no: number): Field | undefined {
  return fields.find((f) => f.no === no);
}

/** Nome de quem comentou: uniqueId (38) ou apelido (3) do objeto User. */
function userName(userBytes?: Uint8Array): string {
  if (!userBytes) return "alguém";
  const fields = parseFields(userBytes);
  const unique = asString(field(fields, 38)).trim();
  if (unique) return unique;
  const nick = asString(field(fields, 3)).trim();
  if (nick) return nick;
  // Último recurso: primeira string curta e legível do objeto.
  for (const f of fields) {
    if (f.wire !== 2 || !f.bytes || f.bytes.length > 40) continue;
    const s = asString(f).trim();
    if (s && /^[A-Za-zÀ-ÿ0-9._\- ]+$/.test(s)) return s;
  }
  return "alguém";
}

/**
 * FetchResponse: 1=messages[], 2=cursor, 5=internalExt.
 * Message: 1=method, 2=payload, 6=isHistory.
 * WebcastChatMessage: 2=user, 3=content.
 */
export function decodeFetch(buf: Uint8Array): {
  comments: LiveComment[];
  cursor: string;
  ext: string;
} {
  const top = parseFields(buf);
  const comments: LiveComment[] = [];
  for (const msg of top.filter((f) => f.no === 1 && f.bytes)) {
    const m = parseFields(msg.bytes!);
    if (asString(field(m, 1)) !== "WebcastChatMessage") continue;
    if (field(m, 6)?.varint) continue; // histórico: não responder comentário velho
    const payload = field(m, 2)?.bytes;
    if (!payload) continue;
    const chat = parseFields(payload);
    const text = asString(field(chat, 3)).trim();
    if (!text) continue;
    comments.push({ user: userName(field(chat, 2)?.bytes), text: text.slice(0, 200) });
  }
  return {
    comments: comments.slice(-30),
    cursor: asString(field(top, 2)),
    ext: asString(field(top, 5)),
  };
}

