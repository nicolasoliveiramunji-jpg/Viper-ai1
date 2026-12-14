// Servidor — assinatura de imagem (magic bytes). Content-type declarado
// é forjável; a foto só entra se os bytes forem mesmo JPEG/PNG/WebP
// (auditoria 2026-12-14, M4). Fonte única: Studio photos, avatar e foto
// do cardápio usam esta função. Nunca importar em componente cliente
// (usa Buffer).

export type SniffedImageType = "image/jpeg" | "image/png" | "image/webp";

export function sniffImage(buf: Buffer): SniffedImageType | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return "image/png";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP")
    return "image/webp";
  return null;
}

export function extForImageType(contentType: SniffedImageType): string {
  return contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
}
