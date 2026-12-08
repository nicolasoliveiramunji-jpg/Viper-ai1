// Persistencia local (navegador) como fallback quando o Supabase ainda nao esta configurado.
// Quando o Supabase estiver configurado, as tabelas do supabase/schema.sql passam a ser a fonte.
export function load<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) as T : fallback; } catch { return fallback; }
}
export function save(key: string, value: unknown) { if (typeof window !== "undefined") localStorage.setItem(key, JSON.stringify(value)); }
