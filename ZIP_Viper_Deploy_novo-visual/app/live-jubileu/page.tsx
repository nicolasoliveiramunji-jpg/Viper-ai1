"use client";
// /live-jubileu — palco público da live do JUBILEU, tudo pelo celular:
// tela real da AURORA mexendo + JUBILEU apresentando passo a passo +
// leitor de comentários (polling em /api/live-jubileu) respondendo
// sozinho. Nicolas abre o link, cola o @, aperta INICIAR e compartilha
// a tela na LIVE do TikTok. Sem login, sem PC, sem aparecer/falar.
import { useEffect, useRef, useState } from "react";

const LESSON: [string, string, string, string][] = [
  ["EMPRESA SEM SITE PERDE CLIENTE", "Passo 0 · por que vender site", "landing", "Na tua cidade tem empresa boa perdendo cliente todo dia. Não por falta de qualidade. Por falta de presença. Por isso eu recomendo a AURORA AI. Comenta EU QUERO ou vem no PV."],
  ["HUNTER ACHA A EMPRESA", "Passo 1 · achar empresa sem site", "hunter", "Olha a tela real do Hunter. Tu escolhe o nicho, escolhe a cidade, e ele procura empresas pra ti. Sem site e com telefone é a combinação perfeita. Posso ir pra próxima etapa, gente?"],
  ["SCORE MOSTRA QUEM ABORDAR", "Passo 2 · escolher a melhor", "hunter", "Cada empresa ganha um score de oportunidade. Tu salva o lead, copia o WhatsApp com um toque e já parte pra conversa. Quem entendeu manda EU QUERO no chat."],
  ["ABORDAGEM NO WHATSAPP", "Passo 3 · chamar no WhatsApp", "lead", "O Abordar com IA monta a mensagem pra ti, curta e com curiosidade. A empresa responde, e aí tu mostra a prévia pronta. Sem textão e sem parecer robô."],
  ["STUDIO CRIA A PRÉVIA", "Passo 4 · IA cria o site", "studio", "Isso aqui é o Studio. Nome, nicho, cidade e WhatsApp, e a IA monta a prévia do site. Em vez de convencer com conversa, tu mostra o site dela pronto."],
  ["CLIENTE VÊ E RESPONDE", "Passo 5 · fechar e registrar", "central", "Exemplo, sem promessa: a empresa vê a prévia, gosta, pergunta o preço. Tu combina a entrega e registra a venda na Central. Resultado depende do teu trabalho."],
  ["CARDÁPIO DIGITAL TAMBÉM", "Extra · cardápio com QR Code", "studio", "Pra restaurante tem cardápio digital: QR Code na mesa, pedido direto no WhatsApp da empresa. Mudou o preço, edita e o link continua o mesmo."],
  ["LAB CRIA EBOOK PRA VENDER", "Extra · AURORA LAB", "lab", "O AURORA LAB cria ebook em PDF bonito, com capa e textos de divulgação, pronto pra subir e vender sem aparecer."],
  ["TESTE GRÁTIS SEM CADASTRO", "Testa antes de decidir", "landing", "Faz o teste grátis: uma prévia de site sem cadastro e sem cartão. Não precisa saber programar, a IA monta e tu só ajusta."],
  ["AFILIADO GANHA 30%", "Divulga e ganha comissão", "landing", "Afiliado ganha trinta por cento por venda pelo próprio link, e quem entra recebe o curso completo de bônus: sete módulos e vinte aulas."],
  ["ROTINA, MISSÕES E RANKING", "Todo dia sabendo o que fazer", "central", "Missões diárias, ranking de quem mais vendeu no mês e a Central pra registrar cada venda. Constância ganha de talento parado."],
  ["ÚLTIMA CHAMADA · EU QUERO", "Vou repetir pra quem chegou agora", "landing", "Não precisa aparecer, não precisa programar e funciona no celular. Comenta EU QUERO ou vem no PV que eu te mando o teste grátis. Bora trabalhar, pessoal!"],
];

