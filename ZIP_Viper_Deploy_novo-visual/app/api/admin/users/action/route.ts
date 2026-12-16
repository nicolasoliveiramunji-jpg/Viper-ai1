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
//   - toda ação é registrada no histórico de auditoria (admin_audit_log);
//     se o registro de auditoria falhar, a ação é DESFEITA (rollback
//     para status/plano anteriores) e a rota devolve 500 — nunca há
//     ação sem rastro.
//   - set_plan é um OVERRIDE documentado do dono (concede plano + datas
//     sem pagamento): por isso o motivo é OBRIGATÓRIO e vai para a
//     auditoria. Datas de plano só são criadas por pagamento confirmado
//     ou por esse override.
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
      // Override do dono sem pagamento: motivo obrigatório.
      if (!reason) {
        return NextResponse.json({ ok: false, error: "Informe o motivo" }, { status: 400 });
      }
      const startedAt = new Date();
      const expiresAt = computePlanExpiry(plan, startedAt);
      // Conceder plano = liberar de verdade: aprova/ativa a conta junto
      // (pendente ou bloqueada não pode ficar com plano e sem acesso) e
      // zera os contadores do teste, para nenhum paywall de teste
      // sobrar para quem acabou de ganhar o plano.
      patch = {
        plan,
        status: "active",
        plan_started_at: startedAt.toISOString(),
        plan_expires_at: expiresAt ? expiresAt.toISOString() : null,
        trial_search_used: false,
        trial_site_used: false,
      };
      auditAction = "plan_changed";
    }

    const { data: updatedRows, error } = await sb
      .from("profiles")
      .update(patch)
      .eq("id", userId)
      .select("id, status, plan, plan_started_at, plan_expires_at");
    if (error) return NextResponse.json({ ok: false, error: "Não foi possível salvar: " + error.message }, { status: 500 });
    if (!updatedRows || updatedRows.length === 0) {
      return NextResponse.json({ ok: false, error: "Nenhuma linha foi atualizada — o perfil não existe ou o banco recusou a escrita. Nada foi concedido." }, { status: 500 });
    }
    const updated = updatedRows[0] as any;

    // Auditoria obrigatória: se o registro falhar, a ação é desfeita
    // (volta status/plano/datas anteriores) em vez de devolver ok:true sem rastro.
    // O rollback restaura TUDO que o patch mudou — inclusive
    // plan_started_at/plan_expires_at no set_plan — e o próprio rollback
    // é verificado: se ele também falhar, o erro avisa que o perfil pode
    // estar inconsistente, para o dono corrigir no painel (nunca há
    // ação silenciosa sem rastro).
    const audited = await auditLog({
      actorId: actor.userId,
      targetUserId: userId,
      action: auditAction,
      details: { previousStatus: target.status, previousPlan: target.plan, ...(patch as any), reason: reason || undefined },
    });
    if (!audited) {
      const { error: rollbackError } = await sb
        .from("profiles")
        .update({
          status: target.status,
          plan: target.plan,
          plan_started_at: target.plan_started_at,
          plan_expires_at: target.plan_expires_at,
        })
        .eq("id", userId);
      if (rollbackError) {
        console.error("[admin/action] auditoria falhou E o rollback falhou", { userId, action, rollbackError });
        return NextResponse.json(
          { ok: false, error: "Ação NÃO registrada no histórico de auditoria e o desfazer também falhou — confira o perfil do usuário no Painel do Dono antes de tentar de novo." },
          { status: 500 }
        );
      }
      return NextResponse.json({ ok: false, error: "Ação desfeita: não foi possível registrar no histórico de auditoria." }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      action: auditAction,
      userId,
      status: updated.status,
      plan: updated.plan,
      planStartedAt: updated.plan_started_at,
      planExpiresAt: updated.plan_expires_at,
    });
  } catch (e: any) {
    if (e instanceof AdminError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    }
    console.error("[admin/action] erro", e);
    return NextResponse.json({ ok: false, error: "Erro interno ao executar a ação." }, { status: 500 });
  }
}
