// Validações compartilhadas entre frontend e backend.
// Regra: tudo que chega do navegador é validado de novo no servidor —
// a validação do frontend existe para dar feedback rápido, nunca como
// única barreira.
import type { PlanId } from "./plans";

export const PLAN_IDS: PlanId[] = ["mensal", "trimestral", "anual", "vitalicio"];
export const USER_STATUSES = ["pending", "active", "blocked"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];
export const ADMIN_ACTIONS = ["approve", "reject", "block", "unblock", "set_plan"] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

export function isValidEmail(value: unknown): value is string {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as string[]).includes(value);
}

export function isUserStatus(value: unknown): value is UserStatus {
  return typeof value === "string" && (USER_STATUSES as readonly string[]).includes(value);
}

export function isAdminAction(value: unknown): value is AdminAction {
  return typeof value === "string" && (ADMIN_ACTIONS as readonly string[]).includes(value);
}

/** Limita e limpa texto de busca (nome/e-mail) antes de usar em query. */
export function cleanSearch(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, 120);
}
