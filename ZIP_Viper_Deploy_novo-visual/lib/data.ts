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
  id: string; name: string; niche: string; city: string; state?: string; country?: string; phone?: string; whatsapp?: string; instagram?: string; website?: string;
  rating?: number | null; reviews?: number | null; hasSite?: boolean; has_published_site?: boolean; score?: number; scoreReasons?: string[]; stage: string; createdAt?: string;
  notes?: string; next_contact_at?: string; whatsappButton?: boolean; verifiedAt?: string;
};
/** Site publicado de um lead (tabela `sites`: id, lead_id, url, created_at). */
export type SiteRec = { id: string; leadId: string; url: string; createdAt?: string };
export type SearchRec = { id: string; niche: string; city: string; state?: string; country?: string; count: number; at: string };
export type Activity = { id: string; kind: "sale" | "lead" | "search"; title: string; detail: string; at: string };
export const STAGES: [string, string][] = [["Novo lead", "#7186a3"], ["Contato feito", "#4cc9f0"], ["Proposta enviada", "#a78bfa"], ["Negociação", "#ffc24d"], ["Aguardando resposta", "#fb923c"], ["Cliente conquistado", "#22d3ee"], ["Perdido", "#ff4d5e"]];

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
      if (load<string>(flag, "") === "1") return; // legado: tudo migrado
      // Flag POR TABELA: se metas falham, vendas já migradas não
      // duplicam na próxima tentativa (antes era tudo-ou-nada).
      const done = (t: string) => load<string>(`viper_migrated_${t}_${c.uid}`, "") === "1";
      const mark = (t: string) => save(`viper_migrated_${t}_${c.uid}`, "1");
      const sales = load<Sale[]>("viper_sales", []); const goals = load<Goal[]>("viper_goals", []); const leads = load<any[]>("viper_leads", []);
      if (!done("sales")) {
        if (sales.length) fail((await timed(c.sb.from("sales").insert(sales.map(s => ({ user_id: c.uid, client_name: s.client, amount_cents: Math.round((s.amount || 0) * 100), sale_date: s.date }))))).error);
        mark("sales");
      }
      if (!done("goals")) {
        if (goals.length) fail((await timed(c.sb.from("goals").insert(goals.map(g => ({ user_id: c.uid, name: g.name, value_cents: Math.round(g.value * 100), period: g.period, deadline: g.deadline || null }))))).error);
        mark("goals");
      }
      if (!done("leads")) {
        if (leads.length) fail((await timed(c.sb.from("leads").insert(leads.map(l => ({ user_id: c.uid, name: l.name, niche: l.niche, city: l.city, state: l.state ?? null, phone: l.phone ?? null, whatsapp: l.whatsapp ?? null, instagram: l.instagram ?? null, website: l.website ?? null, rating: l.rating ?? null, reviews: l.reviews ?? null, has_site: l.hasSite ?? false, score: l.score ?? null, score_reasons: l.scoreReasons ?? null, stage: l.stage ?? "Novo lead", notes: l.notes ?? null, next_contact_at: l.next_contact_at ?? null }))))).error);
        mark("leads");
      }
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
  const { data, error } = await timed(c.sb.from("sales").select("id,client_name,amount_cents,sale_date").eq("user_id", c.uid).order("sale_date", { ascending: true }).order("created_at", { ascending: true }));
  fail(error);
  return (data ?? []).map((r: any) => ({ id: r.id, client: r.client_name, amount: (r.amount_cents ?? 0) / 100, date: r.sale_date }));
}
/**
 * Registra uma venda e devolve a venda salva (com id do banco).
 * Sem campo de pagamento: registrar venda é só cliente/valor/data —
 * a coluna payment_method (nullable) não é mais enviada.
 * CORRIGIDO: com Supabase configurado e sessão indisponível, antes a
 * venda caía silenciosamente no armazenamento local e "sumia" na
 * próxima leitura do banco. Agora avisa para entrar de novo.
 */
