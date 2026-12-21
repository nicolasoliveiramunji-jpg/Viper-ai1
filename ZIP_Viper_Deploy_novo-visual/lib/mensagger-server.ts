// Mensagger — WhatsApp Business Cloud API oficial. Só servidor.
// Credenciais só em variáveis de ambiente; sem elas, NADA é simulado.
import crypto from "crypto";

export const waConfig = () => ({
  phoneId: process.env.WHATSAPP_PHONE_NUMBER_ID || "",
  waba: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || "",
  token: process.env.WHATSAPP_ACCESS_TOKEN || "",
  verify: process.env.WHATSAPP_VERIFY_TOKEN || "",
  appSecret: process.env.WHATSAPP_APP_SECRET || "",
  template: process.env.WHATSAPP_TEMPLATE_NAME || "",
  lang: process.env.WHATSAPP_TEMPLATE_LANG || "pt_BR",
  mode: process.env.WHATSAPP_MODE || "production",
});
export const waConfigured = () => { const c = waConfig(); return Boolean(c.phoneId && c.token); };
export const waStatus = () => { const c = waConfig(); return {
  configured: waConfigured(), mode: c.mode,
  missing: [!c.phoneId && "WHATSAPP_PHONE_NUMBER_ID", !c.token && "WHATSAPP_ACCESS_TOKEN", !c.verify && "WHATSAPP_VERIFY_TOKEN"].filter(Boolean),
  template: c.template || null,
};};
export const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");
export const isOptOut = (s: string) => /^(sair|stop|parar|cancelar|descadastrar)\b/i.test((s || "").trim());
export const personalize = (tpl: string, c: any) => tpl
  .replaceAll("{empresa}", c?.name || "").replaceAll("{cidade}", c?.city || "")
  .replaceAll("{categoria}", c?.niche || "");

export async function waSend(to: string, text: string, template?: string | null, params: string[] = []) {
  const c = waConfig();
  if (!waConfigured()) throw new Error("WhatsApp não configurado no servidor (variáveis da Vercel).");
  const payload: any = template
    ? { messaging_product: "whatsapp", to, type: "template", template: { name: template, language: { code: c.lang }, components: params.length ? [{ type: "body", parameters: params.map(p => ({ type: "text", text: String(p) })) }] : [] } }
    : { messaging_product: "whatsapp", to, type: "text", text: { body: text } };
  const r = await fetch(`https://graph.facebook.com/v21.0/${c.phoneId}/messages`, {
    method: "POST", headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload), cache: "no-store",
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message || `Graph API ${r.status}`);
  return j?.messages?.[0]?.id as string | undefined;
}

export async function waTest() {
  const c = waConfig();
  if (!waConfigured()) return { configured: false, ok: false, error: "Não configurado no servidor." };
  const r = await fetch(`https://graph.facebook.com/v21.0/${c.phoneId}?fields=display_phone_number,verified_name`, {
    headers: { Authorization: `Bearer ${c.token}` }, cache: "no-store",
  });
  const j: any = await r.json().catch(() => ({}));
  return { configured: true, ok: r.ok, display_phone_number: j.display_phone_number || null,
    verified_name: j.verified_name || null, error: r.ok ? null : (j?.error?.message || String(r.status)) };
}

export function verifyWebhookSignature(raw: string, sig: string | null): boolean {
  const secret = waConfig().appSecret;
  if (!secret) return false; // sem segredo, não aceita webhook
  if (!sig?.startsWith("sha256=")) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
  try { return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig)); } catch { return false; }
}
export const tablesMissing = (e: any) => /mensagger_|relation .* does not exist|schema cache/i.test(e?.message || "");
export const SETUP_MSG = "Falta rodar supabase/mensagger.sql no Supabase (SQL Editor) uma vez.";
