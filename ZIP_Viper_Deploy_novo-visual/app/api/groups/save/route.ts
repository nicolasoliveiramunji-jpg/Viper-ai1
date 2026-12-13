// /api/groups/save — diretório de grupos salvos (tabela `saved_groups`).
// GET lista (mais recentes primeiro); POST salva (sem duplicar pelo
// link); PATCH muda quente/frio e observações; DELETE remove.
// Usa o service_role no servidor (lib/supabase-server) — a tabela não
// tem coluna user_id (contrato fixo), então o RLS não separa por conta:
// o diretório é da conta logada que usa o app. Leitura/escrita exigem
// sessão válida (Bearer) — sem token, 401. Se a tabela ainda não existe,
// devolve { tableMissing: true } e o cliente cai para o localStorage
// (chave viper_saved_groups) sem quebrar a página. Nada é inventado:
// o link tem que ser um convite real (chat.whatsapp.com, t.me,
// facebook.com/groups) e o nicho tem que estar na lista dos 78.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getServiceSupabase } from "../../../../lib/supabase-server";
import { ALL_NICHES } from "../../../../lib/niches";
import {
  LOCAL_OPTIONS,
  isInviteUrl,
  normalizeInviteUrl,
  stateForCity,
  type GroupPlatform,
  type HotCold,
} from "../../../../lib/groups";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PLATFORMS: GroupPlatform[] = ["WhatsApp", "Telegram", "Facebook"];
const SELECT = "id,platform,name,niche,city,neighborhood,invite_url,hot_cold,notes,created_at";

/** Valida o Bearer da sessão; devolve o id do usuário ou null. */
async function authedUserId(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return null;
  try {
    const sb = createClient(url, anon);
    const { data, error } = await sb.auth.getUser(token);
    if (error || !data?.user) return null;
    return data.user.id;
  } catch {
    return null;
  }
}

function isTableMissing(e: { code?: string; message?: string } | null): boolean {
  if (!e) return false;
  const msg = String(e.message ?? "");
  return e.code === "42P01" || e.code === "PGRST205" || /does not exist|Could not find the table/i.test(msg);
}

function tableMissingRes() {
  return NextResponse.json(
    {
      ok: false,
      tableMissing: true,
      error: "A tabela saved_groups ainda não existe no Supabase. O grupo foi guardado só neste navegador — crie a tabela para sincronizar.",
    },
    { status: 503 },
  );
}

const needAuth = () => NextResponse.json({ ok: false, error: "Faça login para salvar grupos." }, { status: 401 });
const needService = () =>
  NextResponse.json({ ok: false, error: "Supabase não configurado no servidor." }, { status: 503 });

export async function GET(req: Request) {
  if (!(await authedUserId(req))) return needAuth();
  const sb = getServiceSupabase();
  if (!sb) return needService();
  const { data, error } = await sb.from("saved_groups").select(SELECT).order("created_at", { ascending: false }).limit(200);
  if (error) {
    if (isTableMissing(error)) return tableMissingRes();
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, groups: data ?? [] });
}

