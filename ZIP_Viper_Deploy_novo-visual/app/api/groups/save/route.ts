// /api/groups/save — diretório de grupos salvos (tabela `saved_groups`).
// GET lista (mais recentes primeiro); POST salva (sem duplicar pelo
// link); PATCH muda quente/frio e observações; DELETE remove.
// Usa o service_role no servidor (lib/supabase-server).
// SEGURANÇA (auditoria 2026-12-14, A3): exige usuário APROVADO
// (requireApprovedUser — pendente/bloqueado não lê nem vandaliza o
// diretório) e PATCH/DELETE só no grupo de quem criou (coluna user_id,
// migration aurora-final-reform) ou pelo dono da plataforma. Grupo
// antigo sem user_id (legado) só o dono edita/apaga. Se a coluna ainda
// não existir, o insert cai para o formato antigo e PATCH/DELETE
// ficam só com o dono até a migration rodar. Se a tabela ainda não existe,
// devolve { tableMissing: true } e o cliente cai para o localStorage
// (chave viper_saved_groups) sem quebrar a página. Nada é inventado:
// o link tem que ser um convite real (chat.whatsapp.com, t.me,
// facebook.com/groups) e o tema tem que estar na lista de nichos de grupos (ou nos 78 antigos).
import { NextResponse } from "next/server";
import { requireApprovedUser, type ApprovedUser } from "../../../../lib/server-auth";
import { isValidGroupNiche } from "../../../../lib/group-niches";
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

/** Erro genérico: nunca vaza error.message cru do Postgres (A3). */
function genericError(context: string, e: { message?: string } | null) {
  console.error(`[groups/save] ${context}`, { message: e?.message ?? "erro" });
  return NextResponse.json({ ok: false, error: "Não foi possível concluir agora. Tente de novo." }, { status: 500 });
}

function isMissingUserIdColumn(e: { code?: string; message?: string } | null): boolean {
  if (!e) return false;
  const msg = String(e.message ?? "");
  return e.code === "42703" || e.code === "PGRST204" || /user_id/.test(msg) && /column|schema cache/i.test(msg);
}

/**
 * Dono do registro: busca o grupo e diz se quem chama pode mexer nele.
 * Sem a coluna user_id (migration pendente) ou grupo legado sem dono,
 * só o dono da plataforma pode. Devolve "missing" se não existe.
 */
async function canModifyGroup(
  user: ApprovedUser,
  id: string,
): Promise<"ok" | "missing" | "forbidden" | "tableMissing"> {
  const { data, error } = await user.sb
    .from("saved_groups")
    .select("id,user_id")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    if (isTableMissing(error)) return "tableMissing";
    if (isMissingUserIdColumn(error)) {
      const { data: legacy, error: legacyErr } = await user.sb
        .from("saved_groups")
        .select("id")
        .eq("id", id)
        .maybeSingle();
      if (legacyErr) return isTableMissing(legacyErr) ? "tableMissing" : "missing";
      if (!legacy) return "missing";
      return user.isOwner ? "ok" : "forbidden";
    }
    return "missing";
  }
  if (!data) return "missing";
  const ownerId = (data as { user_id?: string | null }).user_id ?? null;
  if (user.isOwner) return "ok";
  return ownerId === user.uid ? "ok" : "forbidden";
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

const forbiddenRes = () =>
  NextResponse.json({ ok: false, error: "Esse grupo foi salvo por outra conta — só quem salvou (ou o dono) pode editar ou remover." }, { status: 403 });

async function getInner(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  const sb = auth.user.sb;
  const { data, error } = await sb.from("saved_groups").select(SELECT).order("created_at", { ascending: false }).limit(200);
  if (error) {
    if (isTableMissing(error)) return tableMissingRes();
    return genericError("listagem falhou", error);
  }
  return NextResponse.json({ ok: true, groups: data ?? [] });
}

async function postInner(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  const sb = auth.user.sb;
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
  if (!isValidGroupNiche(niche)) {
    return NextResponse.json({ ok: false, error: "Tema inválido. Escolha um tema da lista de grupos." }, { status: 400 });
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
    return genericError("checagem de duplicado falhou", dup.error);
  }
  if (dup.data && dup.data.length > 0) {
    const { data } = await sb.from("saved_groups").select(SELECT).eq("id", (dup.data[0] as { id: string }).id).single();
    return NextResponse.json({ ok: true, status: "exists", group: data ?? null });
  }

  const row = { platform, name, niche, city, neighborhood: neighborhood || "Não informado", invite_url: inviteUrl, hot_cold: hotCold, notes };
  // Carimba o dono (user_id) p/ PATCH/DELETE serem só de quem salvou.
  // Sem a coluna (migration pendente), insere no formato antigo.
  let inserted = await sb.from("saved_groups").insert({ ...row, user_id: auth.user.uid }).select(SELECT).single();
  if (inserted.error && isMissingUserIdColumn(inserted.error)) {
    inserted = await sb.from("saved_groups").insert(row).select(SELECT).single();
  }
  const { data, error } = inserted;
  if (error) {
    if (isTableMissing(error)) return tableMissingRes();
    return genericError("insert falhou", error);
  }
  return NextResponse.json({ ok: true, status: "created", group: data });
}

async function patchInner(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  const sb = auth.user.sb;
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
  const perm = await canModifyGroup(auth.user, id);
  if (perm === "tableMissing") return tableMissingRes();
  if (perm === "missing") return NextResponse.json({ ok: false, error: "Grupo não encontrado." }, { status: 404 });
  if (perm === "forbidden") return forbiddenRes();
  const { data, error } = await sb.from("saved_groups").update(patch).eq("id", id).select(SELECT).single();
  if (error) {
    if (isTableMissing(error)) return tableMissingRes();
    return genericError("update falhou", error);
  }
  return NextResponse.json({ ok: true, group: data });
}

async function deleteInner(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  const sb = auth.user.sb;
  const id = new URL(req.url).searchParams.get("id")?.trim() ?? "";
  if (!id) return NextResponse.json({ ok: false, error: "Id do grupo não informado." }, { status: 400 });
  const perm = await canModifyGroup(auth.user, id);
  if (perm === "tableMissing") return tableMissingRes();
  if (perm === "missing") return NextResponse.json({ ok: false, error: "Grupo não encontrado." }, { status: 404 });
  if (perm === "forbidden") return forbiddenRes();
  const { error } = await sb.from("saved_groups").delete().eq("id", id);
  if (error) {
    if (isTableMissing(error)) return tableMissingRes();
    return genericError("delete falhou", error);
  }
  return NextResponse.json({ ok: true });
}

// Erro inesperado vira JSON 500 (nunca página HTML de erro do Next).
export async function GET(req: Request) {
  try { return await getInner(req); }
  catch (e) {
    console.error("[app/api/groups/save/route.ts] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível concluir agora. Tente de novo." }, { status: 500 });
  }
}
export async function POST(req: Request) {
  try { return await postInner(req); }
  catch (e) {
    console.error("[app/api/groups/save/route.ts] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível concluir agora. Tente de novo." }, { status: 500 });
  }
}
export async function PATCH(req: Request) {
  try { return await patchInner(req); }
  catch (e) {
    console.error("[app/api/groups/save/route.ts] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível concluir agora. Tente de novo." }, { status: 500 });
  }
}
export async function DELETE(req: Request) {
  try { return await deleteInner(req); }
  catch (e) {
    console.error("[app/api/groups/save/route.ts] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível concluir agora. Tente de novo." }, { status: 500 });
  }
}
