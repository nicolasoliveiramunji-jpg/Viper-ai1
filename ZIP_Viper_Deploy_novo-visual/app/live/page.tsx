"use client";
import { useEffect, useState } from "react";
import { copyText } from "../../lib/clipboard";

// AURORA Live — simples de propósito.
// O palco do JUBILEU (/live-jubileu) apresenta a AURORA etapa por etapa,
// lê os comentários públicos da live pelo @ e responde as dúvidas.
// Quem aperta "Iniciar LIVE" no TikTok é o dono da conta — ninguém
// entra na conta de ninguém.

const ROTEIRO = `ROTEIRO DA LIVE — AURORA AI

ABERTURA
"Fala, pessoal! Hoje eu vou mostrar como achar empresa sem site na tua cidade, montar a prévia com IA e mandar no WhatsApp pra vender. Sem aparecer e sem saber programar."

APRESENTAÇÃO (etapa por etapa)
1. Empresa sem site perde cliente pra quem aparece no Google.
2. Hunter: nicho + cidade, "Com telefone" e "Sem site" marcados.
3. Score: começa pelas notas mais altas.
4. Abordar com IA: mensagem pronta e curta pro WhatsApp.
5. Studio: gera a prévia do site com cardápio e botão de WhatsApp.
6. Manda a prévia, ajusta com a empresa e fecha. Registra na Central.
7. Digital (cardápio QR), LAB (ebook PDF), Ranking e missões.

INTERAÇÃO
"Posso ir pra próxima etapa, gente? Comenta PODE aí."
Preço se perguntarem: a partir de R$97/mês, teste grátis de 1 busca + 1 site.

CTA (a cada 10 minutos)
"Quer testar grátis? Comenta EU QUERO ou vem no PV."

FECHAMENTO
"Valeu, pessoal! Quem comentou EU QUERO eu chamo no PV. Amanhã tem mais."`;

const TITULOS = [
  "Empresa sem site na tua cidade? Olha isso 👀 #MarketingDigital",
  "Como vender site sem aparecer e sem programar 🔥 #RendaExtra",
  "A IA acha a empresa, monta o site e tu só aborda #Vendas",
  "Procurando cliente pra vender site ao vivo 🚀 #Empreendedorismo",
];

const RESPOSTAS: [string, string][] = [
  ["Quanto custa?", "A partir de R$97/mês, mas tem teste grátis: 1 busca + 1 site, sem cadastro. Comenta EU QUERO que eu te mando no PV 🔥"],
  ["Funciona mesmo?", "Tô mostrando ao vivo aqui: acha a empresa sem site, monta a prévia e aborda no WhatsApp. Testa grátis e vê com teus olhos 👀"],
  ["Precisa aparecer?", "Não! O JUBILEU apresenta, tu só aborda a empresa no WhatsApp com a prévia pronta. Sem aparecer e sem ligar."],
  ["Precisa saber programar?", "Não precisa. A IA monta o site, tu só escolhe o nicho e a cidade e manda a prévia pra empresa."],
  ["Como começo?", "Comenta EU QUERO que eu te mando o teste grátis no PV: 1 busca + 1 site, sem cadastro 🚀"],
  ["É golpe?", "Entendo a dúvida! Por isso tem teste grátis sem cadastro: tu testa primeiro e só paga se fizer sentido pra ti."],
];

const DURANTE = [
  "Fixar comentário: teste grátis, comenta EU QUERO",
  "Repetir o CTA a cada 10 minutos",
  "Responder preço sempre com o teste grátis junto",
  "Anotar quem comentou EU QUERO pra chamar no PV",
  "Se travar, volta uma etapa e segue — live parada perde gente",
];

const DEPOIS = [
  "Chamar no PV todo mundo que comentou EU QUERO",
  "Mandar o teste grátis (nunca link de curso grátis em grupo)",
  "Anotar as dúvidas que mais apareceram pra próxima live",
  "Postar um corte da live no perfil",
];

const CHECKLIST = [
  "Não perturbe ligado",
  "Microfone mutado — só o JUBILEU fala",
  "Som do palco ligado e testado",
  "Palco ajustado à tela, sem cortar",
  "Título + #MarketingDigital prontos",
];

function CopyBtn({ text, label, className = "" }: { text: string; label: string; className?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className={`btn-ghost min-h-[44px] px-4 text-sm ${className}`}
      onClick={async () => { const r = await copyText(text); setOk(r); setTimeout(() => setOk(false), 2000); }}>
      {ok ? "Copiado ✓" : label}
    </button>
  );
}

