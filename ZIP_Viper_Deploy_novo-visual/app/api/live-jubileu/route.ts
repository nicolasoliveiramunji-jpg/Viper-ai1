// GET /api/live-jubileu?user=@fulano[&room=&cursor=&ext=]
// Leitor de comentários da LIVE do TikTok por POLLING (serverless):
// a página /live-jubileu chama esta rota a cada ~3,5 s e recebe só os
// comentários novos. Sem estado no servidor: room/cursor/ext viajam
// com o cliente entre uma chamada e outra.
//
// Como funciona (método público, sem login/senha/cookie):
//  1. api-live/user/room resolve @ -> roomId e se está ao vivo;
//  2. webcast/im/fetch devolve as mensagens novas em protobuf
//     (decodificado na mão aqui, sem dependência nova).
// Honesto: o TikTok não tem API oficial pública de chat de LIVE.
// Isto é só LEITURA do chat público pelo @ — não manda mensagem, não
// usa conta nenhuma. Pode quebrar se o TikTok mudar o protocolo ou
// bloquear o IP do servidor; nesse caso a rota devolve erro claro e
// a aula da página continua rodando (DEMO também funciona sempre).
import { NextResponse } from "next/server";
import { rateLimited, clientIp } from "../../../lib/rate-limit";
import { decodeFetch, type LiveComment } from "../../../lib/live-jubileu-protobuf";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/* ---------- TikTok (leitura pública) ---------- */

async function fetchWithTimeout(url: string, referer: string, ms = 9000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      cache: "no-store",
      headers: {
        "User-Agent": UA,
        Accept: "*/*",
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        Referer: referer,
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function resolveRoom(
  user: string
): Promise<{ roomId: string; live: boolean } | { error: string }> {
  const url =
    "https://www.tiktok.com/api-live/user/room/?aid=1988&sourceType=54&uniqueId=" +
    encodeURIComponent(user);
  let res: Response;
  try {
    res = await fetchWithTimeout(url, `https://www.tiktok.com/@${user}/live`);
  } catch {
    return { error: "Não consegui falar com o TikTok agora. A aula continua; tento de novo já já." };
  }
  if (!res.ok) {
    return { error: `TikTok respondeu ${res.status} ao procurar a live. A aula continua.` };
  }
  let data: any;
  try {
    data = await res.json();
  } catch {
    return { error: "Resposta estranha do TikTok ao procurar a live. A aula continua." };
  }
  const roomId = String(data?.data?.user?.roomId ?? "0");
  const status = Number(data?.data?.liveRoom?.status ?? data?.data?.user?.status ?? 0);
  // status 2 = ao vivo; roomId "0" = sem live.
  if (!roomId || roomId === "0") return { roomId: "", live: false };
  return { roomId, live: status === 2 || status === 0 };
}

async function fetchComments(
  user: string,
  roomId: string,
  cursor: string,
  ext: string
): Promise<{ comments: LiveComment[]; cursor: string; ext: string } | { error: string }> {
  const params = new URLSearchParams({
    aid: "1988",
    app_language: "pt-BR",
    browser_language: "pt-BR",
    browser_name: "Mozilla",
    browser_online: "true",
    browser_platform: "Win32",
    browser_version:
      "5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    cookie_enabled: "true",
    cursor,
    device_platform: "web",
    did_rule: "3",
    fetch_rule: "1",
    internal_ext: ext,
    last_rtt: "0",
    live_id: "12",
    resp_content_type: "protobuf",
    room_id: roomId,
    screen_height: "1080",
    screen_width: "1920",
    tz_name: "America/Sao_Paulo",
    user_is_login: "false",
    version_code: "180800",
    webcast_language: "pt-BR",
    ws_direct: "1",
  });
  let res: Response;
  try {
    res = await fetchWithTimeout(
      `https://webcast.tiktok.com/webcast/im/fetch/?${params.toString()}`,
      `https://www.tiktok.com/@${user}/live`
    );
  } catch {
    return { error: "Leitor de comentários sem resposta agora. A aula continua." };
  }
  if (!res.ok) {
    return { error: `TikTok bloqueou a leitura dos comentários (${res.status}). A aula continua.` };
  }
  const buf = new Uint8Array(await res.arrayBuffer());
  if (!buf.length) return { comments: [], cursor, ext };
  try {
    const decoded = decodeFetch(buf);
    return {
      comments: decoded.comments,
      cursor: decoded.cursor || cursor,
      ext: decoded.ext || ext,
    };
  } catch {
    return { error: "Não entendi a resposta do chat agora. A aula continua." };
  }
}

/* ---------- rota ---------- */

const DEMO: LiveComment[] = [
  { user: "ana.souza", text: "me ensina como prospecta" },
  { user: "rafael.m", text: "eu quero" },
  { user: "pedro.h", text: "quanto custa?" },
  { user: "maria.clara", text: "funciona no celular?" },
  { user: "joao.vitor", text: "como funciona isso?" },
  { user: "lucas.m", text: "quero ser afiliado" },
  { user: "bia.r", text: "precisa aparecer?" },
];

export async function GET(req: Request) {
  const url = new URL(req.url);
  // DEMO: comentários de teste, sem TikTok (pra testar a página).
  if (url.searchParams.get("demo") === "1") {
    const n = Math.max(0, Number(url.searchParams.get("n") ?? 0) || 0);
    return json({ ok: true, demo: true, live: true, comments: [DEMO[n % DEMO.length]] });
  }

  // Polling legítimo é ~1 chamada/3,5s por aparelho; freio anti-abuso.
  if (rateLimited(`live-jubileu:${clientIp(req)}`, 40, 60_000)) {
    return json({ ok: false, error: "Calma aí, muitas chamadas. Espera um pouco." }, 429);
  }

  const rawUser = (url.searchParams.get("user") ?? "").trim();
  const user = rawUser
    .replace(/^https?:\/\/(www\.)?tiktok\.com\/@?/i, "")
    .replace(/^@/, "")
    .split(/[/?#]/)[0]
    .trim();
  if (!/^[A-Za-z0-9._-]{2,30}$/.test(user)) {
    return json({ ok: false, error: "Cola teu @ do TikTok certinho, mano." }, 400);
  }

  let roomId = (url.searchParams.get("room") ?? "").replace(/\D/g, "").slice(0, 25);
  const cursor = (url.searchParams.get("cursor") ?? "").slice(0, 500);
  const ext = (url.searchParams.get("ext") ?? "").slice(0, 2000);

  if (!roomId) {
    const resolved = await resolveRoom(user);
    if ("error" in resolved) return json({ ok: false, live: false, error: resolved.error });
    if (!resolved.live || !resolved.roomId) {
      return json({
        ok: true,
        live: false,
        room: "",
        comments: [],
        msg: `@${user} ainda não está ao vivo. Começa a live no TikTok que eu conecto sozinho.`,
      });
    }
    roomId = resolved.roomId;
  }

  const fetched = await fetchComments(user, roomId, cursor, ext);
  if ("error" in fetched) {
    // Mantém a sala: a próxima tentativa continua de onde parou.
    return json({ ok: false, live: true, room: roomId, cursor, ext, error: fetched.error });
  }
  return json({
    ok: true,
    live: true,
    room: roomId,
    cursor: fetched.cursor,
    ext: fetched.ext,
    comments: fetched.comments,
    msg: cursor ? undefined : `Conectado nos comentários de @${user} 💬`,
  });
}
