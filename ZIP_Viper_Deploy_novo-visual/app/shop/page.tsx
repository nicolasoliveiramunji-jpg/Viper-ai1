// AURORA Shop — gerador de vídeo de divulgação para afiliados do
// TikTok Shop. O usuário cola o link de afiliado dele, sobe a foto,
// digita nome/preço, escolhe estilo/voz e o Aurora gera o vídeo
// vertical (9:16) com narração e legendas, pronto para baixar e
// postar manualmente no app do TikTok marcando o produto.
// HONESTIDADE: o Aurora não busca dados pelo link, não cadastra
// afiliado e não posta no TikTok. Afiliado exige 18+ verificado e
// conta aprovada no app do TikTok — aviso fixo no topo da tela.
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import PageHeader from "../../components/ui/PageHeader";
import EmptyState, { ErrorBox } from "../../components/ui/EmptyState";
import Toast from "../../components/Toast";
import { useToastState } from "../../components/ui/useToastState";
import { getSupabase } from "../../lib/supabase";
import {
  buildShopExternalScript,
  formatPriceBRL,
  normalizeShopCaption,
  SHOP_DAILY_CAP,
  SHOP_PEOPLE,
  SHOP_SCENARIOS,
  SHOP_STYLES,
  SHOP_VIDEO_TTL_DAYS,
  SHOP_VOICES,
  type ShopPersonId,
  type ShopScenarioId,
  type ShopStyleId,
  type ShopVideoRow,
  type ShopVoiceId,
} from "../../lib/shop";

async function authToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  // CORRIGIDO (2026-12-12): no teste ao vivo o histórico ficava
  // "Nenhum vídeo gerado ainda" mesmo com vídeo no banco. Um dos
  // caminhos silenciosos era este: getSession() pode voltar sem sessão
  // na abertura fria do PWA / durante a renovação do token (o resto do
  // app já trata isso com prazo e nova tentativa — lib/data.ts,
  // OnboardingGate), e a tela tratava "sem token" como lista vazia, sem
  // erro e sem tentar de novo. Agora espera a sessão assentar por até
  // ~3 s antes de desistir.
  for (let attempt = 0; attempt < 6; attempt++) {
    const { data } = await sb.auth.getSession().catch(() => ({ data: { session: null } }));
    const token = data.session?.access_token ?? null;
    if (token) return token;
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

/** Reduz a foto no navegador (máx. 1080px, JPEG) para o envio ser leve. */
function fileToResizedDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const max = 1080;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("canvas"));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("imagem inválida"));
    };
    img.src = url;
  });
}

function expiryLabel(iso: string): string {
  const days = Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000);
  if (days < 0) return "expirado";
  if (days === 0) return "expira hoje";
  if (days === 1) return "expira amanhã";
  return `expira em ${days} dias`;
}

