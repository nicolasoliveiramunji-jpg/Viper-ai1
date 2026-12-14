// GET /api/stats/summary?days=7|30 — AURORA Analytics do usuário.
// Auth: Bearer + conta aprovada (requireApprovedUser). Devolve SÓ os
// dados do próprio usuário: suas páginas publicadas (sites + cardápios)
// cruzadas com os agregados diários de site_stats_daily (visitas e
// cliques no WhatsApp, sem nenhum dado pessoal — ver ../_server.ts).
// Sem a tabela (migration não rodada): tableMissing=true e contadores
// zerados — dashboard honesto, nunca número inventado.
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../../lib/server-auth";
import {
  conversionPct, isSafeSitePath, pathFromSiteUrl, prettifySitePath,
  type SiteStatRow, type SiteStatsSummary,
} from "../../../../lib/stats";
import { isStatsTableMissing } from "../_server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

/** Data de hoje em America/Sao_Paulo (YYYY-MM-DD), igual ao RPC. */
function todaySP(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
function addDays(iso: string, delta: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export async function GET(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { uid, sb } = auth.user;

  const daysParam = Number(new URL(req.url).searchParams.get("days"));
  const days = daysParam === 30 ? 30 : 7;
  const today = todaySP();
  const since = addDays(today, -(days - 1));

  // Páginas publicadas do usuário (sites + cardápios). select("*") nos
  // sites tolera o schema com/sem title/slug/published.
  const pages = new Map<string, { title: string; kind: "site" | "menu"; url: string | null }>();
  try {
    const { data } = await sb.from("sites").select("*").eq("user_id", uid)
      .order("created_at", { ascending: false }).limit(200);
    for (const r of (data ?? []) as any[]) {
      const path = isSafeSitePath(r.slug) ? r.slug
        : isSafeSitePath(r.path) ? r.path
        : pathFromSiteUrl(r.url);
      if (!path || pages.has(path)) continue;
      const title = typeof r.title === "string" && r.title.trim() ? r.title.trim() : prettifySitePath(path);
      pages.set(path, { title, kind: "site", url: typeof r.url === "string" ? r.url : null });
    }
  } catch { /* tabela sites ausente: dashboard mostra só o que houver */ }
  try {
    const { data } = await sb.from("menus").select("name, url, path").eq("user_id", uid)
      .order("updated_at", { ascending: false }).limit(200);
    for (const r of (data ?? []) as any[]) {
      const path = isSafeSitePath(r.path) ? r.path : pathFromSiteUrl(r.url);
      if (!path) continue;
      const title = typeof r.name === "string" && r.name.trim() ? r.name.trim() : prettifySitePath(path);
      pages.set(path, { title, kind: "menu", url: typeof r.url === "string" ? r.url : null });
    }
  } catch { /* idem */ }

  // Agregados diários do período.
  let tableMissing = false;
  const perPath = new Map<string, { views: number; clicks: number }>();
  const perDay = new Map<string, { views: number; clicks: number }>();
  const { data: statRows, error: statError } = await sb
    .from("site_stats_daily")
    .select("path, day, views, whatsapp_clicks")
    .eq("user_id", uid)
    .gte("day", since)
    .lte("day", today)
    .limit(5000);
  if (statError) {
    if (isStatsTableMissing(statError)) tableMissing = true;
    else {
      console.error("[stats/summary] leitura falhou", { message: statError.message });
      return NextResponse.json({ error: "Não foi possível carregar as estatísticas agora." }, { status: 502 });
    }
  }
  for (const r of (statRows ?? []) as any[]) {
    const path = String(r.path ?? "");
    const day = String(r.day ?? "").slice(0, 10);
    const views = Number(r.views) || 0;
    const clicks = Number(r.whatsapp_clicks) || 0;
    const p = perPath.get(path) ?? { views: 0, clicks: 0 };
    p.views += views; p.clicks += clicks; perPath.set(path, p);
    const d = perDay.get(day) ?? { views: 0, clicks: 0 };
    d.views += views; d.clicks += clicks; perDay.set(day, d);
    // Página com estatística mas fora da lista (ex.: apagada depois):
    // entra com título derivado do path p/ os totais fecharem.
    if (path && !pages.has(path)) {
      pages.set(path, { title: prettifySitePath(path), kind: path.startsWith("cardapio-") ? "menu" : "site", url: null });
    }
  }

  const rows: SiteStatRow[] = Array.from(pages.entries()).map(([path, page]) => {
    const s = perPath.get(path) ?? { views: 0, clicks: 0 };
    return {
      path, title: page.title, kind: page.kind, url: page.url,
      views: s.views, whatsappClicks: s.clicks,
      conversion: conversionPct(s.views, s.clicks),
    };
  }).sort((a, b) => b.views - a.views || b.whatsappClicks - a.whatsappClicks || a.title.localeCompare(b.title));

  const totalViews = rows.reduce((a, r) => a + r.views, 0);
  const totalClicks = rows.reduce((a, r) => a + r.whatsappClicks, 0);
  const series = Array.from({ length: days }, (_, i) => {
    const date = addDays(since, i);
    const d = perDay.get(date) ?? { views: 0, clicks: 0 };
    return { date, label: `${date.slice(8, 10)}/${date.slice(5, 7)}`, views: d.views, whatsappClicks: d.clicks };
  });

  const summary: SiteStatsSummary = {
    days,
    tableMissing,
    totals: {
      views: totalViews,
      whatsappClicks: totalClicks,
      conversion: conversionPct(totalViews, totalClicks),
      pages: rows.length,
    },
    rows,
    series,
  };
  return NextResponse.json(summary, { headers: { "Cache-Control": "no-store" } });
}
