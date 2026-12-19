"use client";
import { useState } from "react";
import PageHeader from "../../components/ui/PageHeader";
import { copyText } from "../../lib/clipboard";

// AURORA Live — central da live faceless/aparecendo.
// O palco do JUBILEU já existe em /live-jubileu (público, tela cheia,
// lê os comentários públicos e avança quando o chat comenta "pode").
// Esta página é o passo a passo pra colocar esse palco no TikTok LIVE
// Studio ou no OBS e iniciar a live da própria conta. Ninguém entra na
// conta de ninguém: quem aperta "Iniciar LIVE" é o dono da conta.

const PALCO = "https://viperai-tau.vercel.app/live-jubileu?user=dvmacedo3661";
const PALCO_TESTE = PALCO + "&teste=1";

const ROTEIRO = `ROTEIRO DA LIVE — AURORA AI

ABERTURA (primeiros 2 minutos)
"Fala, pessoal! Hoje eu vou mostrar como achar empresa sem site na tua cidade, montar a prévia do site com IA e mandar no WhatsApp pra vender. Sem aparecer e sem saber programar. Fica aí que eu mostro passo a passo."

APRESENTAÇÃO (etapa por etapa, sem pular)
1. Empresa sem site perde cliente todo dia pra quem aparece no Google.
2. Hunter: escolhe nicho + cidade, marca "Com telefone" e "Sem site", a IA acha as empresas.
3. Score: começa pelas notas mais altas, são as que mais precisam.
4. Abordar com IA: mensagem pronta, curta, com curiosidade — copia e manda no WhatsApp.
5. Studio: gera a prévia do site com cardápio e botão de WhatsApp.
6. Manda a prévia, a empresa vê, pede ajuste e fecha. Registra a venda na Central.
7. Digital: cardápio com QR Code pra restaurante. LAB: ebook em PDF pra vender. Ranking e missões pra manter o ritmo.

INTERAÇÃO (a cada etapa)
"Posso ir pra próxima etapa, gente? Comenta PODE aí no chat."
Espera o chat responder, lê 1 ou 2 comentários em voz alta e avança. Se perguntarem preço: planos a partir de R$97/mês, com teste grátis de 1 busca + 1 site antes.

CTA (repete a cada 10 minutos)
"Quer testar grátis? Comenta EU QUERO ou vem no PV que eu te mando o link."

FECHAMENTO
"Valeu, pessoal! Quem comentou EU QUERO eu chamo no PV. Amanhã tem mais, mesmo horário. Bora vender."`;

const STUDIO = [
  "Abre o TikTok LIVE Studio no notebook e fecha todo o resto (Chrome, outros programas) pra não travar.",
  "Clica em Adicionar fonte → Link / Página da web.",
  "Cola o link do palco do JUBILEU (botão copiar aqui em cima) e confirma.",
  "Liga o som da fonte e marca “Manter sempre ativo”.",
  "Resolução personalizada da fonte: largura 720 × altura 1280.",
  "Clica com o botão direito na fonte → Tela cheia → Ajustar à tela (não usa Preencher/Esticar, que corta).",
  "Microfone: deixa MUTADO (ícone riscado) — quem fala é o JUBILEU. Não clica no alto-falante da fonte.",
  "Se o Studio exigir câmera pra liberar o botão de iniciar: adiciona a câmera do celular e esconde ela atrás do palco (arrasta pra baixo na lista de fontes). Sem webcam também funciona assim.",
  "Título da live: “Empresa sem site? A IA cria 🔥” + hashtag #MarketingDigital. Categoria: Vida cotidiana ou Educação (não Jogos).",
  "Notebook fraco travando? Baixa pra 480p e 25 FPS nas configurações de vídeo. Melhor liso em 480p do que travado em 720p.",
  "Aperta Iniciar LIVE. O palco começa sozinho, lê os comentários e avança quando 3 pessoas comentarem “pode”.",
];

const OBS = [
  "Só usa o OBS se o LIVE Studio não funcionar — ele é mais pesado pro notebook fraco. E tu disse que não quer instalar: então o caminho principal é o LIVE Studio aqui em cima.",
  "Se for usar: Configurações → Vídeo → resolução base e de saída 720×1280, 25 ou 30 FPS.",
  "Cria uma cena chamada “AURORA Live”.",
  "Adiciona fonte → Navegador, cola o link do palco, largura 720 × altura 1280.",
  "Marca “Controlar áudio via OBS” e confere o medidor de áudio mexendo (é a voz do JUBILEU).",
  "Microfone: mutado no mixer, pra ninguém ouvir o ambiente.",
  "Pra transmitir no TikTok pelo OBS precisa de chave de transmissão da tua conta — ela fica nas configurações da tua conta, nunca manda essa chave pra ninguém (nem pra mim). Sem chave, usa o LIVE Studio.",
  "Testa antes em modo teste do palco (link com &teste=1): clica na tela ou aperta → pra pular etapa sem entrar ao vivo.",
];

const CHECKLIST = [
  "Não perturbe ligado no celular",
  "Microfone mutado (só o JUBILEU fala)",
  "Som da fonte ligado e testado",
  "Palco ajustado à tela, sem cortar o título",
  "Título + #MarketingDigital prontos",
  "Notebook na tomada e programas fechados",
  "Água do lado e roteiro aberto",
];