export async function addSale(s: Sale): Promise<Sale> {
  const client = s.client.trim();
  if (!client) throw new Error("Informe o nome do cliente.");
  if (!Number.isFinite(s.amount) || s.amount <= 0) throw new Error("Informe um valor maior que zero.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date)) throw new Error("Informe a data da venda.");
  const todayLocal = new Date();
  const todayIso = `${todayLocal.getFullYear()}-${String(todayLocal.getMonth() + 1).padStart(2, "0")}-${String(todayLocal.getDate()).padStart(2, "0")}`;
  if (s.date > todayIso) throw new Error("A data da venda não pode ser no futuro.");
  const sale: Sale = { client, amount: Math.round(s.amount * 100) / 100, date: s.date };
  const c = await ctx();
  if (!c) {
    if (getSupabase()) throw new Error("Sua sessão expirou ou não respondeu. Entre de novo e registre a venda outra vez.");
    const local = { ...sale, id: newId() };
    save("viper_sales", [...load<Sale[]>("viper_sales", []), local]);
    return local;
  }
  const { data, error } = await timed(
    c.sb.from("sales")
      .insert({ user_id: c.uid, client_name: sale.client, amount_cents: Math.round(sale.amount * 100), sale_date: sale.date })
      .select("id,client_name,amount_cents,sale_date")
      .single()
  );
  fail(error);
  if (!data) throw new Error("A venda não foi confirmada pelo banco. Tente de novo.");
  return { id: data.id, client: data.client_name, amount: (data.amount_cents ?? 0) / 100, date: data.sale_date };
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
export async function updateGoal(id: string, g: { name: string; value: number; period: Period; deadline?: string }): Promise<void> {
  const c = await ctx();
  if (!c) { save("viper_goals", load<Goal[]>("viper_goals", []).map(x => x.id === id ? { ...x, name: g.name, value: g.value, period: g.period, deadline: g.deadline } : x)); return; }
  fail((await timed(c.sb.from("goals").update({ name: g.name, value_cents: Math.round(g.value * 100), period: g.period, deadline: g.deadline || null }).eq("id", id))).error);
}
export async function removeGoal(id: string): Promise<void> {
  const c = await ctx();
  if (!c) { save("viper_goals", load<Goal[]>("viper_goals", []).filter(g => g.id !== id)); return; }
  fail((await timed(c.sb.from("goals").delete().eq("id", id))).error);
}

/* ---- Leads ---- */
const fromRow = (r: any): LeadRec => ({ id: r.id, name: r.name, niche: r.niche ?? "", city: r.city ?? "", state: r.state ?? undefined, country: r.country ?? undefined, phone: r.phone ?? undefined, whatsapp: r.whatsapp ?? undefined, instagram: r.instagram ?? undefined, website: r.website ?? undefined, rating: r.rating ?? undefined, reviews: r.reviews ?? undefined, hasSite: r.has_site ?? undefined, has_published_site: r.has_published_site ?? undefined, score: r.score ?? undefined, scoreReasons: r.score_reasons ?? undefined, stage: r.stage ?? "Novo lead", createdAt: r.created_at, notes: r.notes ?? undefined, next_contact_at: r.next_contact_at ?? undefined, whatsappButton: typeof r.whatsapp_button === "boolean" ? r.whatsapp_button : undefined, verifiedAt: r.verified_at ?? undefined });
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
  // DEFENSIVO (2026-12-10): select("*") em vez da lista explícita de
  // colunas — as colunas novas (notes, next_contact_at) podem ainda não
  // existir no banco até o SQL de migração rodar; com "*", elas só não
  // aparecem e o fromRow trata como undefined, em vez de a leitura
  // inteira falhar com "column does not exist".
  const { data, error } = await timed(c.sb.from("leads").select("*").order("created_at", { ascending: false }));
  fail(error);
  return (data ?? []).map(fromRow);
}
/** Salva um lead (sem duplicar pelo nome + nicho + cidade). Devolve "created" ou "exists". */
export async function saveLead(l: Omit<LeadRec, "id" | "stage" | "createdAt">): Promise<"created" | "exists"> {
  const c = await ctx();
  if (!c) {
    const all = load<any[]>("viper_leads", []);
    if (all.some(x => x.name === l.name && x.niche === l.niche && x.city === l.city)) return "exists";
    save("viper_leads", [...all, { ...l, id: newId(), stage: "Novo lead", createdAt: new Date().toISOString() }]);
    return "created";
  }
  await ensureMigratedSafe(c);
  const ex = await timed(c.sb.from("leads").select("id").eq("user_id", c.uid).eq("name", l.name).eq("niche", l.niche).eq("city", l.city).limit(1));
  fail(ex.error);
  if (ex.data && ex.data.length) return "exists";
  // País do lead (Hunter mundial): tenta gravar `country`; se a coluna
  // ainda não existir no banco (migração SQL não rodada), regrava sem
  // ela em vez de quebrar o salvamento — o lead continua valendo.
  const row: any = { user_id: c.uid, name: l.name, niche: l.niche, city: l.city, state: l.state ?? null, country: l.country ?? null, phone: l.phone ?? null, whatsapp: l.whatsapp ?? null, instagram: l.instagram ?? null, website: l.website ?? null, rating: l.rating ?? null, reviews: l.reviews ?? null, has_site: l.hasSite ?? false, score: l.score ?? null, score_reasons: l.scoreReasons ?? null, stage: "Novo lead", notes: l.notes ?? null, next_contact_at: l.next_contact_at ?? null };
  let ins = await timed(c.sb.from("leads").insert(row));
  if (ins.error && isMissingColumn(ins.error)) { delete row.country; ins = await timed(c.sb.from("leads").insert(row)); }
  fail(ins.error);
  return "created";
}
export async function setLeadStage(id: string, stage: string): Promise<void> {
  const c = await ctx();
  if (!c) { save("viper_leads", load<any[]>("viper_leads", []).map(l => l.id === id ? { ...l, stage } : l)); return; }
  fail((await timed(c.sb.from("leads").update({ stage }).eq("id", id))).error);
}
/** Move vários leads para a mesma etapa em uma única operação. */
export async function setLeadsStage(ids: string[], stage: string): Promise<void> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (!unique.length) return;
  const c = await ctx();
  if (!c) {
    const selected = new Set(unique);
    save("viper_leads", load<any[]>("viper_leads", []).map(l => selected.has(l.id) ? { ...l, stage } : l));
    return;
  }
  fail((await timed(c.sb.from("leads").update({ stage }).in("id", unique))).error);
}
/** Exclui um ou vários leads da conta. A RLS limita a operação aos próprios leads. */
export async function deleteLeads(ids: string[]): Promise<void> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (!unique.length) return;
  const c = await ctx();
  if (!c) {
    const selected = new Set(unique);
    save("viper_leads", load<any[]>("viper_leads", []).filter(l => !selected.has(l.id)));
    return;
  }
  fail((await timed(c.sb.from("leads").delete().in("id", unique))).error);
}
/** Marca/desmarca que o lead já tem site gerado (coluna leads.has_site). */
export async function setLeadHasSite(id: string, hasSite: boolean): Promise<void> {
  const c = await ctx();
  if (!c) { save("viper_leads", load<any[]>("viper_leads", []).map(l => l.id === id ? { ...l, hasSite } : l)); return; }
  fail((await timed(c.sb.from("leads").update({ has_site: hasSite }).eq("id", id))).error);
}
/**
 * Marca/desmarca que o lead tem site PUBLICADO online (coluna
 * leads.has_published_site). Chamado pelo Studio em publish() SÓ quando
 * a publicação dá certo — nunca em download(). Se a coluna ainda não
 * existir (migração SQL não rodada), só avisa no console e a publicação
 * continua valendo (a tabela `sites` é a fonte da verdade).
 */
