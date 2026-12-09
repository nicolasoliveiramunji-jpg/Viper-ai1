// Vencimento de planos — calculado SEMPRE no servidor (nunca confie em
// datas vindas do navegador). Fonte única da regra de duração de cada plano.
// Valores dos planos (dados pelo dono em 2026-12-08, nunca inventados):
// Mensal R$ 97/mês · Trimestral R$ 147 · Anual R$ 997/ano · Vitalício R$ 297 (único).
import type { PlanId } from "./plans";

/** Duração de cada plano em meses. `null` = sem vencimento (Vitalício). */
export const PLAN_DURATION_MONTHS: Record<PlanId, number | null> = {
  mensal: 1,
  trimestral: 3,
  anual: 12,
  vitalicio: null,
};

export type PlanStatus = "active" | "expired" | "none";

/**
 * Calcula o vencimento de um plano a partir da data de início.
 * Usa mês de calendário (não 30 dias fixos): Mensal iniciado em 31/01
 * vence em 28/02 (ou 29/02 em ano bissexto). Vitalício não vence (null).
 */
export function computePlanExpiry(plan: PlanId, startedAt: Date | string): Date | null {
  const months = PLAN_DURATION_MONTHS[plan];
  if (months === null) return null;
  const start = new Date(startedAt);
  if (Number.isNaN(start.getTime())) return null;
  const expiry = new Date(start);
  const day = expiry.getDate();
  expiry.setMonth(expiry.getMonth() + months);
  // Se o mês de destino não tem o dia original (ex.: 31/01 + 1 mês),
  // o setMonth "transborda" para o mês seguinte — volta para o último
  // dia do mês de destino.
  if (expiry.getDate() < day) expiry.setDate(0);
  return expiry;
}

/** Status do plano na data de referência (por padrão, o "agora" do servidor). */
export function planStatus(plan: PlanId | null, expiresAt: Date | string | null, now: Date = new Date()): PlanStatus {
  if (!plan) return "none";
  if (PLAN_DURATION_MONTHS[plan] === null) return "active"; // Vitalício
  // Sem vencimento registrado não dá para afirmar que venceu: o plano
  // existe e nenhuma data de expiração foi gravada (é o caso dos donos
  // e de cadastros antigos). Antes isto voltava "expired" e o painel
  // mostrava todo mundo como "Plano expirado" sem ser verdade.
  if (!expiresAt) return "active";
  const exp = new Date(expiresAt);
  if (Number.isNaN(exp.getTime())) return "active";
  return exp.getTime() > now.getTime() ? "active" : "expired";
}

/** Quantos dias faltam para o vencimento (negativo = vencido). null = sem vencimento. */
export function daysUntilExpiry(expiresAt: Date | string | null, now: Date = new Date()): number | null {
  if (!expiresAt) return null;
  const exp = new Date(expiresAt);
  if (Number.isNaN(exp.getTime())) return null;
  return Math.floor((exp.getTime() - now.getTime()) / 86_400_000);
}
