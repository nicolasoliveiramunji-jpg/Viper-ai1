// AURORA Digital — cardápio digital com QR Code para vender a
// restaurantes, lanchonetes e pizzarias (pedido do dono 2026-12-13):
// "quer fazer cardápios digitais para vender?" Monta categorias e
// itens com foto/preço, prévia no celular, publica em link público,
// gera o QR Code para imprimir e colar na mesa/balcão, e o pedido
// cai no WhatsApp do restaurante. Modelos por nicho são EXEMPLOS
// editáveis — preços para ajustar, nunca cardápio real de ninguém.
"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import QRCode from "qrcode";
import PageHeader from "../../components/ui/PageHeader";
import EmptyState, { ErrorBox } from "../../components/ui/EmptyState";
import ConfirmModal from "../../components/ui/ConfirmModal";
import Toast from "../../components/Toast";
import { useToastState } from "../../components/ui/useToastState";
import { getSupabase } from "../../lib/supabase";
import {
  buildMenuHtml,
  emptyMenu,
  formatBRL,
  menuFromTemplate,
  newMenuId,
  parsePriceBRL,
  MENU_BADGES,
  MENU_TEMPLATES,
  MENU_THEMES,
  type MenuCategory,
  type MenuData,
  type MenuItem,
  type MenuRow,
} from "../../lib/menu";

async function authToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const { data } = await sb.auth.getSession().catch(() => ({ data: { session: null } }));
    const token = data.session?.access_token ?? null;
    if (token) return token;
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

function fileToResizedDataUrl(file: File, max = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("canvas"));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("imagem inválida")); };
    img.src = url;
  });
}

const labelCls = "mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400";

const TEMPLATE_EMOJI: Record<string, string> = {
  pizzaria: "🍕",
  lanchonete: "🍔",
  acai: "🍨",
  restaurante: "🍽️",
  cafeteria: "☕",
  sushi: "🍣",
};

function blankItem(): MenuItem {
  return { id: newMenuId("item"), name: "", description: "", price: 0, compareAtPrice: 0, badges: [], photoUrl: "", highlight: false };
}

/** Menus salvos antes dos campos novos (capa/promo/horários/badges…)
 *  chegam sem eles — completa com padrões para o editor não quebrar. */
function normalizeMenu(raw: MenuData): MenuData {
  const m = (raw ?? {}) as Partial<MenuData>;
  const categories = (Array.isArray(m.categories) ? m.categories : []).map((c) => ({
    id: c.id || newMenuId("cat"),
    name: c.name ?? "",
    items: (Array.isArray(c.items) ? c.items : []).map((i) => ({
      id: i.id || newMenuId("item"),
      name: i.name ?? "",
      description: i.description ?? "",
      price: typeof i.price === "number" ? i.price : 0,
      compareAtPrice: typeof i.compareAtPrice === "number" ? i.compareAtPrice : 0,
      badges: Array.isArray(i.badges) ? i.badges.filter((b) => typeof b === "string") : [],
      photoUrl: i.photoUrl ?? "",
      highlight: i.highlight === true,
    })),
  }));
  return {
    name: m.name ?? "",
    tagline: m.tagline ?? "",
    whatsapp: m.whatsapp ?? "",
    logoUrl: m.logoUrl ?? "",
    coverUrl: m.coverUrl ?? "",
    promoText: m.promoText ?? "",
    hours: m.hours ?? "",
    deliveryInfo: m.deliveryInfo ?? "",
    address: m.address ?? "",
    pixNote: m.pixNote === true,
    theme: m.theme || MENU_THEMES[1].color,
    categories: categories.length > 0 ? categories : emptyMenu().categories,
  };
}

