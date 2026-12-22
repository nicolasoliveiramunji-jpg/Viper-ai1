"use client";
// AURORA APP — aplicativo/site tecnológico DA EMPRESA (pedido do dono
// 2026-12-22): cardápio, pedido no WhatsApp e Pix da própria empresa.
// Não é Pix de plano da AURORA: a empresa cadastra a chave Pix dela e
// o dinheiro cai direto na conta dela. Publicação e banco passam pelo
// servidor (/api/app, service_role, RLS fechada) — nada de chave
// secreta no navegador e nada gravado direto do cliente no banco.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import PageHeader from "../../components/ui/PageHeader";
import EmptyState, { ErrorBox } from "../../components/ui/EmptyState";
import ConfirmModal from "../../components/ui/ConfirmModal";
import Toast from "../../components/Toast";
import { useToastState } from "../../components/ui/useToastState";
import { authedFetch } from "../../lib/authed-fetch";
import { copyText } from "../../lib/clipboard";
import {
  buildAuroraAppHtml,
  emptyAuroraApp,
  newAppId,
  normalizePixKey,
  parsePriceBRL,
  type AuroraAppData,
  type AuroraAppItem,
  type AuroraAppRow,
  type PixKeyType,
} from "../../lib/aurora-app";

const labelCls = "mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400";

const PIX_TYPES: { id: PixKeyType; label: string; placeholder: string }[] = [
  { id: "telefone", label: "Telefone", placeholder: "Ex.: 85 99999-9999" },
  { id: "cpf", label: "CPF", placeholder: "Ex.: 123.456.789-09" },
  { id: "cnpj", label: "CNPJ", placeholder: "Ex.: 12.345.678/0001-90" },
  { id: "email", label: "E-mail", placeholder: "Ex.: pedidos@empresa.com.br" },
  { id: "aleatoria", label: "Aleatória", placeholder: "Chave aleatória do banco (UUID)" },
];

function blankItem(category = "Mais pedidos"): AuroraAppItem {
  return { id: newAppId("item"), category, name: "", description: "", price: 0, options: [] };
}

function normalizeApp(raw: AuroraAppData): AuroraAppData {
  const a = (raw ?? {}) as Partial<AuroraAppData>;
  const items = (Array.isArray(a.items) ? a.items : []).map((i) => ({
    id: i.id || newAppId("item"),
    category: i.category ?? "Cardápio",
    name: i.name ?? "",
    description: i.description ?? "",
    price: typeof i.price === "number" ? i.price : 0,
    options: Array.isArray(i.options) ? i.options.filter((o) => typeof o === "string") : [],
  }));
  return {
    name: a.name ?? "",
    tagline: a.tagline ?? "",
    whatsapp: a.whatsapp ?? "",
    address: a.address ?? "",
    hours: a.hours ?? "",
    pixKeyType: a.pixKeyType ?? "telefone",
    pixKey: a.pixKey ?? "",
    pixReceiver: a.pixReceiver ?? "",
    pixCity: a.pixCity ?? "",
    items: items.length > 0 ? items : [blankItem()],
  };
}

