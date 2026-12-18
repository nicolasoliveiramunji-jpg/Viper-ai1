"use client";
// /live-jubileu v2 — layout limpo de celular: header curto, tela REAL da
// AURORA grande mexendo, JUBILEU do lado, legenda e CTA. Dúvida no
// comentário troca a cena pra tela certa e o JUBILEU ensina falando.
import { useEffect, useRef, useState } from "react";

type Scene = { title: string; step: string; img: string; text: string };
const LESSON: Scene[] = [
  { title: "EMPRESA SEM SITE PERDE CLIENTE", step: "Por que vender site", img: "landing", text: "Na tua cidade tem empresa boa perdendo cliente todo dia. Não por falta de qualidade. Por falta de presença. Por isso eu recomendo a AURORA AI. Comenta EU QUERO ou vem no PV." },
  { title: "HUNTER ACHA A EMPRESA", step: "Passo 1 · prospectar", img: "hunter", text: "Olha a tela real do Hunter. Tu escolhe o nicho, escolhe a cidade, e ele procura empresas pra ti. Sem site e com telefone é a combinação perfeita. Posso ir pra próxima etapa, gente?" },
  { title: "SCORE MOSTRA QUEM ABORDAR", step: "Passo 2 · escolher a melhor", img: "hunter", text: "Cada empresa ganha um score de oportunidade. Tu salva o lead, copia o WhatsApp com um toque e já parte pra conversa. Quem entendeu manda EU QUERO no chat." },
  { title: "ABORDAGEM NO WHATSAPP", step: "Passo 3 · chamar no WhatsApp", img: "lead", text: "O Abordar com IA monta a mensagem pra ti, curta e com curiosidade. A empresa responde, e aí tu mostra a prévia pronta. Sem textão e sem parecer robô." },
  { title: "STUDIO CRIA A PRÉVIA", step: "Passo 4 · IA cria o site", img: "studio", text: "Isso aqui é o Studio. Nome, nicho, cidade e WhatsApp, e a IA monta a prévia do site. Em vez de convencer com conversa, tu mostra o site dela pronto." },
  { title: "CLIENTE VÊ E RESPONDE", step: "Passo 5 · fechar e registrar", img: "central", text: "Exemplo, sem promessa: a empresa vê a prévia, gosta, pergunta o preço. Tu combina a entrega e registra a venda na Central. Resultado depende do teu trabalho." },
  { title: "CARDÁPIO DIGITAL TAMBÉM", step: "Extra · cardápio com QR Code", img: "studio", text: "Pra restaurante tem cardápio digital: QR Code na mesa, pedido direto no WhatsApp da empresa. Mudou o preço, edita e o link continua o mesmo." },
  { title: "LAB CRIA EBOOK PRA VENDER", step: "Extra · AURORA LAB", img: "lab", text: "O AURORA LAB cria ebook em PDF bonito, com capa e textos de divulgação, pronto pra subir e vender sem aparecer." },
  { title: "TESTE GRÁTIS SEM CADASTRO", step: "Testa antes de decidir", img: "landing", text: "Faz o teste grátis: uma prévia de site sem cadastro e sem cartão. Não precisa saber programar, a IA monta e tu só ajusta." },
  { title: "AFILIADO GANHA 30%", step: "Divulga e ganha comissão", img: "landing", text: "Afiliado ganha trinta por cento por venda pelo próprio link, e quem entra recebe o curso completo de bônus: sete módulos e vinte aulas." },
  { title: "ROTINA, MISSÕES E RANKING", step: "Todo dia sabendo o que fazer", img: "central", text: "Missões diárias, ranking de quem mais vendeu no mês e a Central pra registrar cada venda. Constância ganha de talento parado." },
  { title: "ÚLTIMA CHAMADA · EU QUERO", step: "Repetindo pra quem chegou agora", img: "landing", text: "Não precisa aparecer, não precisa programar e funciona no celular. Comenta EU QUERO ou vem no PV que eu te mando o teste grátis. Bora trabalhar, pessoal!" },
];

