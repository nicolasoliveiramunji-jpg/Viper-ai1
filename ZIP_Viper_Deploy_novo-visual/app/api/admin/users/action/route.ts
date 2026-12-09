// POST /api/admin/users/action
// Ações do Painel do Dono sobre um usuário. Body:
//   { userId, action, plan?, reason? }
// Ações: approve (pendente → ativo), reject (pendente → bloqueado, com
// motivo), block (→ bloqueado), unblock (→ ativo), set_plan (troca o
// plano e recalcula início/vencimento no servidor).
// Regras de segurança (validadas no servidor):
//   - só o dono pode chamar (requireOwner);
//   - o dono NÃO pode alterar o próprio status nem o próprio plano;
//   - o dono NÃO pode bloquear a si mesmo;
//   - toda ação é registrada no histórico de auditoria (admin_audit_log).
import { NextResponse } from "next/server";
import { AdminError, auditLog, getAdminProfile, requireOwner } from "../../../../../lib/admin-server";
import { getServiceSupabase } from "../../../../../lib/supabase-server";
import { computePlanExpiry } from "../../../../../lib/plan-expiry";
import { isAdminAction, isPlanId } from "../../../../../lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const actor = await requireOwner(req);
    const body = await req.json().catch(() => ({}));
    const userId = typeof body?.userId === "string" ? body.userId : "";
    const action = body?.action;
    const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 300) : "";

    if (!userId) return NextResponse.json({ ok: false, error: "userId é obrigatório." }, { status: 400 });
    if (!isAdminAction(action)) {
      return NextResponse.json({ ok: false, error: "Ação inválida. Use approve, reject, block, unblock ou set_plan." }, { status: 400 });
    }
    // O dono não mexe no próprio status nem no próprio plano.
    if (userId === actor.userId) {
      return NextResponse.json({ ok: false, error: "Você não pode alterar o próprio status ou plano." }, { status: 403 });
    }

    const target = await getAdminProfile(userId);
    if (!target) return NextResponse.json({ ok: false, error: "Usuário não encontrado." }, { status: 404 });
    if (target.role === "owner") {
      return NextResponse.json({ ok: false, error: "Não é possível alterar outro dono por aqui." }, { status: 403 });
    }

    const sb = getServiceSupabase();
    if (!sb) return NextResponse.json({ ok: false, error: "Supabase não configurado no servidor." }, { status: 503 });

    let patch: Record<string, unknown> = {};
    let auditAction: string = action;
    if (action === "approve") {
      if (target.status !== "pending") {
        return NextResponse.json({ ok: false, error: `Só dá para aprovar quem está aguardando aprovação (status atual: ${target.status}).` }, { status: 400 });
      }
      patch = { status: "active" };
    } else if (action === "reject") {
      if (target.status !== "pending") {
        return NextResponse.json({ ok: false, error: `Só dá para recusar quem está aguardando aprovação (status atual: ${target.status}).` }, { status: 400 });
      }
      patch = { status: "blocked" };
      auditAction = "user_rejected";
    } else if (action === "block") {
      if (target.status === "blocked") {
        return NextResponse.json({ ok: false, error: "Usuário já está bloqueado." }, { status: 400 });
      }
      patch = { status: "blocked" };
    } else if (action === "unblock") {
      if (target.status !== "blocked") {
        return NextResponse.json({ ok: false, error: `Só dá para desbloquear quem está bloqueado (status atual: ${target.status}).` }, { status: 400 });
      }
      patch = { status: "active" };
    } else if (action === "set_plan") {
      const plan = body?.plan;
      if (!isPlanId(plan)) {
        return NextResponse.json({ ok: false, error: "Plano inválido. Use mensal, trimestral, anual ou vitalicio." }, { status: 400 });
      }
      const startedAt = new Date();
      const expiresAt = computePlanExpiry(plan, startedAt);
      patch = {
        plan,
        plan_started_at: startedAt.toISOString(),
        plan_expires_at: expiresAt ? expiresAt.toISOString() : null,
      };
      auditAction = "plan_changed";
    }

    const { error } = await sb.from("profiles").update(patch).eq("id", userId);
    if (error) return NextResponse.json({ ok: false, error: "Não foi possível salvar: " + error.message }, { status: 500 });

    await auditLog({
      actorId: actor.userId,
      targetUserId: userId,
      action: auditAction,
      details: { previousStatus: target.status, previousPlan: target.plan, ...(patch as any), reason: reason || undefined },
    });

    return NextResponse.json({ ok: true, action: auditAction, userId });
  } catch (e: any) {
    if (e instanceof AdminError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    }
    console.error("[admin/action] erro", e);
    return NextResponse.json({ ok: false, error: "Erro interno ao executar a ação." }, { status: 500 });
  }
}