export default function Shop() {
  const [affiliateLink, setAffiliateLink] = useState("");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [hook, setHook] = useState("");
  const [style, setStyle] = useState<ShopStyleId>("venom");
  const [voice, setVoice] = useState<ShopVoiceId>("feminina");
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState("");
  const [generating, setGenerating] = useState(false);
  const [aiScenes, setAiScenes] = useState(true);
  const [person, setPerson] = useState<ShopPersonId>("any");
  const [scenario, setScenario] = useState<ShopScenarioId>("any");
  const [scenesNote, setScenesNote] = useState<string | null>(null);
  const [genStep, setGenStep] = useState(0);
  const [scenesSource, setScenesSource] = useState<"upload" | "stock-video" | "ai" | "stock" | "photo" | null>(null);
  const [ownVideoFile, setOwnVideoFile] = useState<File | null>(null);
  const [externalScript, setExternalScript] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ShopVideoRow | null>(null);
  const [videos, setVideos] = useState<ShopVideoRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [notConfigured, setNotConfigured] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const videoFileRef = useRef<HTMLInputElement>(null);
  const t = useToastState();

  const priceFormatted = formatPriceBRL(price);
  const canGenerate = Boolean(affiliateLink.trim() && name.trim() && priceFormatted && photoDataUrl) && !generating;

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const token = await authToken();
      if (!token) {
        // Nunca fingir lista vazia sem sessão: erro honesto com retry.
        throw new Error("Sua sessão ainda não carregou. Toque em tentar de novo.");
      }
      // cache: "no-store" + carimbo na URL — este é o único GET de API
      // do app e a resposta não tinha cabeçalho anti-cache; uma resposta
      // vazia guardada pelo navegador fazia o histórico nunca atualizar,
      // nem recarregando a página.
      const res = await fetch(`/api/shop/videos?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? "Não foi possível carregar seus vídeos.");
      // Resposta 200 sem a lista = problema de verdade, nunca "vazio".
      if (!json || !Array.isArray(json.videos)) {
        throw new Error("Resposta inesperada do servidor ao carregar seus vídeos.");
      }
      setVideos(json.videos);
      setNotConfigured(Boolean(json.notConfigured));
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "Não foi possível carregar seus vídeos.");
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
    // Se a sessão só assentar depois da montagem (login/renovação),
    // recarrega o histórico em vez de ficar preso no estado vazio.
    const sb = getSupabase();
    if (!sb) return;
    const { data: sub } = sb.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") loadHistory();
    });
    return () => sub.subscription.unsubscribe();
  }, [loadHistory]);

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      t.show("Envie uma imagem do produto (JPG, PNG ou WebP).", "error");
      return;
    }
    try {
      const dataUrl = await fileToResizedDataUrl(file);
      setPhotoDataUrl(dataUrl);
      setPhotoName(file.name);
    } catch {
      t.show("Não consegui ler essa imagem. Tente outra foto.", "error");
    }
  }

  function onOwnVideo(file: File | undefined) {
    if (!file) return;
    if (!/^video\/(mp4|quicktime|webm)$/.test(file.type) && !/\.(mp4|mov|webm)$/i.test(file.name)) {
      t.show("Envie um vídeo MP4, MOV ou WebM da pessoa usando o produto.", "error");
      return;
    }
    if (file.size > 50_000_000) {
      t.show("O vídeo precisa ter até 50 MB. Grave um mais curto (15-25s).", "error");
      return;
    }
    setOwnVideoFile(file);
  }

  async function generate() {
    if (!canGenerate || !photoDataUrl) return;
    setGenerating(true);
    setGenStep(0);
    setScenesSource(null);
    setScenesNote(null);
    const stepTimer = setInterval(() => setGenStep((v) => Math.min(2, v + 1)), 18000);
    setError(null);
    setResult(null);
    try {
      const token = await authToken();
      if (!token) throw new Error("Faça login para gerar o vídeo.");
      // Vídeo próprio vai direto ao Storage por URL assinada.
      let ownVideoPath: string | undefined;
      if (ownVideoFile) {
        const ext = (ownVideoFile.name.split(".").pop() ?? "mp4").toLowerCase();
        const urlRes = await fetch("/api/shop/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ ext: ["mp4", "mov", "webm"].includes(ext) ? ext : "mp4" }),
        });
        const urlJson = await urlRes.json().catch(() => null);
        if (!urlRes.ok || !urlJson?.path || !urlJson?.token) {
          throw new Error(urlJson?.error ?? "Não foi possível preparar o envio do seu vídeo.");
        }
        const sb = getSupabase();
        if (!sb) throw new Error("Serviço indisponível no momento.");
        const { error: upError } = await sb.storage
          .from("shop-videos")
          .uploadToSignedUrl(urlJson.path, urlJson.token, ownVideoFile, { contentType: ownVideoFile.type || "video/mp4" });
        if (upError) throw new Error("O envio do seu vídeo falhou. Confira a conexão e tente de novo.");
        ownVideoPath = urlJson.path;
      }
      const res = await fetch("/api/shop/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          affiliateLink: affiliateLink.trim(),
          name: name.trim(),
          price: price.trim(),
          hook: hook.trim(),
          style,
          voice,
          aiScenes,
          person,
          scenario,
          ownVideoPath,
          photoDataUrl,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        if (json?.notConfigured) setNotConfigured(true);
        throw new Error(json?.error ?? "Não foi possível gerar o vídeo agora.");
      }
      setResult(json.video as ShopVideoRow);
      setScenesSource(
        ["upload", "stock-video", "ai", "stock"].includes(json.scenesSource) ? json.scenesSource : "photo"
      );
      setScenesNote(typeof json.scenesNote === "string" && json.scenesNote.trim() ? json.scenesNote : null);
      // O vídeo recém-gerado entra no histórico na hora (a resposta da
      // geração já traz o registro gravado); a recarga em seguida só
      // confirma a lista completa do servidor.
      setVideos((prev) => [json.video as ShopVideoRow, ...prev.filter((v) => v.id !== json.video.id)]);
      t.show("Vídeo gerado! Baixe e poste marcando o produto no TikTok.");
      loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível gerar o vídeo agora.");
    } finally {
      clearInterval(stepTimer);
      setGenerating(false);
    }
  }

  function makeExternalScript() {
    if (!name.trim() || !priceFormatted) {
      t.show("Preencha nome e preço do produto para gerar o roteiro.", "error");
      return;
    }
    setExternalScript(
      buildShopExternalScript({
        name: name.trim(),
        priceFormatted,
        hook: hook.trim(),
        styleId: style,
        affiliateLink: affiliateLink.trim(),
        personId: person,
        scenarioId: scenario,
      })
    );
  }

  async function copyText(text: string, okMsg: string) {
    try {
      await navigator.clipboard.writeText(text);
      t.show(okMsg);
    } catch {
      t.show("Não consegui copiar automaticamente. Selecione o texto e copie manualmente.", "error");
    }
  }

  function downloadScript() {
    if (!externalScript) return;
    const blob = new Blob([externalScript], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `roteiro-${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") || "produto"}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copyCaption(caption: string) {
    try {
      await navigator.clipboard.writeText(normalizeShopCaption(caption));
      t.show("Legenda copiada!");
    } catch {
      t.show("Não consegui copiar automaticamente. Selecione a legenda e copie manualmente.", "error");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="AURORA Shop · TikTok Shop"
        title="AURORA Shop"
        description="Cole seu link de afiliado, suba a foto do produto e gere o vídeo vertical de divulgação com narração e legendas, pronto para baixar e postar."
      />

      <div className="flex flex-wrap gap-1.5 fade-up" aria-hidden="true">
        {["🎬 Vídeo vertical 9:16", "🎙️ Narração + legendas", "👤 Pessoa usando o produto", "📝 Legenda pronta"].map(f => (
          <span key={f} className="chip">{f}</span>
        ))}
      </div>

      <div className="card p-4 border-l-4 !border-l-amber-400/70 fade-up" role="note">
        <p className="text-sm text-zinc-300 leading-relaxed">
          <strong className="text-amber-300">Antes de tudo:</strong> para ganhar comissão no TikTok Shop você precisa ter{" "}
          <strong>18 anos ou mais</strong>, identidade verificada e conta de afiliado aprovada no app do TikTok. O Aurora
          só gera o vídeo — o link de afiliado é seu, e a postagem é manual no app do TikTok, marcando o produto lá.
          Confira nome e preço antes de gerar: são eles que aparecem no vídeo.
        </p>
      </div>

      {notConfigured && (
        <ErrorBox message="O AURORA Shop ainda não foi configurado pelo dono (tabela/bucket de vídeos). Assim que ele liberar, a geração funciona aqui." />
      )}

      <section className="card card-premium p-5 sm:p-6 space-y-4 fade-up-1" aria-label="Gerar vídeo de divulgação">
        <div>
          <span className="eyebrow">Novo vídeo</span>
          <h2 className="section-title mt-1.5">Gerar vídeo do produto</h2>
          <p className="hint mt-1">Link de afiliado + foto + nome e preço — o resto a AURORA monta.</p>
        </div>

        <div>
          <label htmlFor="shop-link">Seu link de afiliado do TikTok Shop</label>
          <input
            id="shop-link"
            type="text"
            inputMode="url"
            placeholder="https://vt.tiktok.com/..."
            value={affiliateLink}
            onChange={(e) => setAffiliateLink(e.target.value)}
            className="min-h-[48px]"
          />
          <p className="caption mt-1">Guardado do jeitinho que você colar. O Aurora não altera seu link.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="shop-name">Nome do produto</label>
            <input
              id="shop-name"
              type="text"
              placeholder="Ex.: Fone Bluetooth X200"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[48px]"
            />
          </div>
          <div>
            <label htmlFor="shop-price">Preço (R$)</label>
            <input
              id="shop-price"
              type="text"
              inputMode="decimal"
              placeholder="49,90"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="min-h-[48px]"
            />
            <p className="caption mt-1">{priceFormatted ? `No vídeo: ${priceFormatted}` : "Digite o preço atual do produto."}</p>
          </div>
        </div>

        <div>
          <label htmlFor="shop-hook">Chamada inicial (opcional)</label>
          <input
            id="shop-hook"
            type="text"
            placeholder="Ex.: Gente, olha esse achado!"
            maxLength={120}
            value={hook}
            onChange={(e) => setHook(e.target.value)}
            className="min-h-[48px]"
          />
          <p className="caption mt-1">Se deixar vazio, o vídeo começa com “Olha esse achado!”.</p>
        </div>

        <div>
          <label>Foto do produto</label>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => onPhoto(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="btn-ghost w-full min-h-[52px] mt-1.5 flex items-center justify-center gap-3"
          >
            {photoDataUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoDataUrl} alt="Foto do produto" className="w-10 h-10 rounded-lg object-cover" />
                <span className="truncate">{photoName || "Foto escolhida"} — trocar</span>
              </>
            ) : (
              <span>Enviar foto do produto</span>
            )}
          </button>
        </div>

        <div className="card p-4 space-y-2 border-l-4 !border-l-cyan-400/70">
          <label>Tem vídeo da pessoa vestindo/usando o produto? Sobe aqui (opcional)</label>
          <input
            ref={videoFileRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
            className="hidden"
            onChange={(e) => onOwnVideo(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => videoFileRef.current?.click()}
            className="btn-ghost w-full min-h-[52px] mt-1.5 flex items-center justify-center gap-3"
          >
            <span className="truncate">
              {ownVideoFile ? `${ownVideoFile.name} — trocar vídeo` : "Enviar meu vídeo (MP4/MOV, até 50 MB)"}
            </span>
          </button>
          <p className="caption">
            É o caminho do produto REAL: a gente corta pra vertical, coloca gancho, narração, legendas, preço e
            chamada por cima do seu vídeo. Grave 15-25s da pessoa vestindo/usando, de preferência em pé (9:16).
            Sem vídeo seu, o Aurora usa clipe real gratuito de pessoa usando esse tipo de produto.
          </p>
          {ownVideoFile && (
            <button type="button" className="btn-ghost !py-2 text-sm min-h-[44px]" onClick={() => setOwnVideoFile(null)}>
              Remover meu vídeo
            </button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label>Estilo do vídeo</label>
            <div className="flex flex-wrap gap-2 mt-1.5" role="group" aria-label="Estilo do vídeo">
              {SHOP_STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="chip min-h-[44px] px-4"
                  aria-pressed={style === s.id}
                  title={s.description}
                  onClick={() => setStyle(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <p className="caption mt-1">{SHOP_STYLES.find((s) => s.id === style)?.description}</p>
          </div>
          <div>
            <label>Voz da narração</label>
            <div className="flex flex-wrap gap-2 mt-1.5" role="group" aria-label="Voz da narração">
              {SHOP_VOICES.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className="chip min-h-[44px] px-4"
                  aria-pressed={voice === v.id}
                  onClick={() => setVoice(v.id)}
                >
                  {v.label}
                </button>
              ))}
            </div>
            <p className="caption mt-1">Voz animada em português, ritmo de anúncio, com legendas palavra a palavra no vídeo.</p>
          </div>
        </div>

        <div className="card p-4 space-y-2">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={aiScenes}
              onChange={(e) => setAiScenes(e.target.checked)}
              className="mt-1 w-5 h-5 shrink-0"
            />
            <span className="text-sm text-zinc-200 leading-relaxed">
              <strong>Vídeo de pessoa vestindo/usando o produto</strong>
              <span className="block text-zinc-400">
                Sem vídeo seu, o Aurora busca um clipe real gratuito de pessoa vestindo/usando esse tipo de produto
                (bola, blusa, fone…) e monta o anúncio em cima dele — movimento de verdade, não foto parada. A pessoa
                é ilustrativa (não é cliente real) e o produto do clipe pode diferir do real — confira antes de
                postar. A foto real aparece no cartão de preço no final.
              </span>
            </span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2 pt-1">
            <div>
              <label>Quem aparece no vídeo?</label>
              <div className="flex flex-wrap gap-2 mt-1.5" role="group" aria-label="Quem aparece no vídeo">
                {SHOP_PEOPLE.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="chip min-h-[44px] px-4"
                    aria-pressed={person === p.id}
                    onClick={() => setPerson(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label>Cenário das cenas</label>
              <div className="flex flex-wrap gap-2 mt-1.5" role="group" aria-label="Cenário das cenas">
                {SHOP_SCENARIOS.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    className="chip min-h-[44px] px-3.5"
                    aria-pressed={scenario === sc.id}
                    onClick={() => setScenario(sc.id)}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <p className="caption">
            A busca tenta a combinação exata (pessoa + cenário + produto). Se o banco grátis não tiver, ela amplia
            aos poucos e o resultado avisa — sem fingir que achou o exato.
          </p>
        </div>

        {error && <ErrorBox message={error} onRetry={generate} />}

        <button type="button" className="btn btn-shine anim-glow w-full min-h-[54px] text-base disabled:opacity-50" disabled={!canGenerate} onClick={generate}>
          {generating
            ? ["Buscando vídeo de pessoa usando…", "Gravando a narração…", "Editando o vídeo…"][genStep] +
              " pode levar até 2 minutos"
            : "Gerar vídeo"}
        </button>
        <p className="caption">
          Limite de {SHOP_DAILY_CAP} vídeos por dia por conta. O vídeo fica guardado por {SHOP_VIDEO_TTL_DAYS} dias —
          baixe e poste antes de expirar.
        </p>

        <button
          type="button"
          className="btn-ghost w-full min-h-[52px] disabled:opacity-50"
          disabled={!name.trim() || !priceFormatted}
          onClick={makeExternalScript}
        >
          Gerar roteiro pra outra IA
        </button>
        <p className="caption">
          Sem gerar vídeo aqui: monta o roteiro cena a cena + prompt pronto (PT-BR e inglês) pra colar numa IA de
          vídeo tipo Veo, Kling, Runway ou CapCut. Só precisa de nome e preço.
        </p>

        {externalScript && (
          <div className="space-y-3" aria-label="Roteiro para outra IA">
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn min-h-[48px]" onClick={() => copyText(externalScript, "Roteiro copiado!")}>
                Copiar roteiro
              </button>
              <button type="button" className="btn-ghost min-h-[48px]" onClick={downloadScript}>
                Baixar .txt
              </button>
              <button type="button" className="btn-ghost min-h-[48px]" onClick={() => setExternalScript(null)}>
                Fechar
              </button>
            </div>
            <textarea
              readOnly
              value={externalScript}
              rows={18}
              className="w-full text-sm leading-relaxed"
              aria-label="Texto do roteiro para copiar"
              onFocus={(e) => e.target.select()}
            />
          </div>
        )}
      </section>

      {result && (
        <section className="card card-premium p-5 sm:p-6 space-y-4 fade-up" aria-label="Vídeo gerado">
          <div>
            <span className="eyebrow">Pronto para postar</span>
            <h2 className="section-title mt-1.5">Seu vídeo está pronto</h2>
          </div>
          <div className="flex flex-col sm:flex-row gap-5">
            <video
              src={result.video_url}
              controls
              playsInline
              className="w-full max-w-[270px] aspect-[9/16] rounded-2xl bg-black mx-auto sm:mx-0"
            />
            <div className="flex-1 space-y-3 min-w-0">
              <p className="text-sm text-zinc-300 leading-relaxed">
                <strong className="text-white">{result.product_name}</strong> · {result.price} · {expiryLabel(result.expires_at)}
              </p>
              {scenesNote ? (
                <p className="text-sm text-zinc-400 leading-relaxed">{scenesNote}</p>
              ) : scenesSource && (
                <p className="text-sm text-zinc-400 leading-relaxed">
                  {scenesSource === "upload"
                    ? "Feito com o SEU vídeo da pessoa usando o produto real, editado com gancho, narração, legendas e preço."
                    : scenesSource === "stock-video"
                      ? "Clipe real gratuito de pessoa vestindo/usando esse tipo de produto (ilustrativo — não é o produto real nem cliente real). A foto real está no cartão de preço."
                      : scenesSource === "ai"
                        ? "Cenas geradas por IA (pessoa ilustrativa). Confira se o produto da cena parece com o real antes de postar."
                        : scenesSource === "stock"
                          ? "Cenas com fotos ilustrativas gratuitas de pessoa usando esse tipo de produto. Não é o produto real nas cenas — a foto real está no cartão de preço."
                          : "Cenas montadas com a sua foto (os clipes gratuitos não responderam desta vez)."}
                </p>
              )}
              <ol className="text-sm text-zinc-400 leading-relaxed list-decimal pl-5 space-y-1">
                <li>Baixe o vídeo.</li>
                <li>Copie a legenda.</li>
                <li>Poste no TikTok e anexe o produto de afiliado no app, para o link valer.</li>
              </ol>
              <div className="flex flex-wrap gap-2">
                <a href={result.video_url} download className="btn min-h-[48px] inline-flex items-center">
                  Baixar vídeo
                </a>
                <button type="button" className="btn-ghost min-h-[48px]" onClick={() => copyCaption(result.caption)}>
                  Copiar legenda
                </button>
              </div>
              <pre className="text-xs text-zinc-400 whitespace-pre-wrap bg-black/30 border border-white/5 rounded-xl p-3">{normalizeShopCaption(result.caption)}</pre>
            </div>
          </div>
        </section>
      )}

      <section className="space-y-3" aria-label="Meus vídeos gerados">
        <div className="flex flex-wrap items-center gap-2 px-1">
          <span className="icon-chip" aria-hidden="true">🎬</span>
          <h2 className="section-title">Meus vídeos</h2>
          {videos.length > 0 && <span className="badge badge-green">{videos.length}</span>}
        </div>
        {historyLoading ? (
          <p className="text-sm text-zinc-400">Carregando seus vídeos…</p>
        ) : historyError ? (
          <ErrorBox message={historyError} onRetry={loadHistory} />
        ) : videos.length === 0 ? (
          <EmptyState
            title="Nenhum vídeo gerado ainda"
            description="Quando você gerar o primeiro vídeo de divulgação, ele aparece aqui com a data de expiração."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {videos.map((v) => (
              <article key={v.id} className="card p-4 flex gap-4 hover-lift">
                <video src={v.video_url} controls playsInline preload="metadata" className="w-[90px] aspect-[9/16] rounded-xl bg-black shrink-0" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h3 className="font-bold truncate">{v.product_name}</h3>
                  <p className="text-sm text-zinc-400">
                    {v.price} · {expiryLabel(v.expires_at)}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <a href={v.video_url} download className="btn-ghost !py-2 text-sm min-h-[44px] inline-flex items-center">
                      Baixar
                    </a>
                    <button type="button" className="btn-ghost !py-2 text-sm min-h-[44px]" onClick={() => copyCaption(v.caption)}>
                      Copiar legenda
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}
