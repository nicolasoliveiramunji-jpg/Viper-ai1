// Camada de dados da plataforma: usa o SUPABASE (tabelas leads, sales, goals, searches, com RLS por usuário)
// quando há login; sem Supabase configurado, cai no armazenamento local do navegador (modo demonstração).
// Nenhum dado é inventado: tudo que aparece nas telas vem daqui.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabase } from "./supabase";
import { load, save } from "./store";
import { withTimeout, SLOW_NETWORK_MSG } from "./timeout";
import type { Sale } from "./stats";

export type Period = "Dia" | "Semana" | "Mês";
export type Goal = { id?: string; name: string; value: number; period: Period; deadline?: string };
export type LeadRec = {
  id: string; name: string; niche: string; city: string; state?: string; phone?: string; whatsapp?: string; instagram?: string; website?: string;
  rating?: number; reviews?: number; hasSite?: boolean; score?: number; scoreReasons?: string[]; stage: string; createdAt?: string;
};
export type SearchRec = { id: string; niche: string; city: string; state?: string; count: number; at: string };
export type Activity = { id: string; kind: "sale" | "lead" | "search"; title: string; detail: string; at: string };
export const STAGES: [string, string][] = [["Novo lead", "#6f7f77"], ["Contato feito", "#4cc9f0"], ["Proposta enviada", "#a78bfa"], ["Negociação", "#ffc24d"], ["Aguardando resposta", "#fb923c"], ["Cliente conquistado", "#2bf09a"], ["Perdido", "#ff4d5e"]];

type Ctx = { sb: SupabaseClient; uid: string } | null;
/**
 * CORRIGIDO (2026-12-09): `getSession()` faz rede (e pode tentar renovar
 * o token). Sem prazo, uma sessão travada deixava TODA a Home presa no
 * esqueleto. Agora, se a sessão não responder em 5 s, tratamos como
 * "sem sessão" e a tela cai para os dados locais, em vez de travar.
 */
async function ctx(): Promise<Ctx> {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data } = await withTimeout(sb.auth.getSession(), 5000, SLOW_NETWORK_MSG);
    const uid = data.session?.user.id;
    return uid ? { sb, uid } : null;
  } catch {
    return null;
  }
}
/** Consulta ao Supabase com prazo duro (8 s): nunca deixa a tela esperando para sempre. */
async function timed<T>(p: PromiseLike<T>, ms = 8000): Promise<T> {
  return withTimeout(Promise.resolve(p), ms, SLOW_NETWORK_MSG);
}
export async function dataSource(): Promise<"supabase" | "local"> { return (await ctx()) ? "supabase" : "local"; }
const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message); };
const newId = () => "l-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---- Migração única: dados que já estavam salvos neste navegador sobem para a conta ---- */
const migrated = new Map<string, Promise<void>>();
/**
 * CORRIGIDO (2026-12-09): a migração rodava ANTES de toda leitura de
 * vendas/leads/metas e qualquer falha ou lentidão nela travava a tela
 * inteira (a Home aguarda `listSales` + `listLeads`, que aguardam a
 * migração). Agora ela é best-effort: tem prazo de 6 s e, se falhar ou
 * demorar, só avisa no console e a leitura do banco segue normalmente —
 * os dados locais ficam para tentar migrar na próxima abertura.
 */
async function ensureMigratedSafe(c: NonNullable<Ctx>): Promise<void> {
  try {
    await withTimeout(ensureMigrated(c), 6000, "Migração de dados locais demorou demais.");
  } catch (e) {
    console.warn("[viper] migração local adiada (leitura do banco segue):", e instanceof Error ? e.message : e);
  }
}
function ensureMigrated(c: NonNullable<Ctx>): Promise<void> {
  const flag = `viper_migrated_${c.uid}`;
  let p = migrated.get(c.uid);
  if (!p) {
    p = (async () => {
      if (load<string>(flag, "") === "1") return;
      const sales = load<Sale[]>("viper_sales", []); const goals = load<Goal[]>("viper_goals", []); const leads = load<any[]>("viper_leads", []);
      if (sales.length) fail((await timed(c.sb.from("sales").insert(sales.map(s => ({ user_id: c.uid, client_name: s.client, amount_cents: Math.round((s.amount || 0) * 100), payment_method: s.method, sale_date: s.date }))))).error);
      if (goals.length) fail((await timed(c.sb.from("goals").insert(goals.map(g => ({ user_id: c.uid, name: g.name, value_cents: Math.round(g.value * 100), period: g.period, deadline: g.deadline || null }))))).error);
      if (leads.length) fail((await timed(c.sb.from("leads").insert(leads.map(l => ({ user_id: c.uid, name: l.name, niche: l.niche, city: l.city, score: l.score ?? 0, stage: l.stage ?? "Novo lead" }))))).error);
      save(flag, "1");
    })().catch((e) => { migrated.delete(c.uid); throw e; });
    migrated.set(c.uid, p);
  }
  return p;
}

