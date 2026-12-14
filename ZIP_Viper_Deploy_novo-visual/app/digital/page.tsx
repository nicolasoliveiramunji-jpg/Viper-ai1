// AURORA Digital — cardápio digital com QR Code para vender a
// restaurantes, lanchonetes e pizzarias (pedido do dono 2026-12-13):
// "quer fazer cardápios digitais para vender?" Monta categorias e
// itens com foto/preço, prévia no celular, publica em link público,
// gera o QR Code para imprimir e colar na mesa/balcão, e o pedido
// cai no WhatsApp do restaurante. Modelos por nicho são EXEMPLOS
// editáveis — preços para ajustar, nunca cardápio real de ninguém.
"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import PageHeader from "../../components/ui/PageHeader";
import EmptyState, { ErrorBox } from "../../components/ui/EmptyState";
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
      draft.categories = [{ id: "x", name: "Mais pedidos", items: [{ id: "y", name: "Seu item aqui", description: "Descrição do prato", price: 29.9, photoUrl: "", highlight: true }] }];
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
    setMenu((m) => ({ ...fromTemplate, name: m.name, whatsapp: m.whatsapp, logoUrl: m.logoUrl }));
    setEditId(null);
    setPublished(null);
    setQrDataUrl(null);
    t.show("Modelo carregado — itens e preços são EXEMPLOS, ajuste tudo antes de vender.", "info");
  }

  function newMenu() {
    setMenu(emptyMenu());
    setEditId(null);
    setPublished(null);
    setQrDataUrl(null);
    setError(null);
    topRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  function editMenu(row: MenuRow) {
    setMenu(row.data);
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

  async function printSheet() {
    if (!published) return;
    let qr = qrDataUrl;
    if (!qr) {
      try { qr = await QRCode.toDataURL(published.url, { width: 1000, margin: 2 }); } catch { qr = null; }
    }
    if (!qr) { t.show("Não consegui gerar o QR para imprimir.", "error"); return; }
    const name = (menu.name || "Cardápio").replace(/</g, "&lt;");
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>QR Code — ${name}</title>
<style>@page{size:A4;margin:18mm}body{font-family:system-ui,sans-serif;text-align:center;color:#111;padding:24px}
h1{font-size:42px;margin:0 0 6px}.sub{font-size:20px;color:#444;margin-bottom:28px}
img{width:340px;height:340px}.cta{font-size:26px;font-weight:800;margin-top:28px}
.url{font-size:14px;color:#666;margin-top:10px;word-break:break-all}
.box{border:3px solid ${menu.theme};border-radius:28px;padding:36px 24px;max-width:560px;margin:0 auto}</style></head>
<body><div class="box"><h1>${name}</h1><div class="sub">Cardápio digital</div>
<img src="${qr}" alt="QR Code do cardápio">
<div class="cta">Aponte a câmera e veja o cardápio</div>
<div class="url">${published.url}</div></div>
<script>window.onload=function(){window.print()}<\/script></body></html>`;
    const blob = new Blob([html], { type: "text/html" });
    const blobUrl = URL.createObjectURL(blob);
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
        <div className="flex flex-wrap gap-2 mt-4">
          {MENU_TEMPLATES.map((tpl) => (
            <button key={tpl.id} type="button" className="chip" onClick={() => applyTemplate(tpl.id)}>
              Modelo: {tpl.label}
            </button>
          ))}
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
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {menu.logoUrl
                ? <img src={menu.logoUrl} alt="Logo" className="w-14 h-14 rounded-2xl object-cover border border-white/10" />
                : <span className="w-14 h-14 grid place-items-center rounded-2xl border-2 border-dashed border-cyan-300/50 bg-cyan-400/[.06] text-xl" aria-hidden="true">📸</span>}
              <label className="btn-ghost cursor-pointer text-sm">
                {uploadingKey === "logo" ? "Enviando…" : menu.logoUrl ? "Trocar logo/foto" : "📸 Coloque uma foto aqui — logo/capa (opcional)"}
                <input
                  type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadPhoto(f, (url) => patchMenu({ logoUrl: url }), "logo"); e.target.value = ""; }}
                />
              </label>
              {menu.logoUrl && (
                <button type="button" className="btn-ghost !py-1.5 !px-3 !text-xs" onClick={() => patchMenu({ logoUrl: "" })}>Remover logo</button>
              )}
            </div>
          </section>

          <section className="card card-premium p-5 sm:p-6" aria-label="Categorias e itens">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="min-w-0"><span className="eyebrow">Etapa 2 de 3</span>
              <h2 className="section-title mt-1.5">Categorias e itens</h2></div>
              <span className="text-xs text-zinc-500">{totalItems} {totalItems === 1 ? "item" : "itens"} · {menu.categories.length} {menu.categories.length === 1 ? "categoria" : "categorias"}</span>
            </div>
            <div className="space-y-5">
              {menu.categories.map((cat, catIndex) => (
                <div key={cat.id} className="rounded-2xl border border-white/10 p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={cat.name}
                      onChange={(e) => patchCategory(cat.id, { name: e.target.value })}
                      placeholder="Nome da categoria"
                      maxLength={60}
                      className="flex-1 min-w-[160px] font-bold"
                      aria-label="Nome da categoria"
                    />
                    <button type="button" className="btn-ghost !py-1.5 !px-2.5 !text-xs" disabled={catIndex === 0}
                      onClick={() => patchMenu({ categories: move(menu.categories, catIndex, -1) })} aria-label="Subir categoria">↑</button>
                    <button type="button" className="btn-ghost !py-1.5 !px-2.5 !text-xs" disabled={catIndex === menu.categories.length - 1}
                      onClick={() => patchMenu({ categories: move(menu.categories, catIndex, 1) })} aria-label="Descer categoria">↓</button>
                    <button type="button" className="btn-ghost !py-1.5 !px-3 !text-xs text-red-300" disabled={menu.categories.length === 1}
                      onClick={() => patchMenu({ categories: menu.categories.filter((c) => c.id !== cat.id) })}>Apagar categoria</button>
                  </div>

                  {cat.items.map((item, itemIndex) => (
                    <div key={item.id} className="rounded-xl border border-white/5 bg-white/[.02] p-3 space-y-2">
                      <div className="flex flex-wrap gap-2">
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
                          className="!w-32"
                          aria-label="Preço do item"
                        />
                      </div>
                      <input
                        value={item.description}
                        onChange={(e) => patchItem(cat.id, item.id, { description: e.target.value })}
                        placeholder="Descrição (ingredientes, tamanho…)"
                        maxLength={240}
                        aria-label="Descrição do item"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        {item.photoUrl
                          ? <img src={item.photoUrl} alt="" className="w-10 h-10 rounded-lg object-cover border border-white/10" />
                          : <span className="w-10 h-10 grid place-items-center rounded-lg border-2 border-dashed border-cyan-300/50 bg-cyan-400/[.06]" aria-hidden="true">📸</span>}
                        <label className="btn-ghost cursor-pointer !py-1.5 !px-3 !text-xs">
                          {uploadingKey === item.id ? "Enviando…" : item.photoUrl ? "Trocar foto" : "📸 Coloque uma foto aqui"}
                          <input
                            type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                            onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadPhoto(f, (url) => patchItem(cat.id, item.id, { photoUrl: url }), item.id); e.target.value = ""; }}
                          />
                        </label>
                        {item.photoUrl && (
                          <button type="button" className="btn-ghost !py-1.5 !px-2.5 !text-xs" onClick={() => patchItem(cat.id, item.id, { photoUrl: "" })}>Remover foto</button>
                        )}
                        <button
                          type="button" className="chip" aria-pressed={item.highlight}
                          onClick={() => patchItem(cat.id, item.id, { highlight: !item.highlight })}
                        >
                          ★ Destaque
                        </button>
                        <span className="ml-auto flex gap-1.5">
                          <button type="button" className="btn-ghost !py-1.5 !px-2.5 !text-xs" disabled={itemIndex === 0}
                            onClick={() => patchCategory(cat.id, { items: move(cat.items, itemIndex, -1) })} aria-label="Subir item">↑</button>
                          <button type="button" className="btn-ghost !py-1.5 !px-2.5 !text-xs" disabled={itemIndex === cat.items.length - 1}
                            onClick={() => patchCategory(cat.id, { items: move(cat.items, itemIndex, 1) })} aria-label="Descer item">↓</button>
                          <button type="button" className="btn-ghost !py-1.5 !px-3 !text-xs text-red-300"
                            onClick={() => patchCategory(cat.id, { items: cat.items.filter((i) => i.id !== item.id) })}>Apagar</button>
                        </span>
                      </div>
                      {item.price > 0 && <p className="text-xs text-zinc-500">No cardápio: <b className="text-zinc-300">{formatBRL(item.price)}</b></p>}
                    </div>
                  ))}

                  <button
                    type="button" className="btn-ghost text-sm"
                    onClick={() => patchCategory(cat.id, { items: [...cat.items, { id: newMenuId("item"), name: "", description: "", price: 0, photoUrl: "", highlight: false }] })}
                  >
                    + Adicionar item em {cat.name || "categoria"}
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button" className="btn-ghost mt-4"
              disabled={menu.categories.length >= 12}
              onClick={() => patchMenu({ categories: [...menu.categories, { id: newMenuId("cat"), name: "Nova categoria", items: [{ id: newMenuId("item"), name: "", description: "", price: 0, photoUrl: "", highlight: false }] }] })}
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
                      <button type="button" className="btn text-sm" onClick={printSheet}>Imprimir folha A4</button>
                    </div>
                    <p className="hint mt-3">A folha A4 sai com o nome do restaurante, o QR grande e “Aponte a câmera e veja o cardápio”.</p>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        <aside className="lg:sticky lg:top-5" aria-label="Prévia no celular">
          <div className="mx-auto w-[320px] max-w-full rounded-[2.2rem] border border-white/15 bg-black p-2 shadow-[0_30px_60px_-30px_rgba(0,0,0,.9)]">
            <div className="rounded-[1.8rem] overflow-hidden bg-[#faf7f2]">
              <iframe
                title="Prévia do cardápio"
                srcDoc={previewHtml}
                sandbox=""
                className="w-full h-[600px] block border-0"
              />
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
          return (
            <article key={row.id} className="card p-4 sm:p-5 hover-lift">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h3 className="font-bold text-base leading-tight break-words">{row.name}</h3>
                <span className="badge badge-green">No ar</span>
                <span className="badge badge-gray">{items} {items === 1 ? "item" : "itens"}</span>
              </div>
              <a href={row.url} target="_blank" rel="noopener noreferrer" className="text-sm text-cyan-200 break-all underline mt-1 inline-block">
                {row.url}
              </a>
              <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-white/5">
                <button type="button" className="btn-ghost text-sm" onClick={() => editMenu(row)}>Editar / QR</button>
                <button type="button" className="btn-ghost text-sm" onClick={() => copyLink(row.url)}>Copiar link</button>
                <a className="btn-ghost text-sm" href={row.url} target="_blank" rel="noopener noreferrer">Abrir cardápio ↗</a>
                <button
                  type="button" className="btn-ghost !py-1.5 !px-3 !text-xs text-red-300 ml-auto"
                  disabled={deletingId === row.id} onClick={() => removeMenu(row)}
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
      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}