function escHtml(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

type DragPayload =
  | { kind: "cat"; id: string }
  | { kind: "item"; catId: string; id: string };

export default function Digital() {
  const [menu, setMenu] = useState<MenuData>(() => emptyMenu());
  const [editId, setEditId] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<{ url: string; warning?: string } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [history, setHistory] = useState<MenuRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [tableMissing, setTableMissing] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<MenuRow | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [drag, setDrag] = useState<DragPayload | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const t = useToastState();
  const topRef = useRef<HTMLDivElement>(null);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const token = await authToken();
      if (!token) throw new Error("Faça login para ver seus cardápios.");
      const res = await fetch("/api/digital", { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data?.error === "string" && data.error ? data.error : "Não consegui carregar seus cardápios.");
      setHistory(Array.isArray(data?.menus) ? data.menus : []);
      setTableMissing(data?.tableMissing === true);
    } catch (e) {
      setHistoryError(e instanceof Error && e.message ? e.message : "Não consegui carregar seus cardápios.");
    } finally {
      setHistoryLoading(false);
    }
  }, []);
  useEffect(() => { loadHistory(); }, [loadHistory]);

  // Prévia = o HTML exato que será publicado (iframe isolado).
  const previewHtml = useMemo(() => {
    const draft: MenuData = {
      ...menu,
      name: menu.name.trim() || "Nome do restaurante",
      whatsapp: menu.whatsapp.replace(/\D/g, "") || "5585999999999",
      categories: menu.categories
        .map((c) => ({ ...c, items: c.items.filter((i) => i.name.trim()) }))
        .filter((c) => c.items.length > 0),
    };
    if (draft.categories.length === 0) {
      draft.categories = [{ id: "x", name: "Mais pedidos", items: [{ id: "y", name: "Seu item aqui", description: "Descrição do prato", price: 29.9, compareAtPrice: 0, badges: [], photoUrl: "", highlight: true }] }];
    }
    return buildMenuHtml(draft);
  }, [menu]);

  function patchMenu(patch: Partial<MenuData>) {
    setMenu((m) => ({ ...m, ...patch }));
  }
  function patchCategory(catId: string, patch: Partial<MenuCategory>) {
    setMenu((m) => ({ ...m, categories: m.categories.map((c) => (c.id === catId ? { ...c, ...patch } : c)) }));
  }
  function patchItem(catId: string, itemId: string, patch: Partial<MenuItem>) {
    setMenu((m) => ({
      ...m,
      categories: m.categories.map((c) =>
        c.id === catId ? { ...c, items: c.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) } : c
      ),
    }));
  }
  function move<T>(list: T[], index: number, dir: -1 | 1): T[] {
    const next = [...list];
    const target = index + dir;
    if (target < 0 || target >= next.length) return list;
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  }

  async function uploadPhoto(file: File, apply: (url: string) => void, key: string) {
    setUploadingKey(key);
    try {
      const dataUrl = await fileToResizedDataUrl(file);
      const token = await authToken();
      if (!token) throw new Error("Faça login para enviar fotos.");
      const res = await fetch("/api/digital/photo", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ dataUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) throw new Error(typeof data?.error === "string" && data.error ? data.error : "Não foi possível subir a foto.");
      apply(String(data.url));
      t.show("Foto adicionada ✓");
    } catch (e) {
      t.show(e instanceof Error && e.message ? e.message : "Não foi possível subir a foto.", "error");
    } finally {
      setUploadingKey(null);
    }
  }

  function applyTemplate(id: string) {
    const fromTemplate = menuFromTemplate(id);
    if (!fromTemplate) return;
    setMenu((m) => ({
      ...normalizeMenu(fromTemplate),
      name: m.name, whatsapp: m.whatsapp, logoUrl: m.logoUrl, coverUrl: m.coverUrl,
      promoText: m.promoText, hours: m.hours, deliveryInfo: m.deliveryInfo,
      address: m.address, pixNote: m.pixNote,
    }));
    setCollapsed({});
    setEditId(null);
    setPublished(null);
    setQrDataUrl(null);
    t.show("Modelo carregado — itens e preços são EXEMPLOS, ajuste tudo antes de vender.", "info");
  }

  function newMenu() {
    setMenu(emptyMenu());
    setCollapsed({});
    setEditId(null);
    setPublished(null);
    setQrDataUrl(null);
    setError(null);
    topRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  function editMenu(row: MenuRow) {
    setMenu(normalizeMenu(row.data));
    setCollapsed({});
    setEditId(row.id);
    setPublished({ url: row.url });
    makeQr(row.url);
    setError(null);
    topRef.current?.scrollIntoView({ behavior: "smooth" });
    t.show(`Editando "${row.name}" — republicar mantém o mesmo link e o mesmo QR.`, "info");
  }

  async function makeQr(url: string) {
    try {
      const dataUrl = await QRCode.toDataURL(url, { width: 720, margin: 2, errorCorrectionLevel: "M" });
      setQrDataUrl(dataUrl);
    } catch {
      setQrDataUrl(null);
    }
  }

  async function publish() {
    setPublishing(true);
    setError(null);
    try {
      const token = await authToken();
      if (!token) throw new Error("Faça login para publicar o cardápio.");
      const res = await fetch("/api/digital", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ menu, id: editId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        throw new Error(typeof data?.error === "string" && data.error ? data.error : "Não foi possível publicar o cardápio agora.");
      }
      setPublished({ url: String(data.url), warning: typeof data.warning === "string" ? data.warning : undefined });
      if (data.menu?.id) setEditId(String(data.menu.id));
      await makeQr(String(data.url));
      t.show(editId ? "Cardápio atualizado — mesmo link, mesmo QR ✓" : "Cardápio publicado ✓ Agora baixe/imprima o QR Code.");
      await loadHistory();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Não foi possível publicar o cardápio agora.");
    } finally {
      setPublishing(false);
    }
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      t.show("Link copiado ✓");
    } catch {
      t.show("Não consegui copiar — copie o link manualmente.", "error");
    }
  }

  async function downloadQr() {
    if (!published) return;
    try {
      const dataUrl = await QRCode.toDataURL(published.url, { width: 1400, margin: 2, errorCorrectionLevel: "M" });
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `qr-cardapio-${(menu.name || "aurora-digital").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
      a.click();
    } catch {
      t.show("Não consegui gerar o QR para baixar.", "error");
    }
  }

  async function printSheet(kind: "a4" | "mesa") {
    if (!published) return;
    let qr = qrDataUrl;
    if (!qr) {
      try { qr = await QRCode.toDataURL(published.url, { width: 1000, margin: 2 }); } catch { qr = null; }
    }
    if (!qr) { t.show("Não consegui gerar o QR para imprimir.", "error"); return; }
    const theme = /^#[0-9a-fA-F]{6}$/.test(menu.theme) ? menu.theme : "#d92b2b";
    const name = escHtml(menu.name || "Cardápio");
    const tagline = escHtml(menu.tagline || "");
    const promo = escHtml(menu.promoText || "");
    const hours = escHtml(menu.hours || "");
    const delivery = escHtml(menu.deliveryInfo || "");
    const address = escHtml(menu.address || "");
    const url = escHtml(published.url);
    const infoLines = [
      hours ? `🕒 ${hours}` : "",
      delivery ? `🛵 ${delivery}` : "",
      address ? `📍 ${address}` : "",
      menu.pixNote ? "💠 Aceita Pix" : "",
    ].filter(Boolean);

    const card = (big: boolean) => `
    <div class="cut"><span class="scissors">✂</span>
      <div class="card">
        <div class="head">
          <h1>${name}</h1>
          ${tagline ? `<div class="tag">${tagline}</div>` : ""}
          <div class="kind">Cardápio digital</div>
        </div>
        ${promo ? `<div class="promo">${promo}</div>` : ""}
        <div class="qrwrap"><img src="${qr}" alt="QR Code do cardápio"></div>
        <div class="cta">Aponte a câmera e veja o cardápio</div>
        <div class="wa">💬 Peça pelo WhatsApp</div>
        ${infoLines.length ? `<div class="info">${infoLines.join("<br>")}</div>` : ""}
        ${big ? `<div class="url">${url}</div>` : ""}
      </div>
    </div>`;

    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>QR Code — ${name}</title>
<style>@page{size:A4;margin:14mm}*{box-sizing:border-box}
body{font-family:system-ui,sans-serif;text-align:center;color:#111;margin:0;padding:${kind === "a4" ? "12px" : "4px"}}
.sheet{display:${kind === "a4" ? "block" : "grid"};${kind === "mesa" ? "grid-template-columns:1fr 1fr;gap:18px" : ""}}
.cut{position:relative;border:2px dashed #b9b9b9;border-radius:30px;padding:10px;${kind === "a4" ? "max-width:580px;margin:0 auto" : ""}}
.scissors{position:absolute;top:-13px;left:22px;background:#fff;padding:0 6px;font-size:16px;color:#888}
.card{border-radius:24px;overflow:hidden;border:1px solid #e5e5e5;padding-bottom:22px}
.head{background:linear-gradient(135deg,${theme},${theme}b3 55%,#101828);color:#fff;padding:${kind === "a4" ? "34px 24px 26px" : "20px 14px 16px"}}
h1{font-size:${kind === "a4" ? "42px" : "26px"};margin:0;line-height:1.1}
.tag{font-size:${kind === "a4" ? "18px" : "14px"};opacity:.92;margin-top:6px}
.kind{display:inline-block;margin-top:12px;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.5);padding:5px 14px;border-radius:999px;font-size:${kind === "a4" ? "14px" : "12px"};font-weight:700}
.promo{background:#fff7e0;color:#8a5a00;font-weight:800;font-size:${kind === "a4" ? "20px" : "15px"};padding:12px 16px}
.qrwrap{padding:${kind === "a4" ? "28px 0 6px" : "16px 0 2px"}}
img{width:${kind === "a4" ? "340px" : "205px"};height:${kind === "a4" ? "340px" : "205px"}}
.cta{font-size:${kind === "a4" ? "27px" : "18px"};font-weight:800;margin-top:14px;padding:0 14px}
.wa{display:inline-block;background:#22c55e;color:#fff;font-weight:800;font-size:${kind === "a4" ? "19px" : "15px"};padding:10px 22px;border-radius:999px;margin-top:14px}
.info{font-size:${kind === "a4" ? "17px" : "13px"};color:#444;line-height:1.65;margin-top:16px;padding:0 16px}
.url{font-size:13px;color:#777;margin:14px 0 22px;word-break:break-all;padding:0 18px}
</style></head>
<body><div class="sheet">${kind === "a4" ? card(true) : card(false) + card(false)}</div>
<script>window.onload=function(){window.print()}<\/script></body></html>`;
    const blob = new Blob([html], { type: "text/html" });
    const blobUrl = URL.createObjectURL(blob);
    const win = window.open(blobUrl, "_blank");
    if (!win) t.show("O navegador bloqueou a janela de impressão — baixe o QR em PNG e imprima.", "error");
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
  }

  /* Arrastar para reordenar (desktop): a alça ⠿ inicia o arrasto e o
     card inteiro vira a imagem arrastada; as setas ↑↓ seguem no mobile. */
  function startDrag(e: DragEvent<HTMLElement>, payload: DragPayload) {
    setDrag(payload);
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", payload.id); } catch { /* alguns navegadores exigem */ }
    const card = (e.currentTarget as HTMLElement).closest("[data-drag-card]");
    if (card) e.dataTransfer.setDragImage(card as HTMLElement, 28, 24);
  }
  function endDrag() { setDrag(null); setDropKey(null); }
  function dropPosition(e: DragEvent<HTMLElement>): "before" | "after" {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return e.clientY < rect.top + rect.height / 2 ? "before" : "after";
  }
  function overCategory(e: DragEvent<HTMLElement>, catId: string) {
    if (!drag || drag.kind !== "cat" || drag.id === catId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDropKey(`cat:${catId}:${dropPosition(e)}`);
  }
  function dropOnCategory(e: DragEvent<HTMLElement>, catId: string) {
    if (!drag || drag.kind !== "cat" || drag.id === catId) return;
    e.preventDefault();
    const pos = dropPosition(e);
    const fromId = drag.id;
    setMenu((m) => {
      const cats = [...m.categories];
      const from = cats.findIndex((c) => c.id === fromId);
      if (from < 0) return m;
      const [moved] = cats.splice(from, 1);
      let to = cats.findIndex((c) => c.id === catId);
      if (to < 0) return m;
      if (pos === "after") to += 1;
      cats.splice(to, 0, moved);
      return { ...m, categories: cats };
    });
    endDrag();
  }
  function overItem(e: DragEvent<HTMLElement>, catId: string, itemId: string) {
    if (!drag || drag.kind !== "item" || drag.id === itemId) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setDropKey(`item:${catId}:${itemId}:${dropPosition(e)}`);
  }
  function dropOnItem(e: DragEvent<HTMLElement>, targetCatId: string, targetItemId: string) {
    if (!drag || drag.kind !== "item" || drag.id === targetItemId) return;
    e.preventDefault();
    e.stopPropagation();
    const pos = dropPosition(e);
    const { catId: fromCatId, id: fromId } = drag;
    setMenu((m) => {
      const source = m.categories.find((c) => c.id === fromCatId);
      const moved = source?.items.find((i) => i.id === fromId);
      if (!source || !moved) return m;
      const categories = m.categories.map((c) => {
        const items = c.items.filter((i) => i.id !== fromId);
        if (c.id !== targetCatId) return { ...c, items };
        let to = items.findIndex((i) => i.id === targetItemId);
        if (to < 0) to = items.length;
        else if (pos === "after") to += 1;
        items.splice(to, 0, moved);
        return { ...c, items };
      });
      return { ...m, categories };
    });
    endDrag();
  }
  function dropIndicator(key: string): string {
    if (dropKey === `${key}:before`) return " shadow-[0_-3px_0_0_#4fb3c9]";
    if (dropKey === `${key}:after`) return " shadow-[0_3px_0_0_#4fb3c9]";
    return "";
  }

  async function removeMenu(row: MenuRow) {
    setDeletingId(row.id);
    try {
      const token = await authToken();
      if (!token) throw new Error("Faça login de novo.");
      const res = await fetch(`/api/digital?id=${encodeURIComponent(row.id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data?.error === "string" && data.error ? data.error : "Não foi possível apagar.");
      setHistory((h) => h.filter((x) => x.id !== row.id));
      if (editId === row.id) newMenu();
      t.show(`Cardápio apagado: ${row.name}`);
    } catch (e) {
      t.show(e instanceof Error && e.message ? e.message : "Não foi possível apagar.", "error");
    } finally {
      setDeletingId(null);
    }
  }

  const totalItems = menu.categories.reduce((acc, c) => acc + c.items.filter((i) => i.name.trim()).length, 0);

  return (
    <div className="space-y-5" ref={topRef}>
      <PageHeader
        eyebrow="AURORA Digital · Cardápio com QR Code"
        title="AURORA Digital"
        description="Monte o cardápio, publique o link, imprima o QR Code e cole na mesa ou no balcão. O cliente aponta a câmera, vê os itens e pede direto no WhatsApp do restaurante."
        actions={<button type="button" className="btn-ghost" onClick={newMenu}>+ Novo cardápio</button>}
      />

      <section className="card card-premium p-5 sm:p-6 fade-up" aria-label="Quer fazer cardápios digitais para vender?">
        <span className="eyebrow">Produto para vender</span>
        <h2 className="section-title text-xl mt-1.5">Quer fazer cardápios digitais para vender?</h2>
        <p className="text-sm text-zinc-400 mt-2 leading-relaxed max-w-3xl">
          Restaurante, lanchonete, pizzaria, açaí, marmita — todo lugar que vende comida precisa de cardápio.
          Você monta aqui em minutos, entrega o <b className="text-zinc-200">link + QR Code impresso</b> e o pedido cai no
          WhatsApp do dono. Sem mensalidade de aplicativo de delivery, sem papel plastificado desatualizado:
          mudou o preço, você republica e o <b className="text-zinc-200">mesmo QR continua valendo</b>.
        </p>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mt-4">
          {MENU_TEMPLATES.map((tpl) => {
            const count = tpl.categories.reduce((acc, [, items]) => acc + items.length, 0);
            return (
              <button
                key={tpl.id} type="button" onClick={() => applyTemplate(tpl.id)}
                className="group text-left rounded-2xl border border-white/10 bg-white/[.03] p-4 min-h-[104px] transition hover:border-cyan-300/50 hover:bg-cyan-400/[.06] active:scale-[.98]"
                aria-label={`Usar modelo de exemplo: ${tpl.label}`}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="text-3xl leading-none" aria-hidden="true">{TEMPLATE_EMOJI[tpl.id] ?? "🍽️"}</span>
                  <span className="w-4 h-4 rounded-full border border-white/30 shrink-0 mt-0.5" style={{ background: tpl.theme }} aria-hidden="true" />
                </span>
                <span className="block font-bold text-sm mt-2.5 leading-tight">{tpl.label}</span>
                <span className="block text-xs text-zinc-400 mt-1">
                  {tpl.categories.length} categorias · {count} itens de exemplo
                </span>
                <span className="block text-xs font-bold text-cyan-300 mt-2">Usar este modelo →</span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-1.5 mt-4" aria-hidden="true">
          {["📱 Link público", "🔳 QR Code p/ imprimir", "💬 Pedido no WhatsApp", "♻️ Mesmo QR ao republicar"].map(f => (
            <span key={f} className="chip">{f}</span>
          ))}
        </div>
        <p className="hint mt-3">Os modelos vêm com itens e preços de <b>exemplo</b> — ajuste tudo com os dados reais do cliente antes de entregar.</p>
      </section>

      <div className="grid lg:grid-cols-[1fr_380px] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          <section className="card card-premium p-5 sm:p-6" aria-label="Dados do restaurante">
            <span className="eyebrow">Etapa 1 de 3</span>
            <h2 className="section-title mb-4 mt-1.5">Restaurante</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <label><span className={labelCls}>Nome do restaurante</span>
                <input value={menu.name} onChange={(e) => patchMenu({ name: e.target.value })} placeholder="Ex.: Pizzaria do Zé" maxLength={80} />
              </label>
              <label><span className={labelCls}>WhatsApp dos pedidos (com DDD)</span>
                <input value={menu.whatsapp} onChange={(e) => patchMenu({ whatsapp: e.target.value })} placeholder="Ex.: 85 99999-9999" inputMode="tel" maxLength={20} />
              </label>
              <label className="sm:col-span-2"><span className={labelCls}>Frase de destaque (opcional)</span>
                <input value={menu.tagline} onChange={(e) => patchMenu({ tagline: e.target.value })} placeholder="Ex.: Pizza artesanal saindo do forno" maxLength={140} />
              </label>
              <label className="sm:col-span-2"><span className={labelCls}>🎉 Banner de promoção (opcional)</span>
                <input value={menu.promoText} onChange={(e) => patchMenu({ promoText: e.target.value })} placeholder="Ex.: 🔥 Terça em dobro: 2 pizzas pelo preço de 1" maxLength={120} />
              </label>
              <label><span className={labelCls}>🕒 Horários (opcional)</span>
                <input value={menu.hours} onChange={(e) => patchMenu({ hours: e.target.value })} placeholder="Ex.: Seg a Dom, 18h às 23h" maxLength={120} />
              </label>
              <label><span className={labelCls}>🛵 Entrega (opcional)</span>
                <input value={menu.deliveryInfo} onChange={(e) => patchMenu({ deliveryInfo: e.target.value })} placeholder="Ex.: Entrega grátis acima de R$ 50" maxLength={160} />
              </label>
              <label className="sm:col-span-2"><span className={labelCls}>📍 Endereço (opcional)</span>
                <input value={menu.address} onChange={(e) => patchMenu({ address: e.target.value })} placeholder="Ex.: Rua das Flores, 123 — Centro" maxLength={160} />
              </label>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button" className="chip !min-h-[44px] !px-4 !text-sm font-bold" aria-pressed={menu.pixNote}
                onClick={() => patchMenu({ pixNote: !menu.pixNote })}
              >
                💠 Aceita Pix {menu.pixNote ? "✓" : ""}
              </button>
              <span className="hint">Ligado, o cardápio e o QR impresso avisam que aceita Pix.</span>
            </div>
            <div className="mt-4">
              <span className={labelCls}>Cor do cardápio</span>
              <div className="flex flex-wrap items-center gap-2">
                {MENU_THEMES.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    className="chip"
                    aria-pressed={menu.theme === th.color}
                    onClick={() => patchMenu({ theme: th.color })}
                  >
                    <span className="inline-block w-3 h-3 rounded-full mr-1.5 align-[-1px]" style={{ background: th.color }} aria-hidden="true" />
                    {th.label}
                  </button>
                ))}
                <label className="chip flex items-center gap-2 cursor-pointer">
                  Outra cor
                  <input
                    type="color"
                    value={menu.theme}
                    onChange={(e) => patchMenu({ theme: e.target.value })}
                    className="!w-8 !h-6 !p-0 !border-0 bg-transparent cursor-pointer"
                    aria-label="Escolher outra cor"
                  />
                </label>
              </div>
            </div>
            <div className="mt-5 grid sm:grid-cols-[1fr_auto] gap-4 items-start">
              <div>
                <span className={labelCls}>Foto de capa (opcional)</span>
                {menu.coverUrl
                  ? <img src={menu.coverUrl} alt="Capa do cardápio" className="w-full h-32 rounded-2xl object-cover border border-white/10" />
                  : (
                    <span className="w-full h-32 grid place-items-center rounded-2xl border-2 border-dashed border-cyan-300/50 bg-cyan-400/[.06] text-center px-4">
                      <span className="text-sm text-zinc-300">📸 Coloque uma foto aqui — capa do cardápio</span>
                    </span>
                  )}
                <div className="flex flex-wrap gap-2 mt-2.5">
                  <label className="btn-ghost cursor-pointer text-sm">
                    {uploadingKey === "cover" ? "Enviando…" : menu.coverUrl ? "Trocar capa" : "Enviar foto de capa"}
                    <input
                      type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadPhoto(f, (url) => patchMenu({ coverUrl: url }), "cover"); e.target.value = ""; }}
                    />
                  </label>
                  {menu.coverUrl && (
                    <button type="button" className="btn-ghost !text-xs" onClick={() => patchMenu({ coverUrl: "" })}>Remover capa</button>
                  )}
                </div>
              </div>
              <div>
                <span className={labelCls}>Logo (opcional)</span>
                <div className="flex sm:flex-col flex-wrap items-center gap-3">
                  {menu.logoUrl
                    ? <img src={menu.logoUrl} alt="Logo" className="w-20 h-20 rounded-2xl object-cover border border-white/10" />
                    : <span className="w-20 h-20 grid place-items-center rounded-2xl border-2 border-dashed border-cyan-300/50 bg-cyan-400/[.06] text-2xl" aria-hidden="true">📸</span>}
                  <label className="btn-ghost cursor-pointer text-sm">
                    {uploadingKey === "logo" ? "Enviando…" : menu.logoUrl ? "Trocar logo" : "📸 Coloque uma foto aqui — logo"}
                    <input
                      type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadPhoto(f, (url) => patchMenu({ logoUrl: url }), "logo"); e.target.value = ""; }}
                    />
                  </label>
                  {menu.logoUrl && (
                    <button type="button" className="btn-ghost !text-xs" onClick={() => patchMenu({ logoUrl: "" })}>Remover logo</button>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="card card-premium p-5 sm:p-6" aria-label="Categorias e itens">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="min-w-0"><span className="eyebrow">Etapa 2 de 3</span>
              <h2 className="section-title mt-1.5">Categorias e itens</h2></div>
              <span className="text-xs text-zinc-500">{totalItems} {totalItems === 1 ? "item" : "itens"} · {menu.categories.length} {menu.categories.length === 1 ? "categoria" : "categorias"}</span>
            </div>
            <p className="hint mb-4 hidden sm:block">Arraste pela alça <b className="text-zinc-300">⠿</b> para reordenar categorias e itens (item pode mudar de categoria). No celular, use as setas ↑↓ e recolha categorias longas com ▾.</p>
            <p className="hint mb-4 sm:hidden">Use as setas ↑↓ para reordenar e recolha categorias longas com ▾.</p>
            <div className="space-y-5">
              {menu.categories.map((cat, catIndex) => (
                <div
                  key={cat.id} data-drag-card
                  onDragOver={(e) => overCategory(e, cat.id)}
                  onDrop={(e) => dropOnCategory(e, cat.id)}
                  className={`rounded-2xl border border-white/10 p-4 space-y-3 transition${dropIndicator(`cat:${cat.id}`)}${drag?.kind === "cat" && drag.id === cat.id ? " opacity-50" : ""}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      draggable
                      onDragStart={(e) => startDrag(e, { kind: "cat", id: cat.id })}
                      onDragEnd={endDrag}
                      className="hidden sm:grid place-items-center w-9 min-h-[44px] cursor-grab active:cursor-grabbing text-zinc-500 hover:text-cyan-300 select-none text-lg"
                      title="Arraste para reordenar a categoria" aria-hidden="true"
                    >⠿</span>
                    <button
                      type="button" className="btn-ghost !px-3 !text-sm min-w-[44px]"
                      aria-expanded={!collapsed[cat.id]}
                      aria-label={collapsed[cat.id] ? `Expandir categoria ${cat.name}` : `Recolher categoria ${cat.name}`}
                      onClick={() => setCollapsed((c) => ({ ...c, [cat.id]: !c[cat.id] }))}
                    >{collapsed[cat.id] ? "▸" : "▾"}</button>
                    <input
                      value={cat.name}
                      onChange={(e) => patchCategory(cat.id, { name: e.target.value })}
                      placeholder="Nome da categoria"
                      maxLength={60}
                      className="flex-1 min-w-[160px] font-bold"
                      aria-label="Nome da categoria"
                    />
                    <button type="button" className="btn-ghost !px-2.5 !text-sm min-w-[44px]" disabled={catIndex === 0}
                      onClick={() => patchMenu({ categories: move(menu.categories, catIndex, -1) })} aria-label="Subir categoria">↑</button>
                    <button type="button" className="btn-ghost !px-2.5 !text-sm min-w-[44px]" disabled={catIndex === menu.categories.length - 1}
                      onClick={() => patchMenu({ categories: move(menu.categories, catIndex, 1) })} aria-label="Descer categoria">↓</button>
                    <button type="button" className="btn-ghost !px-3 !text-xs text-red-300" disabled={menu.categories.length === 1}
                      onClick={() => patchMenu({ categories: menu.categories.filter((c) => c.id !== cat.id) })}>Apagar categoria</button>
                  </div>

                  {collapsed[cat.id] ? (
                    <p className="hint px-1">
                      {cat.items.length} {cat.items.length === 1 ? "item recolhido" : "itens recolhidos"} — toque em ▸ para editar.
                    </p>
                  ) : (<>
                  {cat.items.map((item, itemIndex) => (
                    <div
                      key={item.id} data-drag-card
                      onDragOver={(e) => overItem(e, cat.id, item.id)}
                      onDrop={(e) => dropOnItem(e, cat.id, item.id)}
                      className={`rounded-xl border border-white/5 bg-white/[.02] p-3 space-y-2.5 transition${dropIndicator(`item:${cat.id}:${item.id}`)}${drag?.kind === "item" && drag.id === item.id ? " opacity-50" : ""}`}
                    >
                      <div className="flex flex-wrap gap-2">
                        <span
                          draggable
                          onDragStart={(e) => startDrag(e, { kind: "item", catId: cat.id, id: item.id })}
                          onDragEnd={endDrag}
                          className="hidden sm:grid place-items-center w-8 min-h-[44px] cursor-grab active:cursor-grabbing text-zinc-500 hover:text-cyan-300 select-none text-lg"
                          title="Arraste para reordenar o item" aria-hidden="true"
                        >⠿</span>
                        <input
                          value={item.name}
                          onChange={(e) => patchItem(cat.id, item.id, { name: e.target.value })}
                          placeholder="Nome do item (ex.: Pizza Calabresa)"
                          maxLength={90}
                          className="flex-1 min-w-[180px]"
                          aria-label="Nome do item"
                        />
                        <input
                          value={item.price > 0 ? String(item.price).replace(".", ",") : ""}
                          onChange={(e) => {
                            const n = parsePriceBRL(e.target.value);
                            patchItem(cat.id, item.id, { price: Number.isFinite(n) && n > 0 ? n : 0 });
                          }}
                          placeholder="Preço (ex.: 49,90)"
                          inputMode="decimal"
                          className="!w-28"
                          aria-label="Preço do item"
                        />
                        <input
                          value={item.compareAtPrice > 0 ? String(item.compareAtPrice).replace(".", ",") : ""}
                          onChange={(e) => {
                            const n = parsePriceBRL(e.target.value);
                            patchItem(cat.id, item.id, { compareAtPrice: Number.isFinite(n) && n > 0 ? n : 0 });
                          }}
                          placeholder="De (preço antigo)"
                          inputMode="decimal"
                          className="!w-36"
                          aria-label="Preço antigo (de) do item, opcional"
                          title="Preço antigo riscado — preencha só se estiver em promoção de verdade"
                        />
                      </div>
                      <input
                        value={item.description}
                        onChange={(e) => patchItem(cat.id, item.id, { description: e.target.value })}
                        placeholder="Descrição (ingredientes, tamanho…)"
                        maxLength={240}
                        aria-label="Descrição do item"
                      />
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Selos do item">
                        {MENU_BADGES.map((b) => {
                          const active = (item.badges ?? []).includes(b.id);
                          return (
                            <button
                              key={b.id} type="button" className="chip !min-h-[44px] !text-xs font-bold"
                              aria-pressed={active}
                              onClick={() => patchItem(cat.id, item.id, {
                                badges: active ? item.badges.filter((x) => x !== b.id) : [...(item.badges ?? []), b.id],
                              })}
                            >
                              {b.emoji} {b.label}{active ? " ✓" : ""}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {item.photoUrl
                          ? <img src={item.photoUrl} alt="" className="w-10 h-10 rounded-lg object-cover border border-white/10" />
                          : <span className="w-10 h-10 grid place-items-center rounded-lg border-2 border-dashed border-cyan-300/50 bg-cyan-400/[.06]" aria-hidden="true">📸</span>}
                        <label className="btn-ghost cursor-pointer !px-3 !text-xs">
                          {uploadingKey === item.id ? "Enviando…" : item.photoUrl ? "Trocar foto" : "📸 Coloque uma foto aqui"}
                          <input
                            type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                            onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadPhoto(f, (url) => patchItem(cat.id, item.id, { photoUrl: url }), item.id); e.target.value = ""; }}
                          />
                        </label>
                        {item.photoUrl && (
                          <button type="button" className="btn-ghost !px-2.5 !text-xs" onClick={() => patchItem(cat.id, item.id, { photoUrl: "" })}>Remover foto</button>
                        )}
                        <button
                          type="button" className="chip !min-h-[44px] font-bold" aria-pressed={item.highlight}
                          onClick={() => patchItem(cat.id, item.id, { highlight: !item.highlight })}
                        >
                          ★ Destaque
                        </button>
                        <span className="ml-auto flex gap-1.5">
                          <button type="button" className="btn-ghost !px-2.5 !text-sm min-w-[44px]" disabled={itemIndex === 0}
                            onClick={() => patchCategory(cat.id, { items: move(cat.items, itemIndex, -1) })} aria-label="Subir item">↑</button>
                          <button type="button" className="btn-ghost !px-2.5 !text-sm min-w-[44px]" disabled={itemIndex === cat.items.length - 1}
                            onClick={() => patchCategory(cat.id, { items: move(cat.items, itemIndex, 1) })} aria-label="Descer item">↓</button>
                          <button type="button" className="btn-ghost !px-3 !text-xs text-red-300"
                            onClick={() => patchCategory(cat.id, { items: cat.items.filter((i) => i.id !== item.id) })}>Apagar</button>
                        </span>
                      </div>
                      {item.price > 0 && (
                        <p className="text-xs text-zinc-500">
                          No cardápio:{" "}
                          {item.compareAtPrice > item.price && (
                            <><s>{formatBRL(item.compareAtPrice)}</s>{" "}
                            <span className="badge badge-amber mr-1">-{Math.round((1 - item.price / item.compareAtPrice) * 100)}%</span></>
                          )}
                          <b className="text-zinc-300">{formatBRL(item.price)}</b>
                          {item.compareAtPrice > 0 && item.compareAtPrice <= item.price && (
                            <span className="text-amber-300"> · o preço antigo precisa ser maior que o atual para riscar</span>
                          )}
                        </p>
                      )}
                    </div>
                  ))}

                  <button
                    type="button" className="btn-ghost text-sm"
                    onClick={() => patchCategory(cat.id, { items: [...cat.items, blankItem()] })}
                  >
                    + Adicionar item em {cat.name || "categoria"}
                  </button>
                  </>)}
                </div>
              ))}
            </div>
            <button
              type="button" className="btn-ghost mt-4"
              disabled={menu.categories.length >= 12}
              onClick={() => patchMenu({ categories: [...menu.categories, { id: newMenuId("cat"), name: "Nova categoria", items: [blankItem()] }] })}
            >
              + Adicionar categoria
            </button>
          </section>

          <section className="card card-premium p-5 sm:p-6" aria-label="Publicar e QR Code">
            <span className="eyebrow">Etapa 3 de 3</span>
            <h2 className="section-title mb-2 mt-1.5">Publicar e gerar o QR Code</h2>
            <p className="hint mb-4">
              {editId
                ? "Você está editando um cardápio já publicado: republicar atualiza o conteúdo mantendo o mesmo link e o mesmo QR Code impresso."
                : "Ao publicar, o cardápio ganha um link público e o QR Code para imprimir e colar na mesa, no balcão ou na vitrine."}
            </p>
            {error && <div className="mb-4"><ErrorBox message={error} /></div>}
            <button type="button" className="btn btn-shine anim-glow !px-7" onClick={publish} disabled={publishing}>
              {publishing ? "Publicando…" : editId ? "Republicar cardápio" : "Publicar cardápio e gerar QR"}
            </button>

            {published && (
              <div className="mt-5 rounded-2xl border border-cyan-400/30 bg-cyan-400/5 p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row gap-5 items-center">
                  {qrDataUrl && (
                    <img src={qrDataUrl} alt="QR Code do cardápio" className="w-44 h-44 rounded-2xl bg-white p-2 shrink-0" />
                  )}
                  <div className="min-w-0 text-center sm:text-left">
                    <p className="font-bold">Cardápio no ar ✓</p>
                    <a href={published.url} target="_blank" rel="noopener noreferrer" className="text-sm text-cyan-200 break-all underline">
                      {published.url}
                    </a>
                    {published.warning && <p className="hint mt-2 leading-relaxed">{published.warning}</p>}
                    <div className="flex flex-wrap justify-center sm:justify-start gap-2 mt-4">
                      <button type="button" className="btn-ghost text-sm" onClick={() => copyLink(published.url)}>Copiar link</button>
                      <button type="button" className="btn-ghost text-sm" onClick={downloadQr}>Baixar QR (PNG)</button>
                      <button type="button" className="btn text-sm" onClick={() => printSheet("a4")}>Imprimir folha A4</button>
                      <button type="button" className="btn-ghost text-sm" onClick={() => printSheet("mesa")}>Cartão de mesa (2 por folha)</button>
                    </div>
                    <p className="hint mt-3">
                      A folha A4 sai com cabeçalho na cor do cardápio, QR grande, “Peça pelo WhatsApp”
                      {menu.promoText ? ", a promoção" : ""}{menu.hours ? ", os horários" : ""}{menu.pixNote ? " e o aviso de Pix" : ""},
                      com guia de corte tracejado. O cartão de mesa imprime 2 por folha A4 para colar em cada mesa.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        <aside className="lg:sticky lg:top-5" aria-label="Prévia no celular">
          <div className="relative mx-auto w-[320px] max-w-full">
            <div
              aria-hidden="true"
              className="absolute -inset-3 rounded-[3rem] opacity-60 blur-2xl animate-pulse pointer-events-none"
              style={{ background: `linear-gradient(150deg, ${menu.theme}66, transparent 55%, #4fb3c944)` }}
            />
            <span aria-hidden="true" className="absolute -right-[3px] top-28 w-[3px] h-16 rounded bg-zinc-600" />
            <span aria-hidden="true" className="absolute -left-[3px] top-24 w-[3px] h-10 rounded bg-zinc-600" />
            <span aria-hidden="true" className="absolute -left-[3px] top-36 w-[3px] h-10 rounded bg-zinc-600" />
            <div className="relative rounded-[2.4rem] border border-white/20 bg-black p-2.5 shadow-[0_40px_70px_-28px_rgba(0,0,0,.95)] ring-1 ring-white/10">
              <div className="relative rounded-[1.95rem] overflow-hidden bg-[#faf7f2]">
                <span aria-hidden="true" className="absolute left-1/2 top-2 z-10 h-[22px] w-24 -translate-x-1/2 rounded-full bg-black shadow-inner" />
                <iframe
                  title="Prévia do cardápio"
                  srcDoc={previewHtml}
                  sandbox=""
                  className="w-full h-[600px] block border-0"
                />
              </div>
            </div>
          </div>
          <p className="hint text-center mt-3"><span className="badge badge-green mr-1.5"><span className="w-1.5 h-1.5 rounded-full bg-cyan-400 inline-block" aria-hidden="true" /> Ao vivo</span>É exatamente assim que o cliente vê ao apontar a câmera.</p>
        </aside>
      </div>

      <section className="space-y-3" aria-label="Meus cardápios">
        <div className="flex flex-wrap items-center gap-2 px-1">
          <span className="icon-chip" aria-hidden="true">🔳</span>
          <h2 className="section-title">Meus cardápios</h2>
          <span className="text-sm text-zinc-300"><b className="mono text-cyan-400">{history.length}</b></span>
        </div>
        {tableMissing && (
          <p className="hint px-1 leading-relaxed">
            A tabela <span className="mono text-zinc-300">menus</span> ainda não existe no Supabase — publicar funciona e o link/QR valem,
            mas o histórico só aparece depois que o dono rodar a migration do AURORA Digital.
          </p>
        )}
        {historyLoading && <div className="space-y-3" role="status" aria-label="Carregando cardápios">{[0, 1].map((i) => <div key={i} className="skeleton h-20 w-full" />)}</div>}
        {!historyLoading && historyError && <ErrorBox message={historyError} onRetry={loadHistory} />}
        {!historyLoading && !historyError && history.length === 0 && (
          <EmptyState
            title="Nenhum cardápio publicado ainda"
            description="Escolha um modelo ali em cima ou monte do zero, publique e o cardápio fica guardado aqui para editar, copiar o link e imprimir o QR de novo."
          />
        )}
        {history.map((row) => {
          const items = row.data?.categories?.reduce((acc, c) => acc + (c.items?.length ?? 0), 0) ?? 0;
          const cats = row.data?.categories?.length ?? 0;
          const thumb = row.data?.coverUrl || row.data?.logoUrl || "";
          return (
            <article key={row.id} className="card p-4 sm:p-5 hover-lift">
              <div className="flex items-start gap-3">
                {thumb && <img src={thumb} alt="" className="w-14 h-14 rounded-2xl object-cover border border-white/10 shrink-0" />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                    <h3 className="font-bold text-base leading-tight break-words">{row.name}</h3>
                    <span className="badge badge-green">No ar</span>
                    <span className="badge badge-gray">{cats} {cats === 1 ? "categoria" : "categorias"}</span>
                    <span className="badge badge-gray">{items} {items === 1 ? "item" : "itens"}</span>
                    {row.data?.pixNote && <span className="badge badge-green">💠 Aceita Pix</span>}
                  </div>
                  {(row.data?.promoText || row.data?.hours) && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {row.data?.promoText && <span className="badge badge-amber max-w-full truncate">🎉 {row.data.promoText}</span>}
                      {row.data?.hours && <span className="badge badge-gray max-w-full truncate">🕒 {row.data.hours}</span>}
                    </div>
                  )}
                </div>
              </div>
              <a href={row.url} target="_blank" rel="noopener noreferrer" className="text-sm text-cyan-200 break-all underline mt-1 inline-block">
                {row.url}
              </a>
              <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-white/5">
                <button type="button" className="btn-ghost text-sm" onClick={() => editMenu(row)}>Editar / QR</button>
                <button type="button" className="btn-ghost text-sm" onClick={() => copyLink(row.url)}>Copiar link</button>
                <a className="btn-ghost text-sm" href={row.url} target="_blank" rel="noopener noreferrer">Abrir cardápio ↗</a>
                <button
                  type="button" className="btn-ghost !px-3 !text-xs text-red-300 ml-auto"
                  disabled={deletingId === row.id} onClick={() => setConfirmDelete(row)}
                >
                  {deletingId === row.id ? "Apagando…" : "Apagar"}
                </button>
              </div>
            </article>
          );
        })}
      </section>

      <p className="hint text-center px-1">
        Dica de venda: monte o cardápio com os itens reais do restaurante antes de abordar — mostrar pronto vende muito mais que prometer.
      </p>
      <div className="h-16 md:hidden" aria-hidden="true" />
      <div className="fixed left-3 right-3 bottom-[5.75rem] z-20 md:hidden">
        <div className="aurora-solid flex items-center gap-3 rounded-3xl border border-cyan-300/30 px-4 py-2.5 shadow-[0_18px_40px_-12px_rgba(0,0,0,.9)]">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold truncate">{menu.name.trim() || "Cardápio sem nome"}</p>
            <p className="text-xs text-zinc-400 truncate">
              {totalItems} {totalItems === 1 ? "item" : "itens"}{editId ? " · republica no mesmo link/QR" : ""}
            </p>
          </div>
          <button type="button" className="btn btn-shine shrink-0 !px-5" onClick={publish} disabled={publishing}>
            {publishing ? "Publicando…" : editId ? "Republicar" : "Publicar + QR"}
          </button>
        </div>
      </div>
      {confirmDelete && (
        <ConfirmModal
          title="Apagar cardápio publicado?"
          message={`O cardápio “${confirmDelete.name}” sai do ar na hora: o link e o QR Code impresso param de funcionar. Essa ação não tem desfazer.`}
          confirmLabel="Apagar cardápio"
          busy={deletingId === confirmDelete.id}
          onClose={() => setConfirmDelete(null)}
          onConfirm={() => { const row = confirmDelete; setConfirmDelete(null); void removeMenu(row); }}
        />
      )}
      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}