export async function POST(req: Request) {
  if (!(await authedUserId(req))) return needAuth();
  const sb = getServiceSupabase();
  if (!sb) return needService();
  const body = await req.json().catch(() => ({}));
  const platform = String(body?.platform ?? "").trim() as GroupPlatform;
  const name = String(body?.name ?? "").trim().slice(0, 120);
  const niche = String(body?.niche ?? "").trim();
  const city = String(body?.city ?? "").trim().slice(0, 80);
  const state = String(body?.state ?? "").trim().toUpperCase();
  const neighborhood = String(body?.neighborhood ?? "").trim().slice(0, 80);
  const inviteUrl = normalizeInviteUrl(String(body?.invite_url ?? ""));
  const hotCold = (String(body?.hot_cold ?? "") === "quente" || String(body?.hot_cold ?? "") === "frio" ? String(body?.hot_cold) : "") as HotCold;
  const notes = String(body?.notes ?? "").trim().slice(0, 500);

  if (!PLATFORMS.includes(platform)) {
    return NextResponse.json({ ok: false, error: "Plataforma inválida." }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ ok: false, error: "Informe o nome do grupo." }, { status: 400 });
  }
  if (!ALL_NICHES.includes(niche)) {
    return NextResponse.json({ ok: false, error: "Nicho inválido. Escolha um nicho da lista." }, { status: 400 });
  }
  if (!city || !stateForCity(city)) {
    return NextResponse.json({ ok: false, error: "Escolha a cidade na lista." }, { status: 400 });
  }
  if (state && stateForCity(city) !== state) {
    return NextResponse.json({ ok: false, error: "A cidade escolhida não pertence ao estado informado." }, { status: 400 });
  }
  if (neighborhood && !LOCAL_OPTIONS.includes(neighborhood)) {
    // Bairro/local fora das zonas genéricas só vale se já estiver salvo
    // no diretório (bairros crescem com os grupos guardados).
    const { data: rows, error: hoodErr } = await sb.from("saved_groups").select("neighborhood").limit(200);
    if (hoodErr) {
      if (isTableMissing(hoodErr)) return tableMissingRes();
      // Sem conseguir conferir os bairros salvos, vale só o tamanho.
    } else {
      const savedHoods = new Set((rows ?? []).map((r) => String((r as { neighborhood?: string }).neighborhood ?? "")));
      if (!savedHoods.has(neighborhood)) {
        return NextResponse.json({ ok: false, error: "Escolha o local/bairro na lista." }, { status: 400 });
      }
    }
  }
  const detected = isInviteUrl(inviteUrl);
  if (!detected || detected !== platform) {
    return NextResponse.json(
      { ok: false, error: "O link tem que ser o convite direto do grupo (chat.whatsapp.com/…, t.me/… ou facebook.com/groups/…) e bater com a plataforma." },
      { status: 400 },
    );
  }

  const dup = await sb.from("saved_groups").select("id").eq("invite_url", inviteUrl).limit(1);
  if (dup.error) {
    if (isTableMissing(dup.error)) return tableMissingRes();
    return NextResponse.json({ ok: false, error: dup.error.message }, { status: 500 });
  }
  if (dup.data && dup.data.length > 0) {
    const { data } = await sb.from("saved_groups").select(SELECT).eq("id", (dup.data[0] as { id: string }).id).single();
    return NextResponse.json({ ok: true, status: "exists", group: data ?? null });
  }

  const { data, error } = await sb
    .from("saved_groups")
    .insert({ platform, name, niche, city, neighborhood: neighborhood || "Não informado", invite_url: inviteUrl, hot_cold: hotCold, notes })
    .select(SELECT)
    .single();
  if (error) {
    if (isTableMissing(error)) return tableMissingRes();
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, status: "created", group: data });
}

export async function PATCH(req: Request) {
  if (!(await authedUserId(req))) return needAuth();
  const sb = getServiceSupabase();
  if (!sb) return needService();
  const body = await req.json().catch(() => ({}));
  const id = String(body?.id ?? "").trim();
  if (!id) return NextResponse.json({ ok: false, error: "Id do grupo não informado." }, { status: 400 });
  const patch: { hot_cold?: string; notes?: string } = {};
  if (body?.hot_cold !== undefined) {
    const hc = String(body.hot_cold);
    if (hc !== "quente" && hc !== "frio" && hc !== "") {
      return NextResponse.json({ ok: false, error: "Classificação inválida." }, { status: 400 });
    }
    patch.hot_cold = hc;
  }
  if (body?.notes !== undefined) patch.notes = String(body.notes).trim().slice(0, 500);
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ ok: false, error: "Nada para atualizar." }, { status: 400 });
  }
  const { data, error } = await sb.from("saved_groups").update(patch).eq("id", id).select(SELECT).single();
  if (error) {
    if (isTableMissing(error)) return tableMissingRes();
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, group: data });
}

export async function DELETE(req: Request) {
  if (!(await authedUserId(req))) return needAuth();
  const sb = getServiceSupabase();
  if (!sb) return needService();
  const id = new URL(req.url).searchParams.get("id")?.trim() ?? "";
  if (!id) return NextResponse.json({ ok: false, error: "Id do grupo não informado." }, { status: 400 });
  const { error } = await sb.from("saved_groups").delete().eq("id", id);
  if (error) {
    if (isTableMissing(error)) return tableMissingRes();
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