function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="btn-ghost !py-2 text-sm"
      onClick={async () => { const r = await copyText(text); setOk(r); setTimeout(() => setOk(false), 2000); }}>
      {ok ? "Copiado ✓" : label}
    </button>
  );
}

function Steps({ items }: { items: string[] }) {
  return (
    <ol className="space-y-2.5 mt-3">
      {items.map((s, i) => (
        <li key={i} className="flex gap-3 text-sm leading-relaxed text-zinc-300">
          <span className="icon-chip shrink-0 font-black text-cyan-200">{i + 1}</span>
          <span className="min-w-0">{s}</span>
        </li>
      ))}
    </ol>
  );
}

export default function LivePage() {
  const [modo, setModo] = useState<"sem" | "com">("sem");
  const [done, setDone] = useState<boolean[]>(CHECKLIST.map(() => false));
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="AURORA Live" title="Live sem aparecer (ou aparecendo)"
        description="O JUBILEU apresenta a AURORA etapa por etapa, lê os comentários e avança quando o chat comenta “pode”. Tu só coloca o palco no LIVE Studio e aperta Iniciar LIVE na tua conta." />

      <section className="card p-5">
        <h2 className="font-display text-lg font-black">Palco do JUBILEU</h2>
        <p className="text-sm text-zinc-400 mt-1 leading-relaxed">É esse link que vai dentro do LIVE Studio ou do OBS. Ele já vem com teu @ e começa sozinho, sem botão nenhum.</p>
        <div className="mt-3 rounded-xl border border-cyan-400/20 bg-black/30 px-3 py-2.5 text-sm break-all text-cyan-100">{PALCO}</div>
        <div className="flex flex-wrap gap-2 mt-3">
          <CopyBtn text={PALCO} label="📋 Copiar link do palco" />
          <a className="btn !py-2 text-sm" href={PALCO_TESTE} target="_blank" rel="noreferrer">Testar o palco (pular com clique/→)</a>
          <a className="btn-ghost !py-2 text-sm" href={PALCO} target="_blank" rel="noreferrer">Abrir palco</a>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="font-display text-lg font-black">Como tu quer fazer?</h2>
        <div className="flex flex-wrap gap-2 mt-3">
          <button type="button" onClick={() => setModo("sem")} className={modo === "sem" ? "btn !py-2 text-sm" : "btn-ghost !py-2 text-sm"}>Sem aparecer (JUBILEU apresenta)</button>
          <button type="button" onClick={() => setModo("com")} className={modo === "com" ? "btn !py-2 text-sm" : "btn-ghost !py-2 text-sm"}>Aparecendo (eu apresento)</button>
        </div>
        {modo === "sem" ? (
          <p className="text-sm text-zinc-300 leading-relaxed mt-3">Teu microfone fica mutado e tua câmera nem aparece. O JUBILEU fala, mostra a tela real da AURORA rolando e responde as dúvidas do chat trocando pra tela certa. Tu só fica de olho nos comentários EU QUERO pra chamar no PV depois.</p>
        ) : (
          <p className="text-sm text-zinc-300 leading-relaxed mt-3">Tu aparece na câmera e apresenta com o roteiro pronto aqui embaixo. Deixa o palco do JUBILEU como fonte atrás de ti ou alterna as cenas: tu fala a abertura, o palco mostra a etapa, tu volta pra responder o chat. Microfone ligado só nesse modo.</p>
        )}
      </section>

      <section className="card p-5">
        <h2 className="font-display text-lg font-black">TikTok LIVE Studio — passo a passo</h2>
        <Steps items={STUDIO} />
      </section>

      <section className="card p-5">
        <h2 className="font-display text-lg font-black">OBS — alternativa</h2>
        <Steps items={OBS} />
      </section>

      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-black">Roteiro pronto da live</h2>
          <CopyBtn text={ROTEIRO} label="📋 Copiar roteiro" />
        </div>
        <pre className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-zinc-300 rounded-xl border border-white/10 bg-black/30 p-4 font-sans">{ROTEIRO}</pre>
      </section>

      <section className="card p-5">
        <h2 className="font-display text-lg font-black">Checklist antes de iniciar</h2>
        <div className="space-y-2 mt-3">
          {CHECKLIST.map((c, i) => (
            <label key={c} className="flex items-center gap-3 text-sm text-zinc-300 cursor-pointer rounded-xl border border-white/5 px-3 py-2.5 hover:bg-white/5 transition">
              <input type="checkbox" checked={done[i]} onChange={() => setDone(d => d.map((v, j) => (j === i ? !v : v)))}
                className="w-5 h-5 shrink-0 accent-cyan-400" />
              <span className={done[i] ? "line-through text-zinc-500" : ""}>{c}</span>
            </label>
          ))}
        </div>
        <p className="text-xs text-zinc-500 mt-3">{done.filter(Boolean).length} de {CHECKLIST.length} prontos{done.every(Boolean) ? " — bora iniciar a live 🔥" : ""}</p>
      </section>
    </div>
  );
}
