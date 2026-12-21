import { NextResponse } from "next/server";
import { getServiceSupabase } from "../../../../lib/supabase-server";
import { waConfig, verifyWebhookSignature, isOptOut, onlyDigits } from "../../../../lib/mensagger-server";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  if (u.searchParams.get("hub.mode") === "subscribe" && waConfig().verify &&
      u.searchParams.get("hub.verify_token") === waConfig().verify)
    return new Response(u.searchParams.get("hub.challenge") || "", { status: 200 });
  return new Response("forbidden", { status: 403 });
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-hub-signature-256")))
    return NextResponse.json({ error: "assinatura inválida" }, { status: 401 });
  const sb = getServiceSupabase();
  if (!sb) return NextResponse.json({ error: "indisponível" }, { status: 503 });
  let payload: any; try { payload = JSON.parse(raw); } catch { return NextResponse.json({ ok: true }); }
  for (const entry of payload?.entry || []) for (const change of entry?.changes || []) {
    for (const msg of change?.value?.messages || []) {
      const phone = onlyDigits(msg.from || "");
      const text = msg.text?.body || "";
      const { data: contacts } = await sb.from("mensagger_contacts").select("*").eq("phone", phone);
      for (const c of contacts || []) {
        const patch: any = { last_inbound_at: new Date().toISOString() };
        if (isOptOut(text)) { patch.opt_in = false; patch.opt_out_at = new Date().toISOString(); }
        await sb.from("mensagger_contacts").update(patch).eq("id", c.id);
        await sb.from("mensagger_messages").insert({ user_id: c.user_id, contact_id: c.id, direction: "in", body: text, wa_message_id: msg.id || null });
        await sb.from("mensagger_queue").update({ status: "respondida" })
          .eq("contact_id", c.id).eq("status", "enviada");
        if (isOptOut(text)) await sb.from("mensagger_queue").update({ status: "cancelada" })
          .eq("contact_id", c.id).in("status", ["aguardando_envio", "aguardando_autorizacao"]);
      }
    }
  }
  return NextResponse.json({ ok: true });
}