/* ---- Vendas ---- */
export async function listSales(): Promise<Sale[]> {
  const c = await ctx();
  if (!c) return load<Sale[]>("viper_sales", []);
  await ensureMigratedSafe(c);
  const { data, error } = await timed(c.sb.from("sales").select("id,client_name,amount_cents,payment_method,sale_date").order("sale_date", { ascending: true }));
  fail(error);
  return (data ?? []).map((r: any) => ({ id: r.id, client: r.client_name, amount: (r.amount_cents ?? 0) / 100, method: r.payment_method ?? "", date: r.sale_date }));
}
export async function addSale(s: Sale): Promise<void> {
  const c = await ctx();
  if (!c) { save("viper_sales", [...load<Sale[]>("viper_sales", []), s]); return; }
  fail((await timed(c.sb.from("sales").insert({ user_id: c.uid, client_name: s.client, amount_cents: Math.round(s.amount * 100), payment_method: s.method, sale_date: s.date }))).error);
}

/* ---- Metas ---- */
export async function listGoals(): Promise<Goal[]> {
  const c = await ctx();
  if (!c) {
    const raw = load<Goal[]>("viper_goals", []);
    if (raw.some(g => !g.id)) { const fixed = raw.map(g => g.id ? g : { ...g, id: newId() }); save("viper_goals", fixed); return fixed; }
    return raw;
  }
  await ensureMigratedSafe(c);
  const { data, error } = await timed(c.sb.from("goals").select("id,name,value_cents,period,deadline").order("created_at", { ascending: true }));
  fail(error);
  return (data ?? []).map((r: any) => ({ id: r.id, name: r.name, value: (r.value_cents ?? 0) / 100, period: r.period, deadline: r.deadline ?? undefined }));
}
export async function addGoal(g: Goal): Promise<void> {
  const c = await ctx();
  if (!c) { save("viper_goals", [...load<Goal[]>("viper_goals", []), { ...g, id: newId() }]); return; }
  fail((await timed(c.sb.from("goals").insert({ user_id: c.uid, name: g.name, value_cents: Math.round(g.value * 100), period: g.period, deadline: g.deadline || null }))).error);
}
export async function removeGoal(id: string): Promise<void> {
  const c = await ctx();
  if (!c) { save("viper_goals", load<Goal[]>("viper_goals", []).filter(g => g.id !== id)); return; }
  fail((await timed(c.sb.from("goals").delete().eq("id", id))).error);
}