export async function setLeadHasPublishedSite(id: string, published: boolean): Promise<void> {
  const c = await ctx();
  if (!c) { save("viper_leads", load<any[]>("viper_leads", []).map(l => l.id === id ? { ...l, has_published_site: published } : l)); return; }
  try {
    fail((await timed(c.sb.from("leads").update({ has_published_site: published }).eq("id", id))).error);
  } catch (e) {
    if (isMissingColumn(e)) { console.warn("[viper] coluna leads.has_published_site ainda não existe — publicação registrada só na tabela sites."); return; }
    throw e;
  }
}

/** Erro de coluna inexistente (migração SQL ainda não rodada) — vira mensagem amigável na tela. */
function isMissingColumn(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e);
  return /column|Could not find/i.test(m);
}
/** Salva a anotação de um lead (coluna leads.notes). */
export async function updateLeadNotes(id: string, notes: string): Promise<void> {
  const c = await ctx();
  if (!c) { save("viper_leads", load<any[]>("viper_leads", []).map(l => l.id === id ? { ...l, notes } : l)); return; }
  try {
    fail((await timed(c.sb.from("leads").update({ notes }).eq("id", id))).error);
  } catch (e) {
    if (isMissingColumn(e)) throw new Error("As anotações ainda não estão ativas no banco — rode o SQL de migração (leads.notes) e tente de novo.");
    throw e;
  }
}
/** Define (ou limpa, com null) a data do próximo contato (coluna leads.next_contact_at). */
export async function updateLeadNextContact(id: string, date: string | null): Promise<void> {
  const c = await ctx();
  if (!c) { save("viper_leads", load<any[]>("viper_leads", []).map(l => l.id === id ? { ...l, next_contact_at: date ?? undefined } : l)); return; }
  try {
    fail((await timed(c.sb.from("leads").update({ next_contact_at: date }).eq("id", id))).error);
  } catch (e) {
    if (isMissingColumn(e)) throw new Error("Os lembretes ainda não estão ativos no banco — rode o SQL de migração (leads.next_contact_at) e tente de novo.");
    throw e;
  }
}
/**
 * Sites publicados de um lead (tabela `sites`: id uuid, lead_id uuid,
 * url text, created_at timestamptz). Leitura defensiva: se a tabela não
 * existir, devolve [] — nunca quebra a tela.
 */
export async function listSitesByLead(leadId: string): Promise<SiteRec[]> {
  const c = await ctx();
  if (!c) return [];
  try {
    const { data, error } = await timed(c.sb.from("sites").select("id,lead_id,url,created_at").eq("lead_id", leadId).order("created_at", { ascending: false }));
    if (error) return [];
    return (data ?? []).map((r: any) => ({ id: r.id, leadId: r.lead_id, url: r.url ?? "", createdAt: r.created_at }));
  } catch {
    return [];
  }
}

