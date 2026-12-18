// Rotação do checkout DIRETO da AURORA (compra pelo site, sem afiliado).
// A cada tentativa de compra, o servidor escolhe a próxima plataforma
// da fila (Sunize → Kiwify → Cakto → Sunize…) e devolve só o link —
// a interface NÃO mostra o nome da plataforma. Venda de afiliado não
// passa por aqui: o afiliado vende pelo link dele, fora do site.
// Só servidor: nunca importar em componente cliente.
import type { PlanId } from "./plans";
import { getSunizeCheckoutUrl, makeExternalReference as sunizeRef } from "./sunize";
import { getKiwifyCheckoutUrl, makeExternalReference as kiwifyRef } from "./kiwify";
import { getCaktoCheckoutUrl, makeExternalReference as caktoRef } from "./cakto";
import { getServiceSupabase } from "./supabase-server";

export type RotationGateway = "sunize" | "kiwify" | "cakto";

// Links já existentes (fallback quando a env do plano não está ligada;
// a env da Vercel sempre tem prioridade sobre estes).
const FALLBACK: Record<RotationGateway, Record<PlanId, string>> = {
  sunize: {
    mensal: "https://pay.sunize.com.br/eVkEKbPf",
    trimestral: "https://pay.sunize.com.br/pwTYOOAM",
    anual: "https://pay.sunize.com.br/xCJQKlGT",
    vitalicio: "https://pay.sunize.com.br/StuPZfzC",
  },
  kiwify: {
    mensal: "https://pay.kiwify.com.br/6ZoeAca",
    trimestral: "https://pay.kiwify.com.br/DgZjY9q",
    anual: "https://pay.kiwify.com.br/C7YveZT",
    vitalicio: "https://pay.kiwify.com.br/eotIo0T",
  },
  cakto: {
    mensal: "https://pay.cakto.com.br/7zfh3jr",
    trimestral: "https://pay.cakto.com.br/tswy47m",
    anual: "https://pay.cakto.com.br/86ieswq",
    vitalicio: "https://pay.cakto.com.br/kpueedj",
  },
};

const ORDER: RotationGateway[] = ["sunize", "kiwify", "cakto"];

function checkoutUrl(gateway: RotationGateway, planId: PlanId): string {
  const fromEnv =
    gateway === "sunize" ? getSunizeCheckoutUrl(planId)
    : gateway === "kiwify" ? getKiwifyCheckoutUrl(planId)
    : getCaktoCheckoutUrl(planId);
  return fromEnv ?? FALLBACK[gateway][planId];
}

// Fallback em memória (por instância) enquanto a migration
// supabase/checkout-rotation.sql não roda: ainda alterna a cada
// tentativa atendida pela mesma instância.
let memoryCounter = Math.floor(Date.now() / 1000) % ORDER.length;

async function nextIndex(): Promise<number> {
  const sb = getServiceSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.rpc("next_checkout_rotation");
      const n = typeof data === "number" ? data : Number(data);
      if (!error && Number.isFinite(n)) return Math.abs(Math.trunc(n)) % ORDER.length;
    } catch { /* cai no fallback em memória */ }
  }
  const idx = memoryCounter % ORDER.length;
  memoryCounter += 1;
  return idx;
}

export async function rotatedCheckout(planId: PlanId): Promise<{
  gateway: RotationGateway;
  init_point: string;
  external_reference: string;
}> {
  const gateway = ORDER[await nextIndex()];
  const externalReference =
    gateway === "sunize" ? sunizeRef(planId)
    : gateway === "kiwify" ? kiwifyRef(planId)
    : caktoRef(planId);
  const url = new URL(checkoutUrl(gateway, planId));
  if (gateway === "kiwify") {
    // Rastreamento que volta no webhook (TrackingParameters.sck/src).
    url.searchParams.set("sck", externalReference);
    url.searchParams.set("src", externalReference);
  } else {
    url.searchParams.set("callback", externalReference);
  }
  return { gateway, init_point: url.toString(), external_reference: externalReference };
}
