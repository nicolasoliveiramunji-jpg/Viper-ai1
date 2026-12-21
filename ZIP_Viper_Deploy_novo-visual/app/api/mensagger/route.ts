import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../lib/server-auth";
import { waStatus, waTest, waSend, personalize, onlyDigits, tablesMissing, SETUP_MSG, waConfig } from "../../../lib/mensagger-server";
export const dynamic = "force-dynamic";

async function state(sb: any, uid: string) {
  const [contacts, campaigns, queue, messages] = await Promise.all([
    sb.from("mensagger_contacts").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(200),
    sb.from("mensagger_campaigns").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(50),
    sb.from("mensagger_queue").select("*, mensagger_contacts(name,phone), mensagger_campaigns(name)").eq("user_id", uid).order("scheduled_at").limit(200),
    sb.from("mensagger_messages").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(50),
  ]);
  const err = contacts.error || campaigns.error || queue.error;
  if (err) throw err;
  return { contacts: contacts.data || [], campaigns: campaigns.data || [], queue: queue.data || [], messages: messages.data || [] };
}

export async function GET(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { user } = auth;
  try {
    const s = await state(user.sb, user.uid);
    const q = s.queue;
    return NextResponse.json({ whatsapp: waStatus(), ...s, stats: {
      contatos: s.contacts.length, autorizados: s.contacts.filter((c: any) => c.opt_in && !c.opt_out_at).length,
      enviadas: q.filter((x: any) => ["enviada", "respondida"].includes(x.status)).length,
      respondidas: q.filter((x: any) => x.status === "respondida").length,
      aguardando: q.filter((x: any) => x.status.startsWith("aguardando")).length,
      campanhasAtivas: s.campaigns.filter((c: any) => c.status === "ativa").length,
    }});
  } catch (e: any) {
    if (tablesMissing(e)) return NextResponse.json({ whatsapp: waStatus(), setup: SETUP_MSG, contacts: [], campaigns: [], queue: [], messages: [], stats: {} });
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { user } = auth; const sb = user.sb; const body = await req.json().catch(() => ({}));
  try {
    if (body.action === "test") return NextResponse.json(await waTest());
    if (body.action === "contact") {
      const phone = onlyDigits(String(body.phone || ""));
      if (!body.name || phone.length < 10) return NextResponse.json({ error: "Nome e telefone válidos são obrigatórios." }, { status: 400 });
      const row = { user_id: user.uid, lead_id: body.lead_id || null, name: String(body.name).slice(0, 160),
        phone, niche: body.niche || null, city: body.city || null,
        opt_in: Boolean(body.opt_in), opt_in_at: body.opt_in ? new Date().toISOString() : null,
        opt_out_at: body.opt_in ? null : undefined };
      const { data, error } = await sb.from("mensagger_contacts").upsert(row, { onConflict: "user_id,phone" }).select().single();
      if (error) throw error;
      return NextResponse.json({ contact: data });
    }
    if (body.action === "campaign") {
      const name = String(body.name || "").trim(), message = String(body.message || "").trim();
      if (!name || !message) return NextResponse.json({ error: "Nome e mensagem da campanha são obrigatórios." }, { status: 400 });
      const interval = Math.max(1, Math.min(1440, Number(body.interval_minutes) || 15));
      const { data: camp, error } = await sb.from("mensagger_campaigns").insert({
        user_id: user.uid, name, segment: body.segment || null, message,
        template_name: body.template_name || waConfig().template || null, interval_minutes: interval,
      }).select().single();
      if (error) throw error;
      let q = sb.from("mensagger_contacts").select("*").eq("user_id", user.uid);
      if (body.segment) q = q.ilike("niche", `%${body.segment}%`);
      const { data: contacts } = await q.limit(500);
      const rows = (contacts || []).map((c: any, i: number) => ({
        user_id: user.uid, campaign_id: camp.id, contact_id: c.id,
        status: c.opt_in && !c.opt_out_at ? "aguardando_envio" : "aguardando_autorizacao",
        scheduled_at: new Date(Date.now() + i * interval * 60000).toISOString(),
      }));
      if (rows.length) { const r = await sb.from("mensagger_queue").insert(rows); if (r.error) throw r.error; }
      return NextResponse.json({ campaign: camp, queued: rows.length,
        aguardandoAutorizacao: rows.filter((r: any) => r.status === "aguardando_autorizacao").length });
    }
    if (body.action === "campaign_status") {
      if (!["ativa", "pausada", "cancelada"].includes(body.status)) return NextResponse.json({ error: "Status inválido." }, { status: 400 });
      const { error } = await sb.from("mensagger_campaigns").update({ status: body.status }).eq("id", body.id).eq("user_id", user.uid);
      if (error) throw error;
      if (body.status === "cancelada") await sb.from("mensagger_queue").update({ status: "cancelada" })
        .eq("campaign_id", body.id).eq("user_id", user.uid).in("status", ["aguardando_envio", "aguardando_autorizacao"]);
      return NextResponse.json({ ok: true });
    }
    if (body.action === "process") {
      // Envia no máximo 1 por chamada (ritmo controlado, sem disparo em massa).
      const { data: due } = await sb.from("mensagger_queue")
        .select("*, mensagger_contacts(*), mensagger_campaigns(*)")
        .eq("user_id", user.uid).eq("status", "aguardando_envio")
        .lte("scheduled_at", new Date().toISOString()).order("scheduled_at").limit(1);
      const item = due?.[0];
      if (!item) return NextResponse.json({ ok: true, sent: 0, note: "Nada vencido na fila agora." });
      const contact = item.mensagger_contacts, camp = item.mensagger_campaigns;
      if (camp.status !== "ativa") return NextResponse.json({ ok: true, sent: 0, note: "Campanha não está ativa." });
      if (!contact.opt_in || contact.opt_out_at) {
        await sb.from("mensagger_queue").update({ status: "aguardando_autorizacao" }).eq("id", item.id);
        return NextResponse.json({ ok: true, sent: 0, note: "Contato sem autorização — não enviado." });
      }
      const inWindow = contact.last_inbound_at && Date.now() - new Date(contact.last_inbound_at).getTime() < 24 * 3600e3;
      const template = inWindow ? null : (camp.template_name || waConfig().template || null);
      if (!inWindow && !template) {
        await sb.from("mensagger_queue").update({ status: "falhou", error: "Fora da janela de 24h e sem template aprovado configurado." }).eq("id", item.id);
        return NextResponse.json({ ok: false, sent: 0, error: "Fora da janela de 24h: configure um template aprovado." });
      }
      try {
        const text = personalize(camp.message, contact);
        const waId = await waSend(contact.phone, text, template, template ? [contact.name] : []);
        await sb.from("mensagger_queue").update({ status: "enviada", sent_at: new Date().toISOString(), wa_message_id: waId || null, attempts: item.attempts + 1, error: null }).eq("id", item.id);
        await sb.from("mensagger_messages").insert({ user_id: user.uid, contact_id: contact.id, direction: "out", body: template ? `[template ${template}]` : text, wa_message_id: waId || null });
        return NextResponse.json({ ok: true, sent: 1, to: contact.name });
      } catch (e: any) {
        await sb.from("mensagger_queue").update({ status: "falhou", error: e.message, attempts: item.attempts + 1 }).eq("id", item.id);
        return NextResponse.json({ ok: false, sent: 0, error: e.message });
      }
    }
    return NextResponse.json({ error: "Ação desconhecida." }, { status: 400 });
  } catch (e: any) {
    if (tablesMissing(e)) return NextResponse.json({ error: SETUP_MSG, setup: SETUP_MSG }, { status: 503 });
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