function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="card overflow-hidden">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left">
        <span className="font-display text-base font-black text-white">{title}</span>
        <span className={`text-cyan-300 transition-transform duration-200 ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open && <div className="px-5 pb-5">{children}</div>}
    </section>
  );
}

export default function LivePage() {
  const [user, setUser] = useState("dvmacedo3661");
  const [done, setDone] = useState<boolean[]>(CHECKLIST.map(() => false));

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("aurora-live-user");
      if (saved) setUser(saved);
    } catch { /* aparelho sem storage */ }
  }, []);

  const clean = user.trim().replace(/^@/, "") || "dvmacedo3661";
  const palco = `https://aurora-ai-app.vercel.app/live-jubileu?user=${encodeURIComponent(clean)}`;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* HERO */}
      <section className="relative overflow-hidden rounded-[28px] border border-cyan-400/20 px-5 pb-7 pt-8 sm:px-8"
        style={{ background: "radial-gradient(560px 300px at 85% -20%, rgba(168,85,247,.28), transparent 60%), radial-gradient(560px 320px at 0% 0%, rgba(34,211,238,.22), transparent 55%), linear-gradient(180deg, #071633, #030b1f)" }}>
        <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-cyan-400/10 blur-3xl" />
        <div className="relative flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-black uppercase tracking-[.22em] text-cyan-300">AURORA Live</p>
            <h1 className="mt-2 text-[28px] font-black leading-[1.08] text-white sm:text-4xl">
              O JUBILEU faz a live.<br />
              <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-purple-400 bg-clip-text text-transparent">Tu não precisa aparecer.</span>
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-zinc-300">
              Ele aparece grande falando, a legenda acompanha palavra por palavra, a tela mostra o que ele tá fazendo, e ele lê os comentários do chat respondendo na tela certa. Quando o chat comenta <b className="text-cyan-200">“pode”</b>, ele avança sozinho.
            </p>
          </div>
          <img src="/live-jubileu/jubileu.png" alt="JUBILEU, apresentador da live"
            className="hidden w-28 shrink-0 select-none drop-shadow-[0_18px_30px_rgba(34,211,238,.35)] min-[420px]:block sm:w-36" />
        </div>

        <div className="relative mt-6">
          <label htmlFor="live-user" className="text-xs font-bold uppercase tracking-[.14em] text-zinc-400">Teu @ do TikTok</label>
          <div className="mt-2 flex items-center gap-2 rounded-2xl border border-white/12 bg-black/40 px-4 focus-within:border-cyan-400/60">
            <span className="text-lg font-black text-cyan-300">@</span>
            <input id="live-user" value={user} autoCapitalize="none" autoCorrect="off" spellCheck={false}
              onChange={e => { setUser(e.target.value); try { window.localStorage.setItem("aurora-live-user", e.target.value); } catch { /* ok */ } }}
              className="!mt-0 min-h-[52px] !border-0 !bg-transparent !p-0 text-base font-bold text-white !shadow-none" placeholder="teuusuario" />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-zinc-500">É pelo teu @ que o palco encontra tua live e lê os comentários públicos. Sem senha, sem login.</p>
        </div>

        <div className="relative mt-5 grid gap-3 sm:grid-cols-[1fr_auto]">
          <a href={palco} target="_blank" rel="noreferrer"
            className="btn flex min-h-[56px] items-center justify-center gap-2 rounded-2xl text-base">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/70" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
            </span>
            Abrir palco do JUBILEU
          </a>
          <a href={palco + "&teste=1"} target="_blank" rel="noreferrer"
            className="btn-ghost flex min-h-[56px] items-center justify-center rounded-2xl px-5 text-sm">
            Testar palco
          </a>
        </div>
        <p className="relative mt-3 text-center text-xs text-zinc-500 sm:text-left">No teste, toca na tela ou aperta → pra pular etapa sem entrar ao vivo.</p>
      </section>

      {/* COMO FUNCIONA — 3 passos grandes */}
      <section className="card p-5 sm:p-6">
        <h2 className="font-display text-lg font-black text-white">Pra entrar ao vivo</h2>
        <ol className="mt-4 space-y-4">
          {[
            ["Coloca teu @ aqui em cima", "O palco já fica pronto pra tua conta."],
            ["Abre o TikTok LIVE Studio no notebook", "Adicionar fonte → Link. Cola o link do palco com o botão aqui do lado, liga o som e marca “Manter sempre ativo”."],
            ["Ajusta e aperta Iniciar LIVE", "Fonte em 720×1280, Ajustar à tela, microfone mutado. Quem aperta o botão és tu, na tua conta — o JUBILEU cuida do resto."],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-cyan-400/25 to-purple-500/25 font-display text-base font-black text-cyan-200 ring-1 ring-cyan-400/30">{i + 1}</span>
              <div className="min-w-0 pt-0.5">
                <p className="font-bold leading-snug text-white">{t}</p>
                <p className="mt-1 text-sm leading-relaxed text-zinc-400">{d}</p>
                {i === 1 && <CopyBtn text={palco} label="📋 Copiar link do palco" className="mt-3" />}
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-5 rounded-2xl border border-white/8 bg-black/25 px-4 py-3.5 text-sm leading-relaxed text-zinc-300">
          <b className="text-white">Só com o celular?</b> Abre o palco no Chrome, entra no TikTok → LIVE → compartilhar tela e volta pro Chrome. Liga o Não perturbe pra ninguém ver tuas notificações.
        </div>
        <p className="mt-4 text-xs leading-relaxed text-zinc-500">
          Notebook travando? Baixa o LIVE Studio pra 480p e 25 FPS e fecha todo o resto. Se ele exigir câmera, adiciona a do celular e esconde atrás do palco.
        </p>
      </section>

      {/* CHECKLIST curto */}
      <section className="card p-5 sm:p-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-lg font-black text-white">Antes de iniciar</h2>
          <span className="text-xs font-bold text-cyan-300">{done.filter(Boolean).length} de {CHECKLIST.length}</span>
        </div>
        <div className="mt-4 space-y-2">
          {CHECKLIST.map((c, i) => (
            <label key={c} className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-2xl border border-white/6 bg-black/20 px-4 py-2.5 text-sm text-zinc-200 transition hover:bg-white/5">
              <input type="checkbox" checked={done[i]} onChange={() => setDone(d => d.map((v, j) => (j === i ? !v : v)))}
                className="h-5 w-5 shrink-0 accent-cyan-400" />
              <span className={done[i] ? "text-zinc-500 line-through" : ""}>{c}</span>
            </label>
          ))}
        </div>
        {done.every(Boolean) && <p className="mt-4 text-sm font-bold text-emerald-300">Tudo pronto. Bora iniciar a live 🔥</p>}
      </section>

      <Fold title="Títulos prontos pra live">
        <div className="space-y-2">
          {TITULOS.map(t => (
            <div key={t} className="flex items-center gap-2 rounded-2xl border border-white/6 bg-black/20 px-4 py-3">
              <p className="min-w-0 flex-1 text-sm font-bold leading-snug text-zinc-100">{t}</p>
              <CopyBtn text={t} label="Copiar" className="shrink-0" />
            </div>
          ))}
        </div>
      </Fold>

      <Fold title="Respostas prontas pros comentários">
        <p className="text-sm leading-relaxed text-zinc-400">Comentário fixado e respostas rápidas. Toca em copiar e cola no chat.</p>
        <div className="mt-3 rounded-2xl border border-cyan-400/25 bg-cyan-400/10 px-4 py-3">
          <p className="text-xs font-black uppercase tracking-[.14em] text-cyan-300">Fixar esse</p>
          <p className="mt-1 text-sm font-bold text-white">Teste grátis da AURORA: comenta EU QUERO que eu mando no PV 🔥</p>
          <CopyBtn text="Teste grátis da AURORA: comenta EU QUERO que eu mando no PV 🔥" label="📋 Copiar" className="mt-2" />
        </div>
        <div className="mt-3 space-y-2">
          {RESPOSTAS.map(([q, a]) => (
            <div key={q} className="rounded-2xl border border-white/6 bg-black/20 px-4 py-3">
              <p className="text-sm font-black text-cyan-200">“{q}”</p>
              <p className="mt-1 text-sm leading-relaxed text-zinc-300">{a}</p>
              <CopyBtn text={a} label="📋 Copiar resposta" className="mt-2" />
            </div>
          ))}
        </div>
      </Fold>

      <section className="grid gap-5 sm:grid-cols-2">
        {[["Durante a live", DURANTE], ["Depois da live", DEPOIS]].map(([title, items]) => (
          <section key={title as string} className="card p-5">
            <h2 className="font-display text-base font-black text-white">{title as string}</h2>
            <ul className="mt-3 space-y-2.5">
              {(items as string[]).map(item => (
                <li key={item} className="flex gap-2.5 text-sm leading-relaxed text-zinc-300">
                  <span className="mt-0.5 text-cyan-300">▸</span><span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>

      <Fold title="Roteiro pronto (se tu for aparecer)">
        <p className="text-sm leading-relaxed text-zinc-400">Tu apresenta com esse roteiro e deixa o palco como fonte atrás, ou alterna as cenas.</p>
        <CopyBtn text={ROTEIRO} label="📋 Copiar roteiro" className="mt-3" />
        <pre className="mt-4 whitespace-pre-wrap rounded-2xl border border-white/8 bg-black/30 p-4 font-sans text-sm leading-relaxed text-zinc-300">{ROTEIRO}</pre>
      </Fold>

      <Fold title="OBS (alternativa)">
        <ol className="space-y-3 text-sm leading-relaxed text-zinc-300">
          {[
            "Só se o LIVE Studio não funcionar — o OBS é mais pesado pro notebook fraco.",
            "Configurações → Vídeo: 720×1280, 25 ou 30 FPS.",
            "Cena nova → fonte Navegador → cola o link do palco (720×1280), áudio da fonte ligado, microfone mutado.",
            "Pra transmitir no TikTok pelo OBS precisa da chave da tua conta. Nunca manda essa chave pra ninguém. Sem chave, fica no LIVE Studio.",
          ].map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-cyan-400/15 text-xs font-black text-cyan-200">{i + 1}</span>
              <span className="min-w-0 pt-0.5">{s}</span>
            </li>
          ))}
        </ol>
        <CopyBtn text={palco} label="📋 Copiar link do palco" className="mt-4" />
      </Fold>
    </div>
  );
}