export default function AuroraApp() {
  const [app, setApp] = useState<AuroraAppData>(() => emptyAuroraApp());
  const [editId, setEditId] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<{ url: string; warning?: string } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [history, setHistory] = useState<AuroraAppRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AuroraAppRow | null>(null);
  const [newOption, setNewOption] = useState<Record<string, string>>({});
  const t = useToastState();
  const topRef = useRef<HTMLDivElement>(null);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await authedFetch("/api/app");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data?.error === "string" && data.error ? data.error : "Não consegui carregar seus apps.");
      setHistory(Array.isArray(data?.apps) ? data.apps : []);
    } catch (e) {
      setHistoryError(e instanceof Error && e.message ? e.message : "Não consegui carregar seus apps.");
    } finally {
      setHistoryLoading(false);
    }
  }, []);
  useEffect(() => { loadHistory(); }, [loadHistory]);

  const pixValid = normalizePixKey(app.pixKeyType, app.pixKey) !== "";

  const previewHtml = useMemo(() => {
    const draft: AuroraAppData = {
      ...app,
      name: app.name.trim() || "Nome da empresa",
      tagline: app.tagline.trim() || "Cardápio, pedido no WhatsApp e Pix direto pra empresa",
      whatsapp: app.whatsapp.replace(/\D/g, "") || "5585999999999",
      pixKey: normalizePixKey(app.pixKeyType, app.pixKey) || "+5585999999999",
      pixReceiver: app.pixReceiver.trim() || app.name.trim() || "Nome da empresa",
      pixCity: app.pixCity.trim() || "Sua cidade",
      items: app.items.filter((i) => i.name.trim()),
    };
    if (draft.items.length === 0) {
      draft.items = [{ ...blankItem(), id: "preview", name: "Seu item aqui", description: "Descrição do item", price: 29.9, options: ["Sem cebola", "Extra queijo"] }];
    }
    return buildAuroraAppHtml(draft);
  }, [app]);

  function patchApp(patch: Partial<AuroraAppData>) {
    setApp((a) => ({ ...a, ...patch }));
  }
  function patchItem(itemId: string, patch: Partial<AuroraAppItem>) {
    setApp((a) => ({ ...a, items: a.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) }));
  }

  function newApp() {
    setApp(emptyAuroraApp());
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

  function editApp(row: AuroraAppRow) {
    setApp(normalizeApp(row.data));
    setEditId(row.id);
    setPublished({ url: row.url });
    makeQr(row.url);
    setError(null);
    topRef.current?.scrollIntoView({ behavior: "smooth" });
    t.show(`Editando "${row.name}" — republicar mantém o mesmo link e o mesmo QR.`, "info");
  }

  async function publish() {
    setPublishing(true);
    setError(null);
    try {
      const res = await authedFetch("/api/app", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ app, id: editId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        throw new Error(typeof data?.error === "string" && data.error ? data.error : "Não foi possível publicar o app agora.");
      }
      setPublished({ url: String(data.url), warning: typeof data.warning === "string" ? data.warning : undefined });
      if (data.app?.id) setEditId(String(data.app.id));
      await makeQr(String(data.url));
      t.show(editId ? "App atualizado — mesmo link, mesmo QR" : "App publicado — manda o link pra empresa.");
      await loadHistory();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Não foi possível publicar o app agora.");
    } finally {
      setPublishing(false);
    }
  }

  async function removeApp(row: AuroraAppRow) {
    setDeletingId(row.id);
    try {
      const res = await authedFetch(`/api/app?id=${encodeURIComponent(row.id)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data?.error === "string" && data.error ? data.error : "Não foi possível apagar.");
      setHistory((h) => h.filter((x) => x.id !== row.id));
      if (editId === row.id) newApp();
      t.show(`App apagado: ${row.name}`);
    } catch (e) {
      t.show(e instanceof Error && e.message ? e.message : "Não foi possível apagar.", "error");
    } finally {
      setDeletingId(null);
    }
  }

  const totalItems = app.items.filter((i) => i.name.trim()).length;
  const pixType = PIX_TYPES.find((p) => p.id === app.pixKeyType) ?? PIX_TYPES[0];

  return (
    <div className="space-y-5" ref={topRef}>
      <PageHeader
        eyebrow="AURORA APP"
        title="App da empresa"
        description="Um site mais tecnológico pra empresa: cardápio, pedido no WhatsApp e Pix da própria empresa. Ela cadastra a chave Pix dela e o dinheiro cai direto na conta dela."
        actions={<button type="button" className="btn-ghost" onClick={newApp}>+ Novo app</button>}
      />

      <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          <section className="card card-premium p-5 sm:p-6" aria-label="Empresa">
            <h2 className="section-title mb-4">1. Empresa</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <label><span className={labelCls}>Nome da empresa</span>
                <input value={app.name} onChange={(e) => patchApp({ name: e.target.value })} placeholder="Ex.: Pizzaria do Zé" maxLength={80} />
              </label>
              <label><span className={labelCls}>WhatsApp dos pedidos (com DDD)</span>
                <input value={app.whatsapp} onChange={(e) => patchApp({ whatsapp: e.target.value })} placeholder="Ex.: 85 99999-9999" inputMode="tel" maxLength={20} />
              </label>
              <label className="sm:col-span-2"><span className={labelCls}>Frase de apresentação</span>
                <input value={app.tagline} onChange={(e) => patchApp({ tagline: e.target.value })} placeholder="Ex.: Pizza artesanal saindo do forno, peça pelo app" maxLength={140} />
              </label>
              <label><span className={labelCls}>Endereço (opcional)</span>
                <input value={app.address} onChange={(e) => patchApp({ address: e.target.value })} placeholder="Ex.: Rua Central, 123" maxLength={160} />
              </label>
              <label><span className={labelCls}>Horário (opcional)</span>
                <input value={app.hours} onChange={(e) => patchApp({ hours: e.target.value })} placeholder="Ex.: Seg a sáb, 18h às 23h" maxLength={120} />
              </label>
            </div>
          </section>

          <section className="card card-premium p-5 sm:p-6" aria-label="Pix da empresa">
            <h2 className="section-title mb-2">2. Pix da empresa</h2>
            <p className="hint mb-4">
              A empresa cadastra a chave Pix dela. No app, cada item gera o Pix copia-e-cola já com o valor,
              o cliente paga no banco e manda o comprovante no WhatsApp. Sem intermediário: cai direto na empresa.
            </p>
            <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Tipo de chave Pix">
              {PIX_TYPES.map((p) => (
                <button
                  key={p.id} type="button"
                  className="chip !min-h-[40px] font-bold"
                  aria-pressed={app.pixKeyType === p.id}
                  onClick={() => patchApp({ pixKeyType: p.id })}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="sm:col-span-2"><span className={labelCls}>Chave Pix da empresa</span>
                <input
                  value={app.pixKey}
                  onChange={(e) => patchApp({ pixKey: e.target.value })}
                  placeholder={pixType.placeholder}
                  maxLength={90}
                  autoComplete="off"
                />
                {app.pixKey.trim() && (
                  <span className={`mt-1 block text-xs font-bold ${pixValid ? "text-emerald-300" : "text-red-300"}`}>
                    {pixValid ? "Chave válida — o código Pix vai sair certinho." : "Essa chave não bate com o tipo escolhido. Confere com a empresa."}
                  </span>
                )}
              </label>
              <label><span className={labelCls}>Nome do recebedor (como no banco)</span>
                <input value={app.pixReceiver} onChange={(e) => patchApp({ pixReceiver: e.target.value })} placeholder="Ex.: Pizzaria do Zé LTDA" maxLength={60} />
              </label>
              <label><span className={labelCls}>Cidade do recebedor</span>
                <input value={app.pixCity} onChange={(e) => patchApp({ pixCity: e.target.value })} placeholder="Ex.: Fortaleza" maxLength={60} />
              </label>
            </div>
          </section>

          <section className="card card-premium p-5 sm:p-6" aria-label="Cardápio">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="section-title">3. Cardápio</h2>
              <span className="text-xs text-zinc-500">{totalItems} {totalItems === 1 ? "item" : "itens"}</span>
            </div>
            <div className="space-y-3">
              {app.items.map((item) => (
                <div key={item.id} className="rounded-xl border border-white/5 bg-white/[.02] p-3 space-y-2.5">
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={item.category}
                      onChange={(e) => patchItem(item.id, { category: e.target.value })}
                      placeholder="Categoria"
                      maxLength={60}
                      className="!w-36 font-bold"
                      aria-label="Categoria do item"
                    />
                    <input
                      value={item.name}
                      onChange={(e) => patchItem(item.id, { name: e.target.value })}
                      placeholder="Nome do item"
                      maxLength={90}
                      className="flex-1 min-w-[160px]"
                      aria-label="Nome do item"
                    />
                    <input
                      value={item.price > 0 ? String(item.price).replace(".", ",") : ""}
                      onChange={(e) => {
                        const n = parsePriceBRL(e.target.value);
                        patchItem(item.id, { price: Number.isFinite(n) && n > 0 ? n : 0 });
                      }}
                      placeholder="Preço"
                      inputMode="decimal"
                      className="!w-24"
                      aria-label="Preço do item"
                    />
                    <button type="button" className="btn-ghost !px-3 !text-xs text-red-300"
                      disabled={app.items.length === 1}
                      onClick={() => patchApp({ items: app.items.filter((i) => i.id !== item.id) })}>Apagar</button>
                  </div>
                  <input
                    value={item.description}
                    onChange={(e) => patchItem(item.id, { description: e.target.value })}
                    placeholder="Descrição (ingredientes, tamanho…)"
                    maxLength={240}
                    aria-label="Descrição do item"
                  />
                  {(item.options ?? []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5" aria-label="Pedidos personalizados do item">
                      {item.options.map((o) => (
                        <button
                          key={o} type="button" className="chip !min-h-[36px] !text-xs font-bold"
                          title="Toque para remover"
                          onClick={() => patchItem(item.id, { options: item.options.filter((x) => x !== o) })}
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
                        patchItem(item.id, { options: Array.from(new Set([...(item.options ?? []), o])).slice(0, 6) });
                        setNewOption((s) => ({ ...s, [item.id]: "" }));
                      }}
                    >
                      Adicionar
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button" className="btn-ghost mt-4"
              disabled={app.items.length >= 120}
              onClick={() => patchApp({ items: [...app.items, blankItem(app.items[app.items.length - 1]?.category || "Mais pedidos")] })}
            >
              + Item
            </button>
          </section>

          <section className="card card-premium p-5 sm:p-6" aria-label="Publicar">
            <h2 className="section-title mb-2">4. Publicar o app</h2>
            <p className="hint mb-4">
              Publica o app da empresa com link próprio e QR Code. Republicar mantém o mesmo link.
              Os dados ficam guardados no banco com acesso só do servidor — cada conta só vê os próprios apps.
            </p>
            <button type="button" className="btn btn-shine anim-glow !px-6" onClick={publish} disabled={publishing}>
              {publishing ? "Publicando…" : editId ? "Republicar app" : "Publicar app da empresa"}
            </button>
            {error && <div className="mt-4"><ErrorBox message={error} /></div>}

            {published && (
              <div className="mt-5 rounded-2xl border border-cyan-400/30 bg-cyan-400/5 p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row gap-5 items-center">
                  {qrDataUrl && (
                    <img src={qrDataUrl} alt="QR Code do app da empresa" className="w-44 h-44 rounded-2xl bg-white p-2 shrink-0" />
                  )}
                  <div className="min-w-0 text-center sm:text-left">
                    <p className="font-bold">App no ar</p>
                    <a href={published.url} target="_blank" rel="noopener noreferrer" className="text-sm text-cyan-200 break-all underline">
                      {published.url}
                    </a>
                    {published.warning && <p className="hint mt-2 leading-relaxed">{published.warning}</p>}
                    <div className="flex flex-wrap justify-center sm:justify-start gap-2 mt-4">
                      <button
                        type="button" className="btn-ghost text-sm"
                        onClick={async () => t.show((await copyText(published.url)) ? "Link copiado" : "Não consegui copiar — copie o link manualmente.")}
                      >
                        Copiar link
                      </button>
                      <a href={published.url} target="_blank" rel="noopener noreferrer" className="btn text-sm">Abrir app</a>
                    </div>
                    <p className="hint mt-3">Manda esse link pra empresa. O cliente pede, paga no Pix dela e manda o comprovante no WhatsApp.</p>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        <aside className="lg:sticky lg:top-5" aria-label="Prévia no celular">
          <div className="mx-auto w-[300px] max-w-full rounded-[2.2rem] border border-white/20 bg-black p-2.5 shadow-[0_40px_70px_-28px_rgba(0,0,0,.95)]">
            <div className="rounded-[1.8rem] overflow-hidden bg-[#050b18]">
              <iframe title="Prévia do app da empresa" srcDoc={previewHtml} sandbox="" className="w-full h-[560px] block border-0" />
            </div>
          </div>
          <p className="hint text-center mt-3">É assim que o cliente vê o app da empresa.</p>
        </aside>
      </div>

      <section className="space-y-3" aria-label="Meus apps">
        <h2 className="section-title px-1">Apps publicados <span className="text-sm text-zinc-400">({history.length})</span></h2>
        {historyLoading && <div className="skeleton h-20 w-full" role="status" aria-label="Carregando apps" />}
        {!historyLoading && historyError && <ErrorBox message={historyError} onRetry={loadHistory} />}
        {!historyLoading && !historyError && history.length === 0 && (
          <EmptyState
            title="Nenhum app ainda"
            description="Monte o primeiro aqui em cima, publique e ele fica guardado nesta lista."
          />
        )}
        {history.map((row) => (
          <article key={row.id} className="card p-4 hover-lift">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
              <h3 className="font-bold leading-tight break-words">{row.name}</h3>
              <span className="badge badge-green">No ar</span>
              <span className="badge badge-gray">{row.data?.items?.length ?? 0} {(row.data?.items?.length ?? 0) === 1 ? "item" : "itens"}</span>
            </div>
            <a href={row.url} target="_blank" rel="noopener noreferrer" className="text-sm text-cyan-200 break-all underline mt-1 inline-block">
              {row.url}
            </a>
            <div className="flex flex-wrap gap-2 mt-3">
              <button type="button" className="btn-ghost text-sm" onClick={() => editApp(row)}>Editar / QR</button>
              <button
                type="button" className="btn-ghost text-sm"
                onClick={async () => t.show((await copyText(row.url)) ? "Link copiado" : "Não consegui copiar — copie o link manualmente.")}
              >
                Copiar link
              </button>
              <button
                type="button" className="btn-ghost !px-3 !text-xs text-red-300 ml-auto"
                disabled={deletingId === row.id} onClick={() => setConfirmDelete(row)}
              >
                {deletingId === row.id ? "Apagando…" : "Apagar"}
              </button>
            </div>
          </article>
        ))}
      </section>

      <div className="h-16 md:hidden" aria-hidden="true" />
      {confirmDelete && (
        <ConfirmModal
          title="Apagar app publicado?"
          message={`O app “${confirmDelete.name}” sai do ar na hora: o link e o QR Code param de funcionar. Essa ação não tem desfazer.`}
          confirmLabel="Apagar app"
          busy={deletingId === confirmDelete.id}
          onClose={() => setConfirmDelete(null)}
          onConfirm={() => { const row = confirmDelete; setConfirmDelete(null); void removeApp(row); }}
        />
      )}
      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}
