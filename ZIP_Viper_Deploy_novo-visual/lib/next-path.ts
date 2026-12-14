// Deep-link seguro pós-login (?next=/studio): só caminho interno,
// nunca URL externa/protocol-relative (open-redirect) nem de volta
// para login/cadastro (loop).
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw) return "/";
  let v = raw.trim();
  try {
    v = decodeURIComponent(v);
  } catch {
    return "/";
  }
  if (!v.startsWith("/") || v.startsWith("//") || v.includes("\\") || v.length > 200) return "/";
  if (/[\u0000-\u001f]/.test(v)) return "/";
  const pathOnly = v.split(/[?#]/)[0];
  if (pathOnly === "/login" || pathOnly === "/cadastro") return "/";
  return v;
}

export function nextFromLocation(): string {
  try {
    return safeNextPath(new URLSearchParams(window.location.search).get("next"));
  } catch {
    return "/";
  }
}
