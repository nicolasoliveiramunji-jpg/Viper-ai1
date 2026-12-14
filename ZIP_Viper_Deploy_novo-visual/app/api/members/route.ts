// GET /api/members — "AURORA Members" (pedido do dono 2026-12-13):
// lista para OLHAR quem está na plataforma. PRIVACIDADE: só campos
// seguros (nome, foto, papel, plano, desde quando) — NUNCA e-mail,
// telefone ou datas de plano. Usuário comum vê só membros ativos
// (pendentes/bloqueados não aparecem); o dono vê todos, com status.
// Exige login + conta aprovada. Service role só no servidor.
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../lib/server-auth";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

const PLAN_LABELS: Record<string, string> = {
  mensal: "Mensal",
  trimestral: "Trimestral",
  anual: "Anual",
  vitalicio: "Vitalício",
};

async function getInner(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { uid, isOwner, sb } = auth.user;

  // avatar_url pode não existir antes da migration: tenta com, cai sem.
  let rows: any[] | null = null;
  const withAvatar = await sb
    .from("profiles")
    .select("id, name, role, status, plan, created_at, avatar_url")
    .limit(500);
  if (!withAvatar.error) {
    rows = withAvatar.data ?? [];
  } else {
    const without = await sb
      .from("profiles")
      .select("id, name, role, status, plan, created_at")
      .limit(500);
    if (without.error) {
      console.error("[members] leitura falhou", { message: without.error.message });
      return NextResponse.json({ error: "Não foi possível carregar os membros agora." }, { status: 502 });
    }
    rows = without.data ?? [];
  }

  const members = rows
    .filter((r) => isOwner || r.status === "active")
    .map((r) => ({
      id: r.id,
      name: typeof r.name === "string" && r.name.trim() ? r.name.trim() : "Membro Aurora",
      avatarUrl: typeof r.avatar_url === "string" && r.avatar_url ? r.avatar_url : null,
      role: r.role === "owner" ? "owner" : "member",
      roleLabel: r.role === "owner" ? "Dono" : "Membro",
      planLabel: r.plan ? PLAN_LABELS[String(r.plan)] ?? null : null,
      memberSince: r.created_at ?? null,
      isYou: r.id === uid,
      ...(isOwner ? { status: r.status ?? null } : {}),
    }))
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === "owner" ? -1 : 1;
      return String(a.memberSince ?? "").localeCompare(String(b.memberSince ?? ""));
    });

  return NextResponse.json({ members, total: members.length, viewerIsOwner: isOwner });
}

// Erro inesperado vira JSON 500 (nunca página HTML de erro do Next).
export async function GET(req: Request) {
  try { return await getInner(req); }
  catch (e) {
    console.error("[app/api/members/route.ts] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível carregar os membros agora." }, { status: 500 });
  }
}