/* ---- Leads ---- */
const fromRow = (r: any): LeadRec => ({ id: r.id, name: r.name, niche: r.niche ?? "", city: r.city ?? "", state: r.state ?? undefined, phone: r.phone ?? undefined, whatsapp: r.whatsapp ?? undefined, instagram: r.instagram ?? undefined, website: r.website ?? undefined, rating: r.rating ?? undefined, reviews: r.reviews ?? undefined, hasSite: r.has_site ?? undefined, score: r.score ?? undefined, scoreReasons: r.score_reasons ?? undefined, stage: r.stage ?? "Novo lead", createdAt: r.created_at });
export async function listLeads(): Promise<LeadRec[]> {
  const c = await ctx();
  if (!c) {
    const raw = load<any[]>("viper_leads", []);
    let changed = false;
    const out = raw.map(l => { if (!l.id) { changed = true; return { ...l, id: newId() }; } return l; });
    if (changed) save("viper_leads", out);
    return out.map(l => ({ ...l, stage: l.stage ?? "Novo lead" }));
  }
  await ensureMigratedSafe(c);
  const { data, error } = await timed(c.sb.from("leads").select("id,name,niche,city,state,phone,whatsapp,instagram,website,rating,reviews,has_site,score,score_reasons,stage,created_at").order("created_at", { ascending: false }));
  fail(error);
  return (data ?? []).map(fromRow);
}
/** Salva um lead (sem duplicar pelo nome). Devolve "created" ou "exists". */
export async function saveLead(l: Omit<LeadRec, "id" | "stage" | "createdAt">): Promise<"created" | "exists"> {
  const c = await ctx();
  if (!c) {
    const all = load<any[]>("viper_leads", []);
    if (all.some(x => x.name === l.name)) return "exists";
    save("viper_leads", [...all, { ...l, id: newId(), stage: "Novo lead", createdAt: new Date().toISOString() }]);
    return "created";
  }
  await ensureMigratedSafe(c);
  const ex = await timed(c.sb.from("leads").select("id").eq("name", l.name).limit(1));
  fail(ex.error);
  if (ex.data && ex.data.length) return "exists";
  fail((await timed(c.sb.from("leads").insert({ user_id: c.uid, name: l.name, niche: l.niche, city: l.city, state: l.state ?? null, phone: l.phone ?? null, whatsapp: l.whatsapp ?? null, instagram: l.instagram ?? null, website: l.website ?? null, rating: l.rating ?? null, reviews: l.reviews ?? 0, has_site: l.hasSite ?? false, score: l.score ?? 0, score_reasons: l.scoreReasons ?? null, stage: "Novo lead" }))).error);
  return "created";
}
export async function setLeadStage(id: string, stage: string): Promise<void> {
  const c = await ctx();
  if (!c) { save("viper_leads", load<any[]>("viper_leads", []).map(l => l.id === id ? { ...l, stage } : l)); return; }
  fail((await timed(c.sb.from("leads").update({ stage }).eq("id", id))).error);
}
/** Marca/desmarca que o lead já tem site gerado (coluna leads.has_site). */
export async function setLeadHasSite(id: string, hasSite: boolean): Promise<void> {
  const c = await ctx();
  if (!c) { save("viper_leads", load<any[]>("viper_leads", []).map(l => l.id === id ? { ...l, hasSite } : l)); return; }
  fail((await timed(c.sb.from("leads").update({ has_site: hasSite }).eq("id", id))).error);
}

/* ---- Buscas do Hunter ---- */
export async function recordSearch(niche: string, city: string, state: string, count: number): Promise<void> {
  const c = await ctx();
  if (!c) {
    save("viper_found", load<number>("viper_found", 0) + count);
    save("viper_searches", [...load<SearchRec[]>("viper_searches", []), { id: newId(), niche, city, state, count, at: new Date().toISOString() }].slice(-50));
    return;
  }
  fail((await timed(c.sb.from("searches").insert({ user_id: c.uid, niche, city, state, results_count: count }))).error);
}
export async function listSearches(): Promise<SearchRec[]> {
  const c = await ctx();
  if (!c) return load<SearchRec[]>("viper_searches", []);
  const { data, error } = await timed(c.sb.from("searches").select("id,niche,city,state,results_count,created_at").order("created_at", { ascending: false }).limit(200));
  fail(error);
  return (data ?? []).map((r: any) => ({ id: r.id, niche: r.niche ?? "", city: r.city ?? "", state: r.state ?? undefined, count: r.results_count ?? 0, at: r.created_at }));
}
export const totalFound = (s: SearchRec[]) => s.reduce((a, x) => a + x.count, 0);

/* ---- Atividade recente (vendas, leads e buscas reais) ---- */
export function buildActivity(sales: Sale[], leads: LeadRec[], searches: SearchRec[], limit = 8): Activity[] {
  const items: Activity[] = [
    ...sales.map((s, i): Activity => ({ id: "s" + (s.id ?? i), kind: "sale", title: `Venda para ${s.client}`, detail: `R$ ${s.amount.toFixed(2).replace(".", ",")} · ${s.method}`, at: s.date + "T12:00:00" })),
    ...leads.filter(l => l.createdAt).map((l): Activity => ({ id: "l" + l.id, kind: "lead", title: `Lead salvo: ${l.name}`, detail: `${l.niche} · ${l.city}`, at: l.createdAt! })),
    ...searches.map((s): Activity => ({ id: "q" + s.id, kind: "search", title: `Busca: ${s.niche}`, detail: `${s.city || s.state || "—"} · ${s.count} empresas`, at: s.at })),
  ];
  return items.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit);
}