/**
 * Todos os sites publicados da conta (tabela `sites`). Leitura
 * defensiva: se a tabela não existir, devolve [] — nunca quebra a tela.
 * O escopo por usuário vem da política RLS (auth.uid() = user_id);
 * nenhum filtro de usuário no cliente.
 */
export async function listSites(): Promise<SiteRec[]> {
  const c = await ctx();
  if (!c) return [];
  try {
    const { data, error } = await timed(c.sb.from("sites").select("id,lead_id,url,created_at").order("created_at", { ascending: false }));
    if (error) return [];
    return (data ?? []).map((r: any) => ({ id: r.id, leadId: r.lead_id, url: r.url ?? "", createdAt: r.created_at }));
  } catch {
    return [];
  }
}
/** Quantos sites publicados a conta tem (0 quando a tabela não existe). */
export async function countSites(): Promise<number> {
  return (await listSites()).length;
}

/* ---- Buscas do Hunter ---- */
export async function recordSearch(niche: string, city: string, state: string, count: number, country?: string): Promise<void> {
  const c = await ctx();
  if (!c) {
    save("viper_found", load<number>("viper_found", 0) + count);
    save("viper_searches", [...load<SearchRec[]>("viper_searches", []), { id: newId(), niche, city, state, country, count, at: new Date().toISOString() }].slice(-50));
    return;
  }
  // País da busca (Hunter mundial): tenta gravar `country`; se a coluna
  // ainda não existir no banco (migração SQL não rodada), regrava sem
  // ela em vez de quebrar o registro — a busca continua valendo.
  let ins = await timed(c.sb.from("searches").insert({ user_id: c.uid, niche, city, state, country: country ?? null, results_count: count }));
  if (ins.error && isMissingColumn(ins.error)) {
    ins = await timed(c.sb.from("searches").insert({ user_id: c.uid, niche, city, state, results_count: count }));
  }
  fail(ins.error);
}
export async function listSearches(): Promise<SearchRec[]> {
  const c = await ctx();
  if (!c) return load<SearchRec[]>("viper_searches", []);
  // Lê `country` quando a coluna existe; sem ela (migração não rodada),
  // relê sem a coluna em vez de quebrar a lista de buscas salvas.
  let q: any = await timed(c.sb.from("searches").select("id,niche,city,state,country,results_count,created_at").order("created_at", { ascending: false }).limit(200));
  if (q.error && isMissingColumn(q.error)) {
    q = await timed(c.sb.from("searches").select("id,niche,city,state,results_count,created_at").order("created_at", { ascending: false }).limit(200));
  }
  const { data, error } = q;
  fail(error);
  return (data ?? []).map((r: any) => ({ id: r.id, niche: r.niche ?? "", city: r.city ?? "", state: r.state ?? undefined, country: r.country ?? undefined, count: r.results_count ?? 0, at: r.created_at }));
}
export const totalFound = (s: SearchRec[]) => s.reduce((a, x) => a + x.count, 0);
/**
 * Empresas encontradas sem inflar: a mesma busca (nicho|cidade|estado)
 * rodada de novo não soma outra vez — vale só a mais recente de cada
 * chave. As buscas chegam ordenadas da mais recente para a mais antiga,
 * então a primeira ocorrência de cada chave é a mais recente.
 */
export const totalFoundUnique = (s: SearchRec[]) => {
  const seen = new Set<string>();
  let total = 0;
  for (const x of s) {
    const k = `${x.niche}|${x.city}|${x.state ?? ""}|${x.country ?? ""}`;
    if (seen.has(k)) continue;
    seen.add(k);
    total += x.count;
  }
  return total;
};

/* ---- Atividade recente (vendas, leads e buscas reais) ---- */
export function buildActivity(sales: Sale[], leads: LeadRec[], searches: SearchRec[], limit = 8): Activity[] {
  const items: Activity[] = [
    ...sales.map((s, i): Activity => ({ id: "s" + (s.id ?? i), kind: "sale", title: `Venda para ${s.client}`, detail: `R$ ${s.amount.toFixed(2).replace(".", ",")}`, at: s.date + "T12:00:00" })),
    ...leads.filter(l => l.createdAt).map((l): Activity => ({ id: "l" + l.id, kind: "lead", title: `Lead salvo: ${l.name}`, detail: `${l.niche} · ${l.city}`, at: l.createdAt! })),
    ...searches.map((s): Activity => ({ id: "q" + s.id, kind: "search", title: `Busca: ${s.niche}`, detail: `${s.city || s.state || "—"} · ${s.count} empresas`, at: s.at })),
  ];
  return items.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit);
}
