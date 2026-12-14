// Servidor — rate-limit em memória por chave (uid/IP), janela deslizante.
// Primeira camada anti-abuso das rotas caras (Hunter, Grupos, YouTube,
// cidades/geo): na Vercel cada instância tem o seu mapa, então o limite
// real é limite × instâncias e zera no cold start — é um freio, não uma
// proteção de custo absoluta (auditoria 2026-12-14, M6). Nunca importar
// em componente cliente.

const hits = new Map<string, number[]>();

/** true quando a chave já estourou `max` chamadas na janela `windowMs`. */
export function rateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  // Limpeza oportunista para o mapa não crescer sem fim.
  if (hits.size > 5000) {
    for (const [k, v] of Array.from(hits.entries())) {
      if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k);
    }
  }
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  return false;
}

/** IP do cliente atrás do proxy da Vercel (primeiro de x-forwarded-for). */
export function clientIp(req: Request): string {
  const first = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim();
  return first || req.headers.get("x-real-ip")?.trim() || "unknown";
}