function norm(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

type Answer = { text: string; scene: Scene };
function scene(img: string, title: string, step: string, text: string): Answer {
  return { text, scene: { img, title, step, text } };
}
let lastGreet = 0;
function answerFor(raw: string): Answer | null {
  const t = norm(raw);
  if (/prospect|hunter|achar empresa|encontrar empresa|buscar empresa|leads|cliente.*achar|onde.*empresa/.test(t))
    return scene("hunter", "COMO PROSPECTAR", "Dúvida · Hunter na tela",
      "Boa pergunta, olha a tela. Prospectar é assim: abre o Hunter, escolhe o nicho, tipo barbearia, escolhe a cidade e deixa marcado com telefone e sem site. Ele lista as empresas com score. Tu pega a de score alto, salva o lead e copia o WhatsApp. Pronto, já tem quem abordar.");
  if (/abord|mensagem|whatsapp|chamar|falar com|primeira conversa/.test(t))
    return scene("lead", "COMO ABORDAR NO WHATSAPP", "Dúvida · abordagem na tela",
      "Olha aqui. Depois de salvar o lead, tu toca em Abordar com IA. Ela monta uma mensagem curta, com uma observação real da empresa e uma pergunta fácil de responder sim. Tu copia, manda no WhatsApp e espera. Nada de textão vendendo de cara.");
  if (/criar site|fazer site|studio|previa|site pronto|gerar site/.test(t))
    return scene("studio", "COMO CRIAR A PRÉVIA", "Dúvida · Studio na tela",
      "Olha o Studio. Tu coloca nome da empresa, nicho, cidade e WhatsApp, e aperta Gerar site com IA. Ela monta a prévia pronta. Aí tu manda o link pra empresa ver o site dela funcionando, em vez de só falar que faz site.");
  if (/vender|fechar|registrar|central|quanto cobrar|preco do site|cobrar/.test(t))
    return scene("central", "COMO FECHAR E REGISTRAR", "Dúvida · Central na tela",
      "Olha a Central. A empresa viu a prévia, gostou, tu combina o valor e a entrega, recebe e registra a venda aqui: cliente, valor e data. Site básico o pessoal costuma cobrar de quarenta a cem reais, completo vale mais. Sem promessa, depende do teu trabalho.");
  if (/cardapio|restaurante|pizzaria|lanchonete|qr code/.test(t))
    return scene("studio", "CARDÁPIO DIGITAL", "Dúvida · cardápio na tela",
      "Pra restaurante é o cardápio digital: monta categorias, itens e preços, publica e gera o QR Code pra mesa. O pedido cai direto no WhatsApp da empresa. Mudou preço, edita e o link continua o mesmo.");
  if (/ebook|lab|infoproduto|kiwify|cakto|sunize/.test(t))
    return scene("lab", "AURORA LAB · EBOOK", "Dúvida · LAB na tela",
      "Olha o LAB. Tu escreve a ideia, ele cria o ebook em PDF bonito, com capa e textos de divulgação prontos. Aí tu sobe pra vender nas plataformas de infoproduto, sem aparecer.");
  if (/afiliad/.test(t))
    return scene("landing", "AFILIADO GANHA 30%", "Dúvida · afiliado",
      "Afiliado ganha trinta por cento por venda pelo próprio link. Tu divulga com vídeo igual esse, a pessoa entra pelo teu link e a comissão é tua. Vem no PV que eu te passo o link pra entrar.");
  if (/eu quero|manda.*link|quero testar|teste gratis/.test(t))
    return scene("landing", "TESTE GRÁTIS", "Dúvida · como testar",
      "Boa! Olha a tela: teste grátis liberado, sem cadastro pra ver a prévia. Vem no PV que eu te mando o link. Tu faz uma busca e cria uma prévia de site, sem cartão.");
  if (/quanto|preco|custa|valor|plano|assinatura/.test(t))
    return scene("landing", "PLANOS DA AURORA", "Dúvida · preço",
      "Mensal noventa e sete, trimestral cento e quarenta e sete, anual novecentos e noventa e sete e vitalício duzentos e noventa e sete. Mas testa grátis primeiro, vem no PV.");
  if (/golpe|confiavel|verdade|funciona mesmo/.test(t))
    return scene("landing", "TESTA ANTES DE DECIDIR", "Dúvida · confiança",
      "Justo perguntar. Tem teste grátis sem cadastro e sem cartão: tu vê funcionando antes de decidir. Sem promessa de ganho, resultado depende do teu trabalho.");
  if (/celular|telefone|computador|notebook|pc/.test(t))
    return scene("hunter", "FUNCIONA NO CELULAR", "Dúvida · celular",
      "Funciona no celular sim, olha a tela do Hunter aqui. Não precisa computador forte nem saber programar. É escolher nicho e cidade e abordar.");
  if (/aparecer|vergonha|rosto|live/.test(t))
    return scene("landing", "SEM APARECER", "Dúvida · aparecer",
      "Não precisa aparecer. É tudo por mensagem no WhatsApp e vídeo de tela, igual essa live aqui. Tu vende sem mostrar o rosto.");
  if (/curso|aula|aprender|ensina/.test(t))
    return scene("hunter", "CURSO COMPLETO DE BÔNUS", "Dúvida · curso",
      "Tem curso completo de bônus: sete módulos e vinte aulas. Plataforma, como vender, funil, tráfego pago, TikTok e escala. E aqui na live eu já tô te ensinando o passo a passo, fica aí.");
  if (/como funciona|o que e|explica|como faz|pra que serve/.test(t))
    return scene("hunter", "COMO A AURORA FUNCIONA", "Dúvida · explicação na tela",
      "Olha a tela que eu explico: o Hunter acha empresa sem site na tua cidade e mostra o telefone. O Studio cria a prévia do site com IA. Tu manda no WhatsApp, a empresa vê pronta e tu conversa pra fechar. É isso, sem programar e sem aparecer.");
  if (/^(oi|ola|boa noite|boa tarde|bom dia|eai|salve)\b/.test(t)) {
    if (Date.now() - lastGreet < 90000) return null;
    lastGreet = Date.now();
    return scene("hunter", "BEM-VINDO À LIVE", "Aula ao vivo",
      "Fala aí! Fica na live que eu tô mostrando como achar empresa sem site e vender a prévia. Comenta EU QUERO ou manda tua dúvida que eu mostro na tela.");
  }
  return null;
}

const CSS = `
*{box-sizing:border-box}
.lj-root{position:fixed;inset:0;background:#02040a;color:#fff;font-family:system-ui,Segoe UI,Arial,sans-serif;overflow:hidden;z-index:1}
.lj-stage{height:100dvh;transition:padding .4s;max-width:560px;margin:0 auto;display:flex;flex-direction:column;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:radial-gradient(120% 60% at 50% 0%,#123a6e 0%,#07142e 48%,#03081a 100%)}
.lj-stage.pad{padding-bottom:196px}
.lj-head{text-align:center;flex:none}
.lj-live{display:inline-block;background:#e11d48;font-weight:800;font-size:13px;padding:4px 14px;border-radius:99px;letter-spacing:.06em;animation:lj-pulse 1.6s infinite}
@keyframes lj-pulse{50%{opacity:.55}}
.lj-title{font-size:clamp(21px,6vw,30px);font-weight:900;line-height:1.12;margin:8px 0 2px;text-shadow:0 2px 18px rgba(34,211,238,.5)}
.lj-step{color:#7dd3fc;font-weight:700;font-size:15px;margin-bottom:8px}
.lj-main{flex:1;min-height:0;display:flex;gap:8px;align-items:stretch}
.lj-phone{flex:1;min-width:0;position:relative;border-radius:22px;overflow:hidden;border:3px solid #38bdf8;box-shadow:0 0 28px rgba(14,165,233,.45);background:#0b1530}
.lj-screen{position:absolute;left:0;top:0;width:100%;will-change:transform;animation:lj-pan 26s ease-in-out infinite alternate}
@keyframes lj-pan{from{transform:translateY(0) scale(1.04)}to{transform:translateY(-30%) scale(1.12)}}
.lj-real{position:absolute;top:8px;left:8px;background:rgba(0,0,0,.7);color:#67e8f9;font-weight:800;font-size:11px;padding:4px 10px;border-radius:99px;z-index:3}
.lj-cursor{position:absolute;width:32px;height:32px;border:3px solid #fff;border-radius:50%;background:rgba(34,211,238,.35);z-index:4;pointer-events:none;transition:left 1.1s ease,top 1.1s ease;box-shadow:0 0 16px #22d3ee}
.lj-cursor.tap{animation:lj-tap .55s ease}
@keyframes lj-tap{40%{transform:scale(.55);background:#fff}}
.lj-ripple{position:absolute;border:3px solid #67e8f9;border-radius:50%;z-index:4;pointer-events:none;animation:lj-rip .8s ease-out forwards}
@keyframes lj-rip{from{width:10px;height:10px;opacity:1}to{width:100px;height:100px;opacity:0}}
.lj-side{flex:none;width:31%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:6px}
.lj-jubi{width:100%;filter:drop-shadow(0 10px 22px rgba(34,211,238,.4));animation:lj-idle 2.6s ease-in-out infinite}
@keyframes lj-idle{50%{transform:translateY(-8px) rotate(-1.4deg)}}
.lj-jubi.talking{animation:lj-talk .26s ease-in-out infinite alternate}
@keyframes lj-talk{from{transform:translateY(0) rotate(-2deg)}to{transform:translateY(-11px) rotate(2deg) scale(1.04)}}
.lj-name{background:#0891b2;font-weight:900;padding:5px 16px;border-radius:99px;font-size:15px;box-shadow:0 0 18px #0891b2;white-space:nowrap}
.lj-comment{flex:none;background:#fff;color:#0f172a;border-radius:14px;padding:9px 13px;font-size:16px;margin-top:8px;box-shadow:0 10px 26px rgba(0,0,0,.6)}
.lj-comment b{color:#0891b2}
.lj-cap{flex:none;text-align:center;font-size:clamp(16px,4.6vw,21px);font-weight:800;line-height:1.3;background:rgba(0,0,0,.72);border-radius:16px;padding:12px 14px;margin-top:8px;min-height:4.4em;display:flex;align-items:center;justify-content:center}
.lj-cta{flex:none;text-align:center;font-weight:900;font-size:clamp(16px,4.8vw,22px);padding:12px 8px;margin-top:8px;border-radius:16px;background:linear-gradient(90deg,#0891b2,#7c3aed)}
.lj-barwrap{flex:none;height:5px;background:rgba(255,255,255,.15);border-radius:99px;margin-top:8px;overflow:hidden}
.lj-bar{height:100%;background:#facc15;width:0}
.lj-controls{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(12px + env(safe-area-inset-bottom));z-index:20;width:min(520px,94vw);background:rgba(11,21,48,.97);padding:14px;border-radius:18px;border:1px solid #2b4a6b;transition:opacity .5s;box-shadow:0 18px 44px rgba(0,0,0,.7)}
.lj-controls.hide{opacity:0;pointer-events:none}
.lj-controls .row{display:flex;gap:8px}
.lj-controls input{flex:1;min-width:0;font-size:17px;padding:13px;border-radius:12px;border:1px solid #2b4a6b;background:#050914;color:#fff}
.lj-controls button{font-size:16px;font-weight:800;padding:13px 15px;border-radius:12px;border:0;cursor:pointer;background:#16a34a;color:#fff}
.lj-controls button.alt{background:#312e81}.lj-controls button.warn{background:#7c2d12}
.lj-status{color:#fde68a;font-size:14px;text-align:center;margin-top:10px;line-height:1.35}
`;

export default function LiveJubileuPage() {
  const [user, setUser] = useState("");
  const [status, setStatus] = useState("Cola teu @, aperta INICIAR e compartilha esta tela na LIVE do TikTok 📱");
  const [controlsVisible, setControlsVisible] = useState(true);
  const [sceneNow, setSceneNow] = useState<Scene>(LESSON[1]);
  const [panKey, setPanKey] = useState(0);
  const [cap, setCap] = useState("Eu sou o JUBILEU 🎙️ Cola teu @ e aperta INICIAR: eu ensino a AURORA na tela e respondo os comentários sozinho.");
  const [comment, setComment] = useState<{ user: string; text: string } | null>(null);
  const [talking, setTalking] = useState(false);
  const [cursorPos, setCursorPos] = useState<[number, number]>([55, 45]);
  const [tapKey, setTapKey] = useState(0);
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);

  const startedRef = useRef(false);
  const replyingRef = useRef(false);
  const queueRef = useRef<[string, string, Answer][]>([]);
  const seenRef = useRef<Set<string>>(new Set());
  const idxRef = useRef(0);
  const capsRef = useRef<string[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);
  const demoRef = useRef(false);
  const demoNRef = useRef(0);
  const connRef = useRef({ room: "", cursor: "", ext: "", user: "" });

  function chunks(t: string) {
    const w = t.split(" ");
    const out: string[] = [];
    for (let i = 0; i < w.length; i += 7) out.push(w.slice(i, i + 7).join(" "));
    return out;
  }

  function showLesson() {
    const s = LESSON[idxRef.current];
    setSceneNow(s);
    setPanKey((k) => k + 1);
    capsRef.current = chunks(s.text);
    setCap(capsRef.current[0]);
    const audio = audioRef.current;
    if (!audio) return;
    audio.src = `/live-jubileu/audio/bloco${String(idxRef.current + 1).padStart(2, "0")}.mp3`;
    setTalking(true);
    audio.play().catch(() => setStatus("Toca na tela e aperta INICIAR de novo pra liberar o som 🔊"));
  }

  function nextReply() {
    const item = queueRef.current.shift();
    if (!item) {
      replyingRef.current = false;
      setComment(null);
      if (startedRef.current) showLessonResume();
      return;
    }
    replyingRef.current = true;
    audioRef.current?.pause();
    const [u, text, ans] = item;
    // Troca pra tela da dúvida e ensina mostrando.
    setSceneNow(ans.scene);
    setPanKey((k) => k + 1);
    setComment({ user: u, text });
    capsRef.current = chunks(ans.text);
    setCap(capsRef.current[0]);
    setTalking(true);
    const words = ans.text.split(" ").length;
    const started = Date.now();
    const estMs = Math.max(4000, (words / 2.6) * 1000);
    const capTimer = setInterval(() => {
      const p = Math.min(1, (Date.now() - started) / estMs);
      const c = capsRef.current[Math.min(capsRef.current.length - 1, Math.floor(p * capsRef.current.length))];
      if (c) setCap(c);
      if (barRef.current) barRef.current.style.width = `${p * 100}%`;
    }, 400);
    const utter = new SpeechSynthesisUtterance(u.split(/[._]/)[0] + ", " + ans.text);
    utter.lang = "pt-BR";
    utter.rate = 1.03;
    const voices = window.speechSynthesis.getVoices();
    const v =
      voices.find((x) => /pt[-_]BR/i.test(x.lang) && /male|mascul|antonio|daniel|ricardo/i.test(x.name)) ||
      voices.find((x) => /pt[-_]BR/i.test(x.lang));
    if (v) utter.voice = v;
    utter.onend = utter.onerror = () => {
      clearInterval(capTimer);
      setTimeout(nextReply, 600);
    };
    window.speechSynthesis.speak(utter);
  }

  function showLessonResume() {
    // Volta pra aula de onde parou (mesmo bloco, do começo dele).
    showLesson();
  }

  function onComment(u: string, text: string) {
    const key = u + "|" + text;
    if (seenRef.current.has(key)) return;
    seenRef.current.add(key);
    if (seenRef.current.size > 500) seenRef.current.clear();
    const a = answerFor(text);
    if (!a) return;
    queueRef.current.push([u, text, a]);
    if (queueRef.current.length > 3) queueRef.current.shift();
    if (!replyingRef.current) nextReply();
  }

  async function poll() {
    if (!startedRef.current) return;
    let delay = 3500;
    try {
      const c = connRef.current;
      const qs = demoRef.current
        ? `demo=1&n=${demoNRef.current++}`
        : `user=${encodeURIComponent(c.user)}&room=${encodeURIComponent(c.room)}&cursor=${encodeURIComponent(c.cursor)}&ext=${encodeURIComponent(c.ext)}`;
      const res = await fetch(`/api/live-jubileu?${qs}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (data) {
        if (data.room !== undefined) c.room = data.room || "";
        if (data.cursor !== undefined) c.cursor = data.cursor || "";
        if (data.ext !== undefined) c.ext = data.ext || "";
        if (data.msg) setStatus(data.msg);
        else if (data.error) { setStatus(data.error); delay = 8000; }
        else if (data.live) setStatus(`Lendo comentários de @${c.user} 💬 toca na tela pra mostrar os botões`);
        for (const cm of data.comments ?? []) onComment(cm.user, cm.text);
      }
    } catch {
      setStatus("Sem internet agora. A aula continua; tento de novo já já.");
      delay = 8000;
    }
    if (demoRef.current) delay = 14000;
    pollRef.current = setTimeout(poll, delay);
  }

  function scheduleHide() {
    if (hideRef.current) clearTimeout(hideRef.current);
    hideRef.current = setTimeout(() => setControlsVisible(false), 5000);
  }

  async function start(demo: boolean) {
    const u = user.trim();
    if (!demo && !u) { setStatus("Cola teu @ primeiro, mano"); return; }
    demoRef.current = demo;
    demoNRef.current = 0;
    connRef.current = { room: "", cursor: "", ext: "", user: u };
    seenRef.current.clear();
    startedRef.current = true;
    idxRef.current = 0;
    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } };
      wakeRef.current = (await nav.wakeLock?.request("screen")) ?? null;
    } catch {}
    window.speechSynthesis.getVoices();
    showLesson();
    setStatus(demo ? "DEMO: comentários de teste chegando, eu respondo mostrando na tela 🧪" : `Conectando nos comentários de ${u}... a aula já começou 🎙️`);
    if (pollRef.current) clearTimeout(pollRef.current);
    pollRef.current = setTimeout(poll, demo ? 3500 : 600);
    scheduleHide();
  }

  function stopAll() {
    startedRef.current = false;
    audioRef.current?.pause();
    window.speechSynthesis.cancel();
    queueRef.current = [];
    replyingRef.current = false;
    setTalking(false);
    setComment(null);
    setControlsVisible(true);
    if (pollRef.current) clearTimeout(pollRef.current);
    wakeRef.current?.release().catch(() => {});
    setStatus("Parado. Aperta INICIAR pra voltar.");
  }

  useEffect(() => {
    const spots: [number, number][] = [[58, 38], [35, 55], [66, 66], [45, 78], [60, 30], [30, 42]];
    let sp = 0;
    const timer = setInterval(() => {
      if (!startedRef.current) return;
      const [x, y] = spots[sp++ % spots.length];
      setCursorPos([x, y]);
      setTimeout(() => {
        setTapKey((k) => k + 1);
        const id = Date.now() + Math.random();
        setRipples((r) => [...r.slice(-3), { id, x, y }]);
        setTimeout(() => setRipples((r) => r.filter((rp) => rp.id !== id)), 850);
      }, 1150);
    }, 3400);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => () => {
    startedRef.current = false;
    if (pollRef.current) clearTimeout(pollRef.current);
    window.speechSynthesis?.cancel();
  }, []);

  return (
    <div className="lj-root" onClick={() => { if (startedRef.current) { setControlsVisible(true); scheduleHide(); } }}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className={`lj-stage${controlsVisible ? " pad" : ""}`}>
        <div className="lj-head">
          <span className="lj-live">● AO VIVO · AURORA AI</span>
          <div className="lj-title">{sceneNow.title}</div>
          <div className="lj-step">{sceneNow.step}</div>
        </div>
        <div className="lj-main">
          <div className="lj-phone">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={panKey} className="lj-screen" src={`/live-jubileu/assets/${sceneNow.img}.jpg`} alt="Tela real da AURORA" />
            <span className="lj-real">TELA REAL DA AURORA</span>
            <div key={tapKey} className="lj-cursor tap" style={{ left: `${cursorPos[0]}%`, top: `${cursorPos[1]}%` }} />
            {ripples.map((r) => (
              <div key={r.id} className="lj-ripple" style={{ left: `calc(${r.x}% - 5px)`, top: `calc(${r.y}% - 5px)` }} />
            ))}
          </div>
          <div className="lj-side">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={`lj-jubi${talking ? " talking" : ""}`} src="/live-jubileu/jubileu.png" alt="JUBILEU" />
            <div className="lj-name">JUBILEU 🎙️</div>
          </div>
        </div>
        {comment && <div className="lj-comment">💬 <b>{comment.user}</b> {comment.text}</div>}
        <div className="lj-cap">{cap}</div>
        <div className="lj-cta">Comenta EU QUERO ou vem no PV 🚀</div>
        <div className="lj-barwrap"><div className="lj-bar" ref={barRef} /></div>
      </div>

      <div className={`lj-controls${controlsVisible ? "" : " hide"}`} onClick={(e) => e.stopPropagation()}>
        <div className="row">
          <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="@teuusuario do TikTok" autoCapitalize="none" autoCorrect="off" />
          <button onClick={() => start(false)}>▶ INICIAR</button>
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="alt" style={{ flex: 1 }} onClick={() => start(true)}>🧪 DEMO</button>
          <button className="alt" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>⛶ Tela cheia</button>
          <button className="warn" onClick={stopAll}>⏹ Parar</button>
        </div>
        <div className="lj-status">{status}</div>
      </div>

      <audio
        ref={audioRef}
        preload="auto"
        onTimeUpdate={() => {
          const audio = audioRef.current;
          if (!audio?.duration || replyingRef.current) return;
          const p = audio.currentTime / audio.duration;
          if (barRef.current) barRef.current.style.width = `${p * 100}%`;
          const c = capsRef.current[Math.min(capsRef.current.length - 1, Math.floor(p * capsRef.current.length))];
          if (c) setCap(c);
        }}
        onEnded={() => {
          if (replyingRef.current || !startedRef.current) return;
          idxRef.current = (idxRef.current + 1) % LESSON.length;
          setTimeout(() => { if (startedRef.current && !replyingRef.current) showLesson(); }, 900);
        }}
      />
    </div>
  );
}