function norm(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

let lastGreet = 0;
function replyFor(raw: string): string | null {
  const t = norm(raw);
  if (/afiliad/.test(t)) return "Afiliado ganha trinta por cento por venda pelo próprio link. Vem no PV que eu te passo o link pra entrar.";
  if (/eu quero|manda.*link|quero testar|teste gratis/.test(t)) return "Boa! Vem no PV que eu te mando o teste grátis. Tu cria uma prévia de site sem cadastro e sem cartão.";
  if (/quanto|preco|custa|valor/.test(t)) return "Mensal noventa e sete, trimestral cento e quarenta e sete, anual novecentos e noventa e sete e vitalício duzentos e noventa e sete. Mas testa grátis primeiro, vem no PV.";
  if (/golpe|confiavel|verdade/.test(t)) return "Justo perguntar. Tem teste grátis sem cadastro e sem cartão: tu vê funcionando antes de decidir. Sem promessa de ganho, resultado depende do teu trabalho.";
  if (/celular|telefone|computador/.test(t)) return "Funciona no celular sim. Não precisa computador forte nem saber programar.";
  if (/aparecer|vergonha|rosto/.test(t)) return "Não precisa aparecer. É tudo por mensagem no WhatsApp e vídeo de tela, igual essa live aqui.";
  if (/curso|aula/.test(t)) return "Tem curso completo de bônus: sete módulos e vinte aulas, de vender, funil, tráfego pago e TikTok.";
  if (/ebook|lab/.test(t)) return "O AURORA LAB cria ebook em PDF com capa e textos de divulgação, pronto pra subir e vender.";
  if (/cardapio|restaurante|pizzaria|lanchonete/.test(t)) return "Pra restaurante tem cardápio digital com QR Code, e o pedido cai direto no WhatsApp da empresa.";
  if (/como funciona|o que e|explica|como faz/.test(t)) return "A AURORA acha empresa sem site na tua cidade, mostra o telefone, pontua a oportunidade e cria a prévia do site com IA. Tu só manda no WhatsApp e conversa.";
  if (/^(oi|ola|boa noite|boa tarde|bom dia|eai|salve)\b/.test(t)) {
    if (Date.now() - lastGreet < 90000) return null;
    lastGreet = Date.now();
    return "Fala aí! Fica na live que eu tô mostrando como achar empresa sem site e vender a prévia. Comenta EU QUERO.";
  }
  return null;
}

const CSS = `
.lj-root{position:fixed;inset:0;background:#02040a;color:#fff;font-family:system-ui,Segoe UI,Arial,sans-serif;overflow:hidden;z-index:1}
.lj-wrap{display:flex;flex-direction:column;align-items:center;height:100dvh}
.lj-stage{position:relative;width:min(56.25dvh,100vw);aspect-ratio:9/16;max-height:100dvh;overflow:hidden;background:radial-gradient(120% 70% at 50% 0%,#123a6e 0%,#07142e 45%,#03081a 100%)}
.lj-glow{position:absolute;inset:-20%;background:radial-gradient(40% 30% at 20% 15%,rgba(34,211,238,.33),transparent),radial-gradient(40% 30% at 85% 30%,rgba(168,85,247,.33),transparent);animation:lj-drift 9s ease-in-out infinite alternate}
@keyframes lj-drift{to{transform:translate(4%,3%) scale(1.08)}}
.lj-top{position:absolute;top:0;left:0;right:0;padding:3.2% 4% 0;text-align:center;z-index:5}
.lj-live{display:inline-block;background:#e11d48;font-weight:800;font-size:clamp(11px,2.2dvh,17px);padding:.35em .8em;border-radius:99px;letter-spacing:.08em;animation:lj-pulse 1.6s infinite}
@keyframes lj-pulse{50%{opacity:.55}}
.lj-title{font-size:clamp(19px,4.4dvh,36px);font-weight:900;line-height:1.08;margin:.35em 0 .1em;text-shadow:0 2px 18px rgba(34,211,238,.53)}
.lj-step{color:#7dd3fc;font-weight:700;font-size:clamp(12px,2.4dvh,19px)}
.lj-phone{position:absolute;left:6%;right:26%;top:21%;bottom:24%;border-radius:26px;overflow:hidden;border:3px solid #38bdf8;box-shadow:0 0 34px rgba(14,165,233,.47),0 18px 40px rgba(0,0,0,.8);background:#0b1530;z-index:2}
.lj-screen{position:absolute;left:0;top:0;width:100%;will-change:transform}
.lj-screen.pan{animation:lj-pan var(--dur,40s) ease-in-out infinite alternate}
@keyframes lj-pan{from{transform:translateY(0) scale(1.06)}to{transform:translateY(-32%) scale(1.14)}}
.lj-real{position:absolute;top:10px;left:10px;background:rgba(0,0,0,.67);color:#67e8f9;font-weight:800;font-size:clamp(10px,1.9dvh,15px);padding:.3em .7em;border-radius:99px;z-index:3}
.lj-cursor{position:absolute;width:34px;height:34px;border:3px solid #fff;border-radius:50%;background:rgba(34,211,238,.33);z-index:4;pointer-events:none;transition:left 1.1s ease,top 1.1s ease;box-shadow:0 0 16px #22d3ee}
.lj-cursor.tap{animation:lj-tap .55s ease}
@keyframes lj-tap{40%{transform:scale(.55);background:#fff}}
.lj-ripple{position:absolute;border:3px solid #67e8f9;border-radius:50%;z-index:4;pointer-events:none;animation:lj-rip .8s ease-out forwards}
@keyframes lj-rip{from{width:10px;height:10px;opacity:1}to{width:110px;height:110px;opacity:0}}
.lj-jubi{position:absolute;right:-2%;bottom:15%;width:42%;z-index:6;filter:drop-shadow(0 10px 22px rgba(34,211,238,.4));animation:lj-idle 2.6s ease-in-out infinite}
@keyframes lj-idle{50%{transform:translateY(-10px) rotate(-1.4deg)}}
.lj-jubi.talking{animation:lj-talk .26s ease-in-out infinite alternate}
@keyframes lj-talk{from{transform:translateY(0) rotate(-2deg) scale(1)}to{transform:translateY(-13px) rotate(2deg) scale(1.045)}}
.lj-name{position:absolute;right:4%;bottom:12.5%;z-index:6;background:#0891b2;font-weight:900;padding:.3em .9em;border-radius:99px;font-size:clamp(13px,2.6dvh,21px);box-shadow:0 0 18px #0891b2}
.lj-cap{position:absolute;left:4%;right:4%;bottom:6.2%;z-index:7;text-align:center;font-size:clamp(16px,3.4dvh,28px);font-weight:800;line-height:1.25;background:rgba(0,0,0,.72);border-radius:16px;padding:.55em .7em;min-height:2.6em}
.lj-comment{position:absolute;left:4%;right:4%;top:15.5%;z-index:8;background:#fff;color:#0f172a;border-radius:16px;padding:.6em .8em;font-size:clamp(14px,2.8dvh,22px);box-shadow:0 12px 30px rgba(0,0,0,.67)}
.lj-comment b{color:#0891b2}
.lj-cta{position:absolute;left:0;right:0;bottom:0;z-index:7;text-align:center;font-weight:900;font-size:clamp(15px,3.2dvh,26px);padding:.5em;background:linear-gradient(90deg,#0891b2,#7c3aed)}
.lj-bar{position:absolute;left:0;bottom:0;height:5px;background:#facc15;z-index:9;width:0}
.lj-controls{position:fixed;top:calc(10px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:20;display:flex;flex-wrap:wrap;justify-content:center;gap:8px;background:rgba(11,21,48,.93);padding:10px;border-radius:16px;border:1px solid #224455;transition:opacity .5s;max-width:96vw}
.lj-controls.hide{opacity:0;pointer-events:none}
.lj-controls input{font-size:17px;padding:11px;border-radius:11px;border:1px solid #224455;background:#050914;color:#fff;width:min(230px,52vw)}
.lj-controls button{font-size:17px;font-weight:800;padding:11px 16px;border-radius:11px;border:0;cursor:pointer;background:#16a34a;color:#fff}
.lj-controls button.alt{background:#312e81}.lj-controls button.warn{background:#7c2d12}
.lj-status{position:fixed;bottom:calc(10px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);z-index:20;color:#fde68a;background:rgba(0,0,0,.8);padding:6px 14px;border-radius:99px;font-size:14px;max-width:96vw;text-align:center;transition:opacity .5s}
.lj-status.hide{opacity:0;pointer-events:none}
`;

export default function LiveJubileuPage() {
  const [user, setUser] = useState("");
  const [status, setStatus] = useState(
    "Cola teu @, aperta INICIAR e compartilha esta tela na LIVE do TikTok 📱"
  );
  const [controlsVisible, setControlsVisible] = useState(true);
  const [title, setTitle] = useState("EMPRESA SEM SITE\nPERDE CLIENTE");
  const [step, setStep] = useState("Aula ao vivo com o JUBILEU");
  const [screen, setScreen] = useState("landing");
  const [panKey, setPanKey] = useState(0);
  const [cap, setCap] = useState(
    "Cola teu @ ali em cima e aperta INICIAR, mano. Eu apresento a AURORA e respondo os comentários sozinho."
  );
  const [comment, setComment] = useState<{ user: string; text: string } | null>(null);
  const [talking, setTalking] = useState(false);
  const [cursorPos, setCursorPos] = useState<[number, number]>([55, 45]);
  const [tapKey, setTapKey] = useState(0);
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);

  const startedRef = useRef(false);
  const replyingRef = useRef(false);
  const queueRef = useRef<[string, string, string][]>([]);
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
    const [t, s, img, text] = LESSON[idxRef.current];
    setTitle(t.replace(" ", "\n"));
    setStep(s);
    setScreen(img);
    setPanKey((k) => k + 1);
    capsRef.current = chunks(text);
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
      if (startedRef.current && audioRef.current?.paused) {
        audioRef.current.play().catch(() => {});
      }
      return;
    }
    replyingRef.current = true;
    audioRef.current?.pause();
    const [u, text, answer] = item;
    setComment({ user: u, text });
    setCap(answer);
    setTalking(true);
    const utter = new SpeechSynthesisUtterance(u.split(/[._]/)[0] + ", " + answer);
    utter.lang = "pt-BR";
    utter.rate = 1.03;
    const voices = window.speechSynthesis.getVoices();
    const v =
      voices.find((x) => /pt[-_]BR/i.test(x.lang) && /male|mascul|antonio|daniel|ricardo/i.test(x.name)) ||
      voices.find((x) => /pt[-_]BR/i.test(x.lang));
    if (v) utter.voice = v;
    utter.onend = utter.onerror = () => setTimeout(nextReply, 500);
    window.speechSynthesis.speak(utter);
  }

  function onComment(u: string, text: string) {
    const key = u + "|" + text;
    if (seenRef.current.has(key)) return;
    seenRef.current.add(key);
    if (seenRef.current.size > 500) seenRef.current.clear();
    const r = replyFor(text);
    if (!r) return;
    queueRef.current.push([u, text, r]);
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
        else if (data.error) {
          setStatus(data.error);
          delay = 8000;
        } else if (data.live) setStatus(`Lendo comentários de @${c.user} 💬 toca na tela pra mostrar os botões`);
        for (const cm of data.comments ?? []) onComment(cm.user, cm.text);
      }
    } catch {
      setStatus("Sem internet agora. A aula continua; tento de novo já já.");
      delay = 8000;
    }
    if (demoRef.current) delay = 9000;
    pollRef.current = setTimeout(poll, delay);
  }

  function scheduleHide() {
    if (hideRef.current) clearTimeout(hideRef.current);
    hideRef.current = setTimeout(() => setControlsVisible(false), 5000);
  }

  async function start(demo: boolean) {
    const u = user.trim();
    if (!demo && !u) {
      setStatus("Cola teu @ primeiro, mano");
      return;
    }
    demoRef.current = demo;
    demoNRef.current = 0;
    connRef.current = { room: "", cursor: "", ext: "", user: u };
    seenRef.current.clear();
    startedRef.current = true;
    idxRef.current = 0;
    // Mantém a tela acesa durante a live (se o celular deixar).
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> };
      };
      wakeRef.current = (await nav.wakeLock?.request("screen")) ?? null;
    } catch {}
    window.speechSynthesis.getVoices();
    showLesson();
    setStatus(
      demo
        ? "DEMO: comentários de teste chegando, eu respondo sozinho 🧪"
        : `Conectando nos comentários de ${u}... a aula já começou 🎙️`
    );
    if (pollRef.current) clearTimeout(pollRef.current);
    pollRef.current = setTimeout(poll, demo ? 4000 : 600);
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

  // Cursor tocando na tela real da AURORA.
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

  useEffect(() => {
    return () => {
      startedRef.current = false;
      if (pollRef.current) clearTimeout(pollRef.current);
      window.speechSynthesis?.cancel();
    };
  }, []);

  return (
    <div
      className="lj-root"
      onClick={() => {
        if (startedRef.current) {
          setControlsVisible(true);
          scheduleHide();
        }
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="lj-wrap">
        <div className="lj-stage">
          <div className="lj-glow" />
          <div className="lj-top">
            <span className="lj-live">● AO VIVO · AURORA AI</span>
            <div className="lj-title">
              {title.split("\n").map((line, i) => (
                <span key={i}>
                  {line}
                  {i === 0 ? <br /> : null}
                </span>
              ))}
            </div>
            <div className="lj-step">{step}</div>
          </div>
          {comment && (
            <div className="lj-comment">
              💬 <b>{comment.user}</b> {comment.text}
            </div>
          )}
          <div className="lj-phone">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={panKey}
              className="lj-screen pan"
              src={`/live-jubileu/assets/${screen}.jpg`}
              alt="Tela real da AURORA"
              style={{ ["--dur" as string]: `${34 + idxRef.current * 2}s` }}
            />
            <span className="lj-real">TELA REAL DA AURORA</span>
            <div
              key={tapKey}
              className="lj-cursor tap"
              style={{ left: `${cursorPos[0]}%`, top: `${cursorPos[1]}%` }}
            />
            {ripples.map((r) => (
              <div
                key={r.id}
                className="lj-ripple"
                style={{ left: `calc(${r.x}% - 5px)`, top: `calc(${r.y}% - 5px)` }}
              />
            ))}
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={`lj-jubi${talking ? " talking" : ""}`}
            src="/live-jubileu/jubileu.png"
            alt="JUBILEU"
          />
          <div className="lj-name">JUBILEU 🎙️</div>
          <div className="lj-cap">{cap}</div>
          <div className="lj-cta">Comenta EU QUERO ou vem no PV 🚀</div>
          <div className="lj-bar" ref={barRef} />
        </div>
      </div>

      <div className={`lj-controls${controlsVisible ? "" : " hide"}`} onClick={(e) => e.stopPropagation()}>
        <input
          value={user}
          onChange={(e) => setUser(e.target.value)}
          placeholder="@teuusuario do TikTok"
          autoCapitalize="none"
          autoCorrect="off"
        />
        <button onClick={() => start(false)}>▶ INICIAR</button>
        <button className="alt" onClick={() => start(true)}>🧪 DEMO</button>
        <button
          className="alt"
          onClick={() => {
            document.documentElement.requestFullscreen?.().catch(() => {});
          }}
        >
          ⛶
        </button>
        <button className="warn" onClick={stopAll}>⏹</button>
      </div>
      <div className={`lj-status${controlsVisible ? "" : " hide"}`}>{status}</div>

      <audio
        ref={audioRef}
        preload="auto"
        onTimeUpdate={() => {
          const audio = audioRef.current;
          if (!audio?.duration) return;
          const p = audio.currentTime / audio.duration;
          if (barRef.current) barRef.current.style.width = `${p * 100}%`;
          const c = capsRef.current[Math.min(capsRef.current.length - 1, Math.floor(p * capsRef.current.length))];
          if (c && !replyingRef.current) setCap(c);
        }}
        onEnded={() => {
          if (replyingRef.current || !startedRef.current) return;
          idxRef.current = (idxRef.current + 1) % LESSON.length;
          setTimeout(() => {
            if (startedRef.current && !replyingRef.current) showLesson();
          }, 900);
        }}
      />
    </div>
  );
}
