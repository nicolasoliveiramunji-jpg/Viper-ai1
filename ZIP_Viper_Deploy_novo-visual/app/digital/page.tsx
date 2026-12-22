// AURORA Digital — cardápio digital simples (pedido do dono
// 2026-12-22): era muita informação. Agora é só: nome + WhatsApp,
// itens, pedidos personalizados que a IA gera por item, publicar e
// QR Code. Campos antigos (capa, promo, horários...) continuam
// guardados no cardápio salvo, só não aparecem mais no editor.
"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  menuFromTemplate,
  newMenuId,
  parsePriceBRL,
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

function blankItem(): MenuItem {
  return { id: newMenuId("item"), name: "", description: "", price: 0, compareAtPrice: 0, badges: [], photoUrl: "", highlight: false, options: [] };
}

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
      options: Array.isArray(i.options) ? i.options.filter((o) => typeof o === "string") : [],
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

export default function Digital() {
  const [menu, setMenu] = useState<MenuData>(() => emptyMenu());
  const [editId, setEditId] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<{ url: string; warning?: string } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [history, setHistory] = useState<MenuRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<MenuRow | null>(null);
  const [newOption, setNewOption] = useState<Record<string, string>>({});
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
    } catch (e) {
      setHistoryError(e instanceof Error && e.message ? e.message : "Não consegui carregar seus cardápios.");
    } finally {
      setHistoryLoading(false);
    }
  }, []);
  useEffect(() => { loadHistory(); }, [loadHistory]);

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
      draft.categories = [{ id: "x", name: "Mais pedidos", items: [{ ...blankItem(), id: "y", name: "Seu item aqui", description: "Descrição do prato", price: 29.9, options: ["Sem cebola", "Extra queijo"] }] }];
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
      t.show("Foto adicionada");
    } catch (e) {
      t.show(e instanceof Error && e.message ? e.message : "Não foi possível subir a foto.", "error");
    } finally {
      setUploadingKey(null);
    }
  }

  function applyTemplate(id: string) {
    const fromTemplate = menuFromTemplate(id);
    if (!fromTemplate) return;
    setMenu((m) => ({ ...normalizeMenu(fromTemplate), name: m.name, whatsapp: m.whatsapp }));
    setEditId(null);
    setPublished(null);
    setQrDataUrl(null);
    t.show("Modelo carregado — itens e preços são exemplos, ajuste antes de vender.", "info");
  }

  function newMenu() {
    setMenu(emptyMenu());
    setEditId(null);
    setPublished(null);
    setQrDataUrl(null);
    setError(null);
    topRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  async function makeQr(url: string) {
    try {
      setQrDataUrl(await QRCode.toDataURL(url, { width: 720, margin: 2, errorCorrectionLevel: "M" }));
    } catch {
      setQrDataUrl(null);
    }
  }

  function editMenu(row: MenuRow) {
    setMenu(normalizeMenu(row.data));
    setEditId(row.id);
    setPublished({ url: row.url });
    makeQr(row.url);
    setError(null);
    topRef.current?.scrollIntoView({ behavior: "smooth" });
    t.show(`Editando "${row.name}" — republicar mantém o mesmo link e o mesmo QR.`, "info");
  }

  /** IA gera as opções de pedido personalizado de cada item. */
  async function generateOptions() {
    const items = menu.categories.flatMap((c) => c.items)
      .filter((i) => i.name.trim())
      .map((i) => ({ id: i.id, name: i.name.trim(), description: i.description.trim() }));
    if (items.length === 0) {
      t.show("Coloque pelo menos um item com nome primeiro.", "error");
      return;
    }
    setGenerating(true);
    try {
      const token = await authToken();
      if (!token) throw new Error("Faça login para usar a IA.");
      const res = await fetch("/api/digital/pedidos", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ items }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(data?.items)) {
        throw new Error(typeof data?.error === "string" && data.error ? data.error : "Não consegui gerar agora.");
      }
      const byId = new Map<string, string[]>(
        data.items.map((r: any) => [String(r.id), Array.isArray(r.options) ? r.options.filter((o: any) => typeof o === "string") : []])
      );
      setMenu((m) => ({
        ...m,
        categories: m.categories.map((c) => ({
          ...c,
          items: c.items.map((i) => (byId.has(i.id) ? { ...i, options: byId.get(i.id)!.slice(0, 6) } : i)),
        })),
      }));
      t.show(data.source === "ia"
        ? "Pedidos personalizados gerados pela IA — confira e ajuste se quiser."
        : "Opções geradas pelo modelo de reserva — confira e ajuste se quiser.", "info");
    } catch (e) {
      t.show(e instanceof Error && e.message ? e.message : "Não consegui gerar agora.", "error");
    } finally {
      setGenerating(false);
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
      t.show(editId ? "Cardápio atualizado — mesmo link, mesmo QR" : "Cardápio publicado — agora baixe o QR Code.");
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
      t.show("Link copiado");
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

  async function printQr() {
    if (!published) return;
    let qr = qrDataUrl;
    if (!qr) {
      try { qr = await QRCode.toDataURL(published.url, { width: 1000, margin: 2 }); } catch { qr = null; }
    }
    if (!qr) { t.show("Não consegui gerar o QR para imprimir.", "error"); return; }
    const name = escHtml(menu.name || "Cardápio");
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>QR Code — ${name}</title>
<style>@page{size:A4;margin:14mm}body{font-family:system-ui,sans-serif;text-align:center;color:#111;margin:0;padding:24px}
h1{font-size:40px;margin:0 0 6px}.kind{font-size:17px;color:#555;margin-bottom:22px}
img{width:340px;height:340px}.cta{font-size:25px;font-weight:800;margin-top:18px}
.wa{display:inline-block;background:#22c55e;color:#fff;font-weight:800;font-size:18px;padding:10px 22px;border-radius:999px;margin-top:14px}
.url{font-size:13px;color:#777;margin-top:16px;word-break:break-all}</style></head>
<body><h1>${name}</h1><div class="kind">Cardápio digital</div>
<img src="${qr}" alt="QR Code do cardápio">
<div class="cta">Aponte a câmera e veja o cardápio</div>
<div class="wa">Peça pelo WhatsApp</div>
<div class="url">${escHtml(published.url)}</div>
<script>window.onload=function(){window.print()}<\/script></body></html>`;
    const blobUrl = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const win = window.open(blobUrl, "_blank");
    if (!win) t.show("O navegador bloqueou a janela de impressão — baixe o QR em PNG e imprima.", "error");
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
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
        eyebrow="AURORA Digital"
        title="Cardápio digital"
        description="Nome, itens e QR Code. O cliente aponta a câmera, personaliza o pedido e manda no WhatsApp."
        actions={<button type="button" className="btn-ghost" onClick={newMenu}>+ Novo cardápio</button>}
      />

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Começar de um modelo:</span>
        {MENU_TEMPLATES.map((tpl) => (
          <button key={tpl.id} type="button" className="chip !min-h-[40px] font-bold" onClick={() => applyTemplate(tpl.id)}>
            {tpl.label}
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          <section className="card card-premium p-5 sm:p-6" aria-label="Restaurante">
            <h2 className="section-title mb-4">1. Restaurante</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <label><span className={labelCls}>Nome</span>
                <input value={menu.name} onChange={(e) => patchMenu({ name: e.target.value })} placeholder="Ex.: Pizzaria do Zé" maxLength={80} />
              </label>
              <label><span className={labelCls}>WhatsApp dos pedidos (com DDD)</span>
                <input value={menu.whatsapp} onChange={(e) => patchMenu({ whatsapp: e.target.value })} placeholder="Ex.: 85 99999-9999" inputMode="tel" maxLength={20} />
              </label>
            </div>
          </section>

          <section className="card card-premium p-5 sm:p-6" aria-label="Itens">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="section-title">2. Itens</h2>
              <span className="text-xs text-zinc-500">{totalItems} {totalItems === 1 ? "item" : "itens"}</span>
            </div>
            <div className="space-y-5">
              {menu.categories.map((cat) => (
                <div key={cat.id} className="rounded-2xl border border-white/10 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <input
                      value={cat.name}
                      onChange={(e) => patchCategory(cat.id, { name: e.target.value })}
                      placeholder="Categoria (ex.: Pizzas)"
                      maxLength={60}
                      className="flex-1 min-w-[140px] font-bold"
                      aria-label="Nome da categoria"
                    />
                    <button type="button" className="btn-ghost !px-3 !text-xs text-red-300" disabled={menu.categories.length === 1}
                      onClick={() => patchMenu({ categories: menu.categories.filter((c) => c.id !== cat.id) })}>Apagar</button>
                  </div>
                  {cat.items.map((item) => (
                    <div key={item.id} className="rounded-xl border border-white/5 bg-white/[.02] p-3 space-y-2.5">
                      <div className="flex flex-wrap gap-2">
                        <input
                          value={item.name}
                          onChange={(e) => patchItem(cat.id, item.id, { name: e.target.value })}
                          placeholder="Nome do item"
                          maxLength={90}
                          className="flex-1 min-w-[170px]"
                          aria-label="Nome do item"
                        />
                        <input
                          value={item.price > 0 ? String(item.price).replace(".", ",") : ""}
                          onChange={(e) => {
                            const n = parsePriceBRL(e.target.value);
                            patchItem(cat.id, item.id, { price: Number.isFinite(n) && n > 0 ? n : 0 });
                          }}
                          placeholder="Preço"
                          inputMode="decimal"
                          className="!w-24"
                          aria-label="Preço do item"
                        />
                        <button type="button" className="btn-ghost !px-3 !text-xs text-red-300"
                          onClick={() => patchCategory(cat.id, { items: cat.items.filter((i) => i.id !== item.id) })}>Apagar</button>
                      </div>
                      <input
                        value={item.description}
                        onChange={(e) => patchItem(cat.id, item.id, { description: e.target.value })}
                        placeholder="Descrição (ingredientes, tamanho…)"
                        maxLength={240}
                        aria-label="Descrição do item"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        {item.photoUrl && <img src={item.photoUrl} alt="" className="w-10 h-10 rounded-lg object-cover border border-white/10" />}
                        <label className="btn-ghost cursor-pointer !px-3 !text-xs">
                          {uploadingKey === item.id ? "Enviando…" : item.photoUrl ? "Trocar foto" : "Foto do item"}
                          <input
                            type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                            onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadPhoto(f, (url) => patchItem(cat.id, item.id, { photoUrl: url }), item.id); e.target.value = ""; }}
                          />
                        </label>
                        {item.photoUrl && (
                          <button type="button" className="btn-ghost !px-2.5 !text-xs" onClick={() => patchItem(cat.id, item.id, { photoUrl: "" })}>Remover foto</button>
                        )}
                      </div>
                      {(item.options ?? []).length > 0 && (
                        <div className="flex flex-wrap gap-1.5" aria-label="Pedidos personalizados do item">
                          {item.options.map((o) => (
                            <button
                              key={o} type="button" className="chip !min-h-[36px] !text-xs font-bold"
                              title="Toque para remover"
                              onClick={() => patchItem(cat.id, item.id, { options: item.options.filter((x) => x !== o) })}
                            >
                              {o} ×
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          value={newOption[item.id] ?? ""}
                          onChange={(e) => setNewOption((s) => ({ ...s, [item.id]: e.target.value }))}
                          placeholder="Opção personalizada (ex.: Sem cebola)"
                          maxLength={40}
                          className="!text-sm"
                          aria-label="Nova opção personalizada"
                        />
                        <button
                          type="button" className="btn-ghost !px-3 !text-xs shrink-0"
                          disabled={!(newOption[item.id] ?? "").trim() || (item.options ?? []).length >= 6}
                          onClick={() => {
                            const o = (newOption[item.id] ?? "").trim();
                            if (!o) return;
                            patchItem(cat.id, item.id, { options: Array.from(new Set([...(item.options ?? []), o])).slice(0, 6) });
                            setNewOption((s) => ({ ...s, [item.id]: "" }));
                          }}
                        >
                          Adicionar
                        </button>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button" className="btn-ghost text-sm"
                    onClick={() => patchCategory(cat.id, { items: [...cat.items, blankItem()] })}
                  >
                    + Item em {cat.name || "categoria"}
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button" className="btn-ghost mt-4"
              disabled={menu.categories.length >= 12}
              onClick={() => patchMenu({ categories: [...menu.categories, { id: newMenuId("cat"), name: "Nova categoria", items: [blankItem()] }] })}
            >
              + Categoria
            </button>
          </section>

          <section className="card card-premium p-5 sm:p-6" aria-label="Pedidos personalizados e QR Code">
            <h2 className="section-title mb-2">3. Pedidos personalizados + QR Code</h2>
            <p className="hint mb-4">
              A IA cria as opções de cada item (ex.: “Sem cebola”, “Extra queijo”). No cardápio, o cliente toca
              na opção e o pedido já chega montado no WhatsApp.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-ghost !px-5" onClick={generateOptions} disabled={generating}>
                {generating ? "IA gerando…" : "IA gerar pedidos personalizados"}
              </button>
              <button type="button" className="btn btn-shine anim-glow !px-6" onClick={publish} disabled={publishing}>
                {publishing ? "Publicando…" : editId ? "Republicar cardápio" : "Publicar e gerar QR"}
              </button>
            </div>
            {error && <div className="mt-4"><ErrorBox message={error} /></div>}

            {published && (
              <div className="mt-5 rounded-2xl border border-cyan-400/30 bg-cyan-400/5 p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row gap-5 items-center">
                  {qrDataUrl && (
                    <img src={qrDataUrl} alt="QR Code do cardápio" className="w-44 h-44 rounded-2xl bg-white p-2 shrink-0" />
                  )}
                  <div className="min-w-0 text-center sm:text-left">
                    <p className="font-bold">Cardápio no ar</p>
                    <a href={published.url} target="_blank" rel="noopener noreferrer" className="text-sm text-cyan-200 break-all underline">
                      {published.url}
                    </a>
                    {published.warning && <p className="hint mt-2 leading-relaxed">{published.warning}</p>}
                    <div className="flex flex-wrap justify-center sm:justify-start gap-2 mt-4">
                      <button type="button" className="btn-ghost text-sm" onClick={() => copyLink(published.url)}>Copiar link</button>
                      <button type="button" className="btn text-sm" onClick={downloadQr}>Baixar QR (PNG)</button>
                      <button type="button" className="btn-ghost text-sm" onClick={printQr}>Imprimir QR</button>
                    </div>
                    <p className="hint mt-3">Imprime e cola na mesa ou no balcão. Republicar mantém o mesmo QR.</p>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        <aside className="lg:sticky lg:top-5" aria-label="Prévia no celular">
          <div className="mx-auto w-[300px] max-w-full rounded-[2.2rem] border border-white/20 bg-black p-2.5 shadow-[0_40px_70px_-28px_rgba(0,0,0,.95)]">
            <div className="rounded-[1.8rem] overflow-hidden bg-[#faf7f2]">
              <iframe title="Prévia do cardápio" srcDoc={previewHtml} sandbox="" className="w-full h-[560px] block border-0" />
            </div>
          </div>
          <p className="hint text-center mt-3">É assim que o cliente vê ao apontar a câmera.</p>
        </aside>
      </div>

      <section className="space-y-3" aria-label="Meus cardápios">
        <h2 className="section-title px-1">Meus cardápios <span className="text-sm text-zinc-400">({history.length})</span></h2>
        {historyLoading && <div className="skeleton h-20 w-full" role="status" aria-label="Carregando cardápios" />}
        {!historyLoading && historyError && <ErrorBox message={historyError} onRetry={loadHistory} />}
        {!historyLoading && !historyError && history.length === 0 && (
          <EmptyState
            title="Nenhum cardápio ainda"
            description="Monte o primeiro aqui em cima, publique e ele fica guardado nesta lista."
          />
        )}
        {history.map((row) => {
          const items = row.data?.categories?.reduce((acc, c) => acc + (c.items?.length ?? 0), 0) ?? 0;
          return (
            <article key={row.id} className="card p-4 hover-lift">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                <h3 className="font-bold leading-tight break-words">{row.name}</h3>
                <span className="badge badge-green">No ar</span>
                <span className="badge badge-gray">{items} {items === 1 ? "item" : "itens"}</span>
              </div>
              <a href={row.url} target="_blank" rel="noopener noreferrer" className="text-sm text-cyan-200 break-all underline mt-1 inline-block">
                {row.url}
              </a>
              <div className="flex flex-wrap gap-2 mt-3">
                <button type="button" className="btn-ghost text-sm" onClick={() => editMenu(row)}>Editar / QR</button>
                <button type="button" className="btn-ghost text-sm" onClick={() => copyLink(row.url)}>Copiar link</button>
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

      <div className="h-16 md:hidden" aria-hidden="true" />
      <div className="fixed left-3 right-3 bottom-[5.75rem] z-20 md:hidden">
        <div className="aurora-solid flex items-center gap-3 rounded-3xl border border-cyan-300/30 px-4 py-2.5 shadow-[0_18px_40px_-12px_rgba(0,0,0,.9)]">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold truncate">{menu.name.trim() || "Cardápio sem nome"}</p>
            <p className="text-xs text-zinc-400 truncate">{totalItems} {totalItems === 1 ? "item" : "itens"}</p>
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
