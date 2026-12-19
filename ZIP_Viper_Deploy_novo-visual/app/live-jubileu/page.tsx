"use client";
// /live-jubileu v4 — palco profissional: janela estilo Chrome aberta com a
// AURORA REAL rolando em sincronia com a fala, JUBILEU em destaque perguntando
// "Posso ir pra próxima etapa?" entre cenas (pedestal, equalizador,
// balão de fala), vinhetas entre blocos e loop embaralhado: nunca repete
// cena, frase, CTA ou vinheta seguidos. Auto-inicia (padrão @dvmacedo3661),
// lê comentários públicos e responde mostrando a tela da dúvida.
import { useEffect, useRef, useState } from "react";

type Scene = { title: string; step: string; img: string; text: string };
const LESSON: Scene[] = [
 {
  "title": "EMPRESA SEM SITE PERDE CLIENTE",
  "step": "Por que vender site",
  "img": "landing",
  "text": "Boa noite, pessoal. Se tu chegou agora, fica aqui comigo. Na tua cidade tem empresa boa perdendo cliente todo dia. Não por falta de qualidade. Por falta de presença. O cliente pesquisa no celular, não encontra site, não acha o WhatsApp, e compra do concorrente. Por isso eu recomendo a AURORA AI. Ela encontra a empresa, pontua a oportunidade e cria a prévia do site com inteligência artificial. Tu só manda no WhatsApp e conversa. Sem aparecer, sem live mostrando o rosto e sem saber programar. Comenta EU QUERO ou vem no PV que eu te mando o teste grátis."
 },
 {
  "title": "HUNTER ACHA A EMPRESA",
  "step": "Passo 1 · prospectar",
  "img": "hunter",
  "text": "Olha a tela real da AURORA. Isso aqui é o Hunter. Tu escolhe o nicho, escolhe a cidade, e ele procura empresas pra ti. Barbearia, restaurante, academia, salão, pet shop, o que tu quiser vender. Ele já mostra quem tem telefone, quem tem Instagram e quem ainda não tem site. Repara: sem site e com telefone é a combinação perfeita, porque tu consegue chamar a empresa direto no WhatsApp. Nada de ficar horas pesquisando no mapa. A AURORA organiza a lista e tu só escolhe quem abordar primeiro. Quer ver na tua cidade? Comenta EU QUERO ou vem no PV."
 },
 {
  "title": "SCORE MOSTRA QUEM ABORDAR",
  "step": "Passo 2 · escolher a melhor",
  "img": "hunter",
  "text": "Cada empresa ganha um score, uma pontuação de oportunidade. Quanto maior, melhor pra abordar. Empresa sem site, com telefone e com avaliação boa sobe no ranking. Aí tu não perde tempo chutando quem chamar. Tu salva o lead, copia o WhatsApp com um toque e já parte pra conversa. Olha o botão de copiar aqui na tela real. É isso que os alunos fazem todo dia: abrir o Hunter, pegar as melhores empresas e abordar. Simples, direto e sem enrolação. Se tu quer fazer igual, comenta EU QUERO ou vem no PV que eu te mostro o caminho."
 },
 {
  "title": "ABORDAGEM NO WHATSAPP",
  "step": "Passo 3 · chamar no WhatsApp",
  "img": "lead",
  "text": "Agora a parte que muita gente trava: o que falar no WhatsApp. A AURORA tem o Abordar com IA, que monta a mensagem pra ti. Curta, com curiosidade, sem textão e sem parecer robô. Olha esse exemplo de conversa na tela. A gente chama, a empresa responde perguntando o que seria, e aí tu mostra a prévia pronta. Repara que ninguém promete milagre. É só mostrar o trabalho pronto e deixar o cliente decidir. Quem responde, tu continua a conversa. Quem não responde, tu parte pra próxima empresa da lista. Comenta EU QUERO ou vem no PV."
 },
 {
  "title": "STUDIO CRIA A PRÉVIA",
  "step": "Passo 4 · IA cria o site",
  "img": "studio",
  "text": "Isso aqui é o Studio, onde a inteligência artificial cria o site. Tu coloca o nome da empresa, o nicho, a cidade e o WhatsApp, e a AURORA monta a prévia. Olha a prévia ao vivo rolando na tela real. Tem capa, serviços, sobre, avaliações e botão de WhatsApp. Tu pode trocar foto, texto e cor antes de mandar. A ideia é simples: em vez de tentar convencer a empresa com conversa, tu mostra o site dela pronto. A pessoa vê, gosta e pergunta o preço. Quer criar uma prévia assim? Comenta EU QUERO ou vem no PV."
 },
 {
  "title": "CLIENTE VÊ E RESPONDE",
  "step": "Passo 5 · fechar e registrar",
  "img": "central",
  "text": "Olha esse exemplo de fechamento, e presta atenção: é um exemplo, não é promessa de ganho. A empresa recebe a prévia, responde que ficou top e pergunta quanto fica. Tu passa o valor, combina a entrega e registra a venda na Central, só com cliente, valor e data. O resultado depende do teu trabalho, de quantas empresas tu aborda e de como tu conversa. A AURORA acelera a parte chata, que é achar a empresa e criar o site. O resto é contigo. Se tu quer começar do jeito certo, comenta EU QUERO ou vem no PV."
 },
 {
  "title": "CARDÁPIO DIGITAL TAMBÉM",
  "step": "Extra · cardápio com QR Code",
  "img": "studio",
  "text": "E não é só site, não. A AURORA também faz cardápio digital pra restaurante, lanchonete, pizzaria, açaí e muito mais. O cliente abre pelo QR Code na mesa, vê os itens com foto e preço, monta o pedido e manda pro WhatsApp da empresa. Pra quem vende comida, isso vale muito, porque cardápio em papel ninguém atualiza. Mudou o preço, tu edita e o link continua o mesmo. É mais um serviço pra tu oferecer na mesma conversa. Empresa sem site tu oferece site. Restaurante tu oferece cardápio. Comenta EU QUERO ou vem no PV."
 },
 {
  "title": "LAB CRIA EBOOK PRA VENDER",
  "step": "Extra · AURORA LAB",
  "img": "lab",
  "text": "Isso aqui é o AURORA LAB, a parte de infoproduto. Com ele tu cria ebook de verdade, em PDF bonito, com capa, capítulos e imagens, pronto pra subir e divulgar. Olha a tela real do LAB aqui. Tu escolhe o tema, o público e a promessa honesta, e a inteligência artificial monta a estrutura. Depois tu baixa o PDF, a capa e os textos de divulgação. É outro caminho pra vender sem aparecer. Um dia tu vende site pra empresa, no outro tu divulga teu ebook. Quer conhecer o LAB? Comenta EU QUERO ou vem no PV."
 },
 {
  "title": "TESTE GRÁTIS SEM CADASTRO",
  "step": "Testa antes de decidir",
  "img": "landing",
  "text": "Se tu ainda tá só assistindo, faz o teste grátis. Olha a página real aqui na tela. Tu entra, coloca o nome de uma empresa, o nicho e a cidade, e vê uma prévia de site sendo criada, sem precisar se cadastrar e sem cartão. É pra tu sentir como funciona antes de qualquer decisão. Muita gente trava porque acha que precisa saber programar. Não precisa. A inteligência artificial monta e tu só ajusta. Testa aí e depois me conta no chat o que tu achou. Pra receber o link, comenta EU QUERO ou vem no PV."
 },
 {
  "title": "AFILIADO GANHA 30%",
  "step": "Divulga e ganha comissão",
  "img": "landing",
  "text": "Agora presta atenção quem quer divulgar. A AURORA tem programa de afiliados com trinta por cento de comissão por venda feita pelo teu link. Tu entra por um link só, pega os teus links de afiliado lá dentro e divulga do teu jeito: vídeo curto, status, grupo, onde tu quiser. E quem entra ainda recebe o curso completo de bônus, com sete módulos e vinte aulas, ensinando a vender, fazer funil e postar no TikTok. Sem promessa de dinheiro fácil. Quem trabalha, divulga e ajuda gente de verdade, colhe resultado. Comenta EU QUERO ou vem no PV."
 },
 {
  "title": "ROTINA, MISSÕES E RANKING",
  "step": "Todo dia sabendo o que fazer",
  "img": "central",
  "text": "A AURORA não é só ferramenta, ela te empurra pra trabalhar. Tem missões diárias pra tu prospectar, abordar empresas e postar divulgação. Tem ranking mostrando quem mais vendeu no mês. E tem a Central pra registrar cada venda e ver quanto tu faturou. Olha a tela real aqui. A ideia é tu abrir a plataforma todo dia sabendo exatamente o que fazer: achar empresa, mandar prévia, conversar e registrar. Sem ficar perdido, sem depender de motivação. Constância ganha de talento parado. Quer entrar nessa rotina? Comenta EU QUERO ou vem no PV."
 },
 {
  "title": "ÚLTIMA CHAMADA · EU QUERO",
  "step": "Pra quem chegou agora",
  "img": "landing",
  "text": "Pra fechar esse ciclo da live, responde as dúvidas mais comuns. Precisa aparecer? Não. Precisa saber programar? Não. Precisa de computador forte? Não, funciona no celular. E se a empresa já tiver Instagram? Instagram não é site, e é exatamente aí que tu mostra a diferença com a prévia pronta. Eu vou repetir a demonstração do começo pra quem acabou de chegar. Enquanto isso, comenta EU QUERO aqui no chat ou vem no PV que eu te mando o teste grátis e o caminho pra começar hoje. Bora trabalhar, pessoal."
 }
];

// Vinhetas faladas entre blocos (rodízio embaralhado, sem repetir seguida).
const HOOKS = [
  "Posso ir pra próxima etapa, gente?",
  "Bora pra próxima etapa ou alguém quer perguntar algo?",
  "Posso avançar, pessoal? Manda tua dúvida no chat.",
  "Próxima etapa, posso ir? Fica aí comigo.",
  "Quem chegou agora, posso seguir pra próxima parte?",
  "Posso ir pra próxima etapa? Essa é a que vende.",
  "Bora continuar, gente? Pergunta no chat se travar.",
  "Posso mostrar a próxima tela, pessoal?",
  "Seguimos pra próxima etapa? Anota aí.",
  "Posso ir, gente? Olha a tela comigo.",
  "Próxima parte, posso avançar? Manda EU QUERO no chat.",
  "Bora pra próxima, pessoal? Sem aparecer e sem programar.",
  "Posso ir pra próxima etapa? É rapidinho.",
  "Continuo, gente? Essa parte faz diferença.",
];

// CTAs em rodízio (um por cena, nunca o mesmo seguido).
const CTAS = [
  "Comenta EU QUERO ou vem no PV 🚀",
  "Quer o teste grátis? Comenta EU QUERO ✨",
  "Vem no PV que eu te mando o link 📩",
  "Comenta EU QUERO pra ver na tua cidade 🔎",
  "Teste grátis sem cadastro · comenta EU QUERO 🎁",
  "Afiliado ganha 30% · vem no PV 💸",
];

// Letreiro inferior com frases variadas.
const TICKER = [
  "AURORA AI · Hunter acha a empresa",
  "Studio cria a prévia do site com IA",
  "Copiar WhatsApp com um toque",
  "Cardápio digital com QR Code",
  "AURORA LAB · ebook em PDF pra vender",
  "Curso completo de bônus · 7 módulos, 20 aulas",
  "Teste grátis sem cadastro e sem cartão",
  "Afiliado ganha 30% por venda",
  "Sem aparecer · sem saber programar",
  "Missões diárias e ranking do mês",
];

const BROWSER: Record<string, { tab: string; url: string; scroll: number; scale?: number }> = {
  landing: { tab: "AURORA AI", url: "aurora-ai-app.vercel.app", scroll: 0.18 },
  hunter: { tab: "Hunter · AURORA", url: "aurora-ai-app.vercel.app/hunter", scroll: 0.24 },
  lead: { tab: "Leads · AURORA", url: "aurora-ai-app.vercel.app/leads", scroll: 0.24 },
  studio: { tab: "Studio · AURORA", url: "aurora-ai-app.vercel.app/studio", scroll: 0.24 },
  central: { tab: "Central · AURORA", url: "aurora-ai-app.vercel.app/central", scroll: 0.12, scale: 1.3 },
  lab: { tab: "AURORA LAB", url: "aurora-ai-app.vercel.app/infoproduto", scroll: 0.26 },
};

function norm(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Embaralha evitando repetir o item anterior e imagens iguais seguidas.
function shuffledBag(n: number, avoidFirst: number, imgOf?: (i: number) => string): number[] {
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  if (idx[0] === avoidFirst && n > 1) [idx[0], idx[1]] = [idx[1], idx[0]];
  if (imgOf) {
    for (let i = 1; i < idx.length; i++) {
      if (imgOf(idx[i]) === imgOf(idx[i - 1])) {
        const k = idx.findIndex((v, p) => p > i && imgOf(v) !== imgOf(idx[i - 1]));
        if (k > i) [idx[i], idx[k]] = [idx[k], idx[i]];
      }
    }
  }
  return idx;
}

type Answer = { text: string; scene: Scene };
function scene(img: string, title: string, step: string, text: string): Answer {
  return { text, scene: { img, title, step, text } };
}
let lastGreet = 0;
let greetTurn = 0;
let wantTurn = 0;
const GREETS = [
  "Fala aí! Fica na live que eu tô mostrando como achar empresa sem site e vender a prévia. Comenta EU QUERO ou manda tua dúvida que eu mostro na tela.",
  "Opa, bem-vindo! Tô ensinando a AURORA na tela, passo a passo. Manda tua dúvida no chat que eu respondo mostrando.",
  "Salve! Chegou na hora boa: aula ao vivo de como prospectar e vender site sem aparecer. Fica aí comigo.",
];
const WANTS = [
  "Boa! Olha a tela: teste grátis liberado, sem cadastro pra ver a prévia. Vem no PV que eu te mando o link. Tu faz uma busca e cria uma prévia de site, sem cartão.",
  "Fechado! Vem no PV que eu te passo o teste grátis. Sem cadastro pra prévia e sem cartão, tu vê funcionando antes de decidir.",
  "Isso aí! No PV eu te mando o link do teste. Uma busca no Hunter e uma prévia de site pra tu sentir como é.",
];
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
      "Olha a Central. A empresa viu a prévia, gostou, tu combina o valor e a entrega, recebe e registra a venda aqui: cliente, valor e data. Site básico o pessoal costuma cobrar de cinquenta a cem reais, completo vale mais. Sem promessa, depende do teu trabalho.");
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
    return scene("landing", "TESTE GRÁTIS", "Dúvida · como testar", WANTS[wantTurn++ % WANTS.length]);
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
    return scene("hunter", "BEM-VINDO À LIVE", "Aula ao vivo", GREETS[greetTurn++ % GREETS.length]);
  }
  return null;
}

const CSS = `
*{box-sizing:border-box}
.lj-root{position:fixed;inset:0;background:#02040c;color:#fff;font-family:system-ui,Segoe UI,Arial,sans-serif;overflow:hidden;z-index:1}
.lj-bg{position:absolute;inset:0;background:radial-gradient(130% 55% at 50% -5%,#17457f 0%,#0a1f45 42%,#03081c 78%)}
.lj-ribbon{position:absolute;left:-30%;width:160%;height:34vh;border-radius:50%;filter:blur(46px);opacity:.55;pointer-events:none}
.lj-r1{top:-8vh;background:linear-gradient(90deg,transparent,#06b6d4,#3b82f6,transparent);animation:lj-wave 11s ease-in-out infinite alternate}
.lj-r2{top:6vh;background:linear-gradient(90deg,transparent,#7c3aed,#06b6d4,transparent);animation:lj-wave 14s ease-in-out infinite alternate-reverse}
.lj-r3{bottom:-14vh;background:linear-gradient(90deg,transparent,#0ea5e9,#8b5cf6,transparent);animation:lj-wave 17s ease-in-out infinite alternate}
@keyframes lj-wave{from{transform:translateX(-4%) rotate(-4deg)}to{transform:translateX(4%) rotate(3deg)}}
.lj-stars{position:absolute;inset:0;background-image:radial-gradient(1.6px 1.6px at 12% 18%,#fff9,transparent),radial-gradient(1.2px 1.2px at 82% 12%,#fff8,transparent),radial-gradient(1.8px 1.8px at 64% 30%,#a5f3fc99,transparent),radial-gradient(1.2px 1.2px at 28% 42%,#fff7,transparent),radial-gradient(1.5px 1.5px at 92% 48%,#c4b5fd99,transparent),radial-gradient(1.2px 1.2px at 6% 62%,#fff6,transparent),radial-gradient(1.6px 1.6px at 74% 72%,#67e8f988,transparent),radial-gradient(1.2px 1.2px at 40% 84%,#fff6,transparent);animation:lj-twinkle 3.4s ease-in-out infinite alternate}
@keyframes lj-twinkle{from{opacity:.45}to{opacity:1}}
.lj-stage{position:relative;height:100dvh;max-width:560px;margin:0 auto;display:flex;flex-direction:column;padding:12px 14px calc(10px + env(safe-area-inset-bottom))}
.lj-top{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px}
.lj-live{display:inline-flex;align-items:center;gap:7px;background:linear-gradient(90deg,#e11d48,#f43f5e);font-weight:900;font-size:13px;padding:6px 14px;border-radius:99px;letter-spacing:.07em;box-shadow:0 4px 18px rgba(225,29,72,.55)}
.lj-live i{width:8px;height:8px;border-radius:50%;background:#fff;animation:lj-pulse 1.2s infinite}
@keyframes lj-pulse{50%{opacity:.25}}
.lj-brand{font-weight:900;letter-spacing:.14em;font-size:15px;background:linear-gradient(90deg,#67e8f9,#60a5fa,#c084fc);-webkit-background-clip:text;background-clip:text;color:transparent}
.lj-class{font-size:11px;font-weight:800;letter-spacing:.12em;color:#bae6fd;border:1px solid rgba(125,211,252,.45);padding:5px 10px;border-radius:99px;background:rgba(8,47,73,.5)}
.lj-head{flex:none;text-align:center;margin-top:10px;animation:lj-in .55s ease both}
@keyframes lj-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.lj-title{font-size:clamp(22px,6.2vw,32px);font-weight:900;line-height:1.1;letter-spacing:.01em;text-shadow:0 2px 22px rgba(34,211,238,.55)}
.lj-step{display:inline-block;margin-top:6px;color:#a5f3fc;font-weight:800;font-size:13.5px;letter-spacing:.05em;background:rgba(8,145,178,.22);border:1px solid rgba(103,232,249,.4);padding:4px 14px;border-radius:99px}
.lj-segs{flex:none;display:flex;gap:4px;margin:10px 2px 0}
.lj-seg{flex:1;height:4px;border-radius:99px;background:rgba(255,255,255,.16);overflow:hidden}
.lj-seg.done{background:linear-gradient(90deg,#22d3ee,#818cf8)}
.lj-seg.now{background:rgba(255,255,255,.22)}
.lj-seg.now i{display:block;height:100%;width:0;background:linear-gradient(90deg,#facc15,#fb923c);border-radius:99px}
.lj-main{flex:1;min-height:0;display:flex;gap:10px;align-items:stretch;margin-top:10px}
.lj-browser{flex:1.72;min-width:0;position:relative;display:flex;flex-direction:column;border-radius:20px;overflow:hidden;border:1px solid rgba(148,197,255,.75);box-shadow:0 22px 50px rgba(0,0,0,.65),0 0 38px rgba(14,165,233,.42);background:#0b1226;animation:lj-in .55s ease both}
.lj-chrome{flex:none;background:linear-gradient(180deg,#25304d,#18223c);padding:8px 9px 7px;border-bottom:1px solid rgba(255,255,255,.14)}
.lj-tabrow{display:flex;align-items:center;gap:7px}
.lj-dots{display:flex;gap:5px;flex:none}.lj-dots i{width:10px;height:10px;border-radius:50%}.lj-dots i:nth-child(1){background:#fb7185}.lj-dots i:nth-child(2){background:#facc15}.lj-dots i:nth-child(3){background:#34d399}
.lj-tab{flex:1;min-width:0;display:flex;align-items:center;gap:7px;background:#f1f5f9;color:#0f172a;border-radius:10px 10px 4px 4px;padding:6px 9px;font-size:12px;font-weight:800;white-space:nowrap;overflow:hidden}
.lj-favicon{flex:none;width:18px;height:18px;border-radius:5px;display:grid;place-items:center;color:#fff;font-size:12px;font-weight:900;background:linear-gradient(135deg,#06b6d4,#2563eb,#7c3aed)}
.lj-tab span{overflow:hidden;text-overflow:ellipsis}.lj-tab b{margin-left:auto;color:#64748b}
.lj-plus{flex:none;color:#cbd5e1;font-size:19px;font-weight:700}
.lj-addrrow{display:flex;align-items:center;gap:7px;margin-top:7px}
.lj-nav{flex:none;color:#cbd5e1;font-size:17px;letter-spacing:2px}
.lj-addr{flex:1;min-width:0;display:flex;align-items:center;gap:6px;background:#fff;color:#334155;border-radius:99px;padding:6px 11px;font-size:11.5px;font-weight:700;white-space:nowrap;overflow:hidden}
.lj-addr span{overflow:hidden;text-overflow:ellipsis}.lj-lock{color:#059669;flex:none}
.lj-load{height:3px;background:rgba(255,255,255,.14);overflow:hidden}.lj-load i{display:block;height:100%;background:linear-gradient(90deg,#22d3ee,#818cf8,#e879f9);transition:width .45s linear}
.lj-viewport{position:relative;flex:1;min-height:0;overflow:hidden;background:#07122e}
.lj-screenbg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:blur(22px) brightness(.5);transform:scale(1.15)}
.lj-screen{position:absolute;left:0;top:0;transform-origin:50% 0;width:100%;height:auto;will-change:transform;transition:transform .55s linear;box-shadow:0 0 30px rgba(0,0,0,.45)}
.lj-real{position:absolute;top:9px;left:9px;background:rgba(2,6,23,.82);color:#67e8f9;font-weight:900;font-size:10.5px;letter-spacing:.08em;padding:5px 11px;border-radius:99px;z-index:4;border:1px solid rgba(103,232,249,.5)}
.lj-scrollbar{position:absolute;right:4px;top:8px;bottom:8px;width:5px;border-radius:99px;background:rgba(255,255,255,.18);z-index:5}
.lj-scrollbar i{position:absolute;left:0;width:100%;height:28%;border-radius:99px;background:linear-gradient(180deg,#67e8f9,#818cf8);transition:top .55s linear}
.lj-cursor{position:absolute;width:34px;height:34px;margin:-17px 0 0 -17px;border:3px solid #fff;border-radius:50%;background:rgba(34,211,238,.35);z-index:6;pointer-events:none;transition:left .8s ease,top .8s ease;box-shadow:0 0 18px #22d3ee}
.lj-cursor.tap{animation:lj-tap .55s ease}
@keyframes lj-tap{40%{transform:scale(.55);background:#fff}}
.lj-ripple{position:absolute;width:12px;height:12px;margin:-6px 0 0 -6px;border:3px solid #67e8f9;border-radius:50%;z-index:6;pointer-events:none;animation:lj-rip .8s ease-out forwards}
@keyframes lj-rip{from{transform:scale(1);opacity:1}to{transform:scale(8);opacity:0}}
.lj-side{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;position:relative}
.lj-halo{position:absolute;bottom:16%;left:50%;transform:translateX(-50%);width:130%;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,rgba(34,211,238,.4) 0%,rgba(124,58,237,.22) 45%,transparent 68%);filter:blur(6px);animation:lj-halo 3.2s ease-in-out infinite alternate}
@keyframes lj-halo{from{opacity:.65;transform:translateX(-50%) scale(.94)}to{opacity:1;transform:translateX(-50%) scale(1.05)}}
.lj-jubi{position:relative;width:112%;max-width:none;filter:drop-shadow(0 16px 26px rgba(34,211,238,.45));animation:lj-idle 2.8s ease-in-out infinite;transform-origin:50% 92%}
@keyframes lj-idle{50%{transform:translateY(-9px) rotate(-1.6deg)}}
.lj-jubi.talking{animation:lj-talk .24s ease-in-out infinite alternate}
@keyframes lj-talk{from{transform:translateY(0) rotate(-2.4deg) scale(1)}to{transform:translateY(-12px) rotate(2.2deg) scale(1.045)}}
.lj-pedestal{position:relative;width:88%;height:20px;margin-top:-8px;border-radius:50%;background:radial-gradient(ellipse at center,rgba(103,232,249,.75),rgba(59,130,246,.25) 55%,transparent 72%);filter:blur(2px)}
.lj-name{position:relative;margin-top:2px;background:linear-gradient(90deg,#0891b2,#2563eb,#7c3aed);font-weight:900;padding:6px 18px;border-radius:99px;font-size:16px;letter-spacing:.06em;box-shadow:0 6px 22px rgba(37,99,235,.6);white-space:nowrap}
.lj-eq{position:relative;display:flex;gap:3.5px;align-items:flex-end;height:18px;margin-top:7px}
.lj-eq i{width:4.5px;border-radius:99px;background:linear-gradient(180deg,#67e8f9,#818cf8);height:5px}
.lj-eq.on i{animation:lj-eq .5s ease-in-out infinite alternate}
.lj-eq i:nth-child(2){animation-delay:.09s}.lj-eq i:nth-child(3){animation-delay:.18s}.lj-eq i:nth-child(4){animation-delay:.05s}.lj-eq i:nth-child(5){animation-delay:.14s}.lj-eq i:nth-child(6){animation-delay:.22s}.lj-eq i:nth-child(7){animation-delay:.11s}
@keyframes lj-eq{from{height:5px}to{height:18px}}
.lj-comment{flex:none;background:#fff;color:#0f172a;border-radius:16px;padding:10px 14px;font-size:16px;margin-top:10px;box-shadow:0 12px 30px rgba(0,0,0,.6);animation:lj-in .4s ease both}
.lj-comment b{color:#0891b2}
.lj-cap{flex:none;position:relative;text-align:center;font-size:clamp(16.5px,4.7vw,21px);font-weight:800;line-height:1.32;background:rgba(2,6,23,.8);border:1px solid rgba(125,211,252,.35);border-radius:18px;padding:13px 15px;margin-top:10px;min-height:4.5em;display:flex;align-items:center;justify-content:center;box-shadow:0 12px 32px rgba(0,0,0,.5)}
.lj-cap:after{content:"";position:absolute;top:-9px;right:17%;border:10px solid transparent;border-top:0;border-bottom-color:rgba(2,6,23,.8)}
.lj-cta{flex:none;text-align:center;font-weight:900;font-size:clamp(16px,4.9vw,22px);padding:13px 8px;margin-top:10px;border-radius:16px;background:linear-gradient(90deg,#0891b2,#2563eb,#7c3aed);box-shadow:0 10px 28px rgba(37,99,235,.5);animation:lj-cta 1.8s ease-in-out infinite}
@keyframes lj-cta{50%{transform:scale(1.018);filter:brightness(1.14)}}
.lj-ticker{flex:none;margin-top:9px;overflow:hidden;border-radius:99px;background:rgba(2,6,23,.65);border:1px solid rgba(255,255,255,.12);padding:6px 0}
.lj-tick{display:flex;gap:34px;width:max-content;white-space:nowrap;font-size:13px;font-weight:800;letter-spacing:.04em;color:#bae6fd;animation:lj-tick 42s linear infinite}
@keyframes lj-tick{to{transform:translateX(-50%)}}
.lj-vinheta{position:absolute;inset:0;z-index:9;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;background:radial-gradient(90% 60% at 50% 42%,rgba(23,69,127,.94),rgba(3,8,28,.97));animation:lj-in .45s ease both}
.lj-vinheta img{width:min(58vw,250px);filter:drop-shadow(0 18px 34px rgba(34,211,238,.55));animation:lj-talk .26s ease-in-out infinite alternate}
.lj-vinheta h2{font-size:clamp(24px,7vw,36px);font-weight:900;line-height:1.15;margin:14px 0 0;text-shadow:0 2px 24px rgba(34,211,238,.6)}
.lj-vinheta p{color:#a5f3fc;font-weight:800;letter-spacing:.14em;font-size:13px;margin-top:10px}
`;

export default function LiveJubileuPage() {
  const [sceneNow, setSceneNow] = useState<Scene>(LESSON[1]);
  const [sceneKey, setSceneKey] = useState(0);
  const [pan, setPan] = useState(0);
  const [cap, setCap] = useState("Eu sou o JUBILEU 🎙️ Ensino a AURORA na tela e respondo os comentários sozinho.");
  const [comment, setComment] = useState<{ user: string; text: string } | null>(null);
  const [talking, setTalking] = useState(false);
  const [cta, setCta] = useState(CTAS[0]);
  const [pos, setPos] = useState(0);
  const [progress, setProgress] = useState(0);
  const [vinheta, setVinheta] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState<[number, number]>([55, 45]);
  const [tapKey, setTapKey] = useState(0);
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);

  const startedRef = useRef(false);
  const replyingRef = useRef(false);
  const queueRef = useRef<[string, string, Answer][]>([]);
  const seenRef = useRef<Set<string>>(new Set());
  const bagRef = useRef<number[]>([]);
  const bagPosRef = useRef(0);
  const currentRef = useRef(-1);
  const hookBagRef = useRef<number[]>([]);
  const hookPosRef = useRef(0);
  const ctaRef = useRef(0);
  const capsRef = useRef<string[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);
  const connRef = useRef({ room: "", cursor: "", ext: "", user: "" });

  function chunks(t: string) {
    const w = t.split(" ");
    const out: string[] = [];
    for (let i = 0; i < w.length; i += 8) out.push(w.slice(i, i + 8).join(" "));
    return out;
  }

  function speak(text: string, done: () => void) {
    let finished = false;
    const finish = () => { if (!finished) { finished = true; done(); } };
    const words = text.split(" ").length;
    const estMs = Math.max(3500, (words / 2.6) * 1000);
    const started = Date.now();
    const capTimer = setInterval(() => {
      const p = Math.min(1, (Date.now() - started) / estMs);
      const c = capsRef.current[Math.min(capsRef.current.length - 1, Math.floor(p * capsRef.current.length))];
      if (c) setCap(c);
      if (barRef.current) barRef.current.style.width = `${p * 100}%`;
      setProgress(p);
    }, 400);
    const safety = setTimeout(() => { clearInterval(capTimer); finish(); }, estMs + 4000);
    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "pt-BR";
      utter.rate = 1.03;
      const voices = window.speechSynthesis.getVoices();
      const v =
        voices.find((x) => /pt[-_]BR/i.test(x.lang) && /male|mascul|antonio|daniel|ricardo/i.test(x.name)) ||
        voices.find((x) => /pt[-_]BR/i.test(x.lang));
      if (v) utter.voice = v;
      utter.onend = utter.onerror = () => { clearTimeout(safety); clearInterval(capTimer); finish(); };
      window.speechSynthesis.speak(utter);
    } catch {
      clearTimeout(safety); clearInterval(capTimer);
      setTimeout(finish, Math.min(estMs, 6000));
    }
  }

  function playScene(idx: number) {
    currentRef.current = idx;
    const s = LESSON[idx];
    setSceneNow(s);
    setSceneKey((k) => k + 1);
    setPan((p) => (p + 1 + Math.floor(Math.random() * 3)) % 4);
    ctaRef.current = (ctaRef.current + 1 + Math.floor(Math.random() * (CTAS.length - 1))) % CTAS.length;
    setCta(CTAS[ctaRef.current]);
    setProgress(0);
    capsRef.current = chunks(s.text);
    setCap(capsRef.current[0]);
    if (barRef.current) barRef.current.style.width = "0%";
    const audio = audioRef.current;
    if (!audio) return;
    audio.src = `/live-jubileu/audio/bloco${String(idx + 1).padStart(2, "0")}.mp3`;
    setTalking(true);
    audio.play().catch(() => {});
  }

  function nextInBag(): number {
    if (bagPosRef.current >= bagRef.current.length) {
      bagRef.current = shuffledBag(LESSON.length, currentRef.current, (i) => LESSON[i].img);
      bagPosRef.current = 0;
    }
    const idx = bagRef.current[bagPosRef.current];
    setPos(bagPosRef.current);
    bagPosRef.current += 1;
    return idx;
  }

  // Vinheta curta com frase nova entre blocos, depois a próxima cena.
  function advance(withVinheta: boolean) {
    if (!startedRef.current || replyingRef.current) return;
    const idx = nextInBag();
    if (!withVinheta) { playScene(idx); return; }
    if (hookPosRef.current >= hookBagRef.current.length) {
      hookBagRef.current = shuffledBag(HOOKS.length, hookBagRef.current[hookBagRef.current.length - 1] ?? -1);
      hookPosRef.current = 0;
    }
    const hook = HOOKS[hookBagRef.current[hookPosRef.current++]];
    setVinheta(hook);
    setTalking(true);
    capsRef.current = [hook];
    setCap(hook);
    speak(hook, () => {
      // Pausa curta pra audiência responder no chat antes de avançar.
      setTimeout(() => {
        setVinheta(null);
        if (startedRef.current && !replyingRef.current) playScene(idx);
      }, 900);
    });
  }

  function nextReply() {
    const item = queueRef.current.shift();
    if (!item) {
      replyingRef.current = false;
      setComment(null);
      // Volta pra aula na PRÓXIMA cena do loop (não repete a que parou).
      if (startedRef.current) advance(false);
      return;
    }
    replyingRef.current = true;
    audioRef.current?.pause();
    setVinheta(null);
    const [u, text, ans] = item;
    setSceneNow(ans.scene);
    setSceneKey((k) => k + 1);
    setPan((p) => (p + 1) % 4);
    setComment({ user: u, text });
    setProgress(0);
    capsRef.current = chunks(ans.text);
    setCap(capsRef.current[0]);
    setTalking(true);
    speak(u.split(/[._]/)[0] + ", " + ans.text, () => setTimeout(nextReply, 600));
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
      const qs = `user=${encodeURIComponent(c.user)}&room=${encodeURIComponent(c.room)}&cursor=${encodeURIComponent(c.cursor)}&ext=${encodeURIComponent(c.ext)}`;
      const res = await fetch(`/api/live-jubileu?${qs}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (data) {
        if (data.room !== undefined) c.room = data.room || "";
        if (data.cursor !== undefined) c.cursor = data.cursor || "";
        if (data.ext !== undefined) c.ext = data.ext || "";
        if (data.error) delay = 8000;
        for (const cm of data.comments ?? []) onComment(cm.user, cm.text);
      }
    } catch {
      delay = 8000;
    }
    pollRef.current = setTimeout(poll, delay);
  }

  async function start(userOverride: string) {
    connRef.current = { room: "", cursor: "", ext: "", user: userOverride.trim() };
    seenRef.current.clear();
    startedRef.current = true;
    bagRef.current = shuffledBag(LESSON.length, -1, (i) => LESSON[i].img);
    bagPosRef.current = 0;
    hookBagRef.current = shuffledBag(HOOKS.length, -1);
    hookPosRef.current = 0;
    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } };
      wakeRef.current = (await nav.wakeLock?.request("screen")) ?? null;
    } catch {}
    window.speechSynthesis.getVoices();
    advance(true);
    if (pollRef.current) clearTimeout(pollRef.current);
    pollRef.current = setTimeout(poll, 600);
  }

  useEffect(() => {
    const spots: [number, number][] = [[58, 38], [35, 55], [66, 66], [45, 78], [60, 30], [30, 42], [72, 48], [40, 64]];
    let order = shuffledBag(spots.length, -1);
    let sp = 0;
    const timer = setInterval(() => {
      if (!startedRef.current) return;
      if (sp >= order.length) { order = shuffledBag(spots.length, order[order.length - 1]); sp = 0; }
      const [x, y] = spots[order[sp++]];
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

  // Cursor acompanha o trecho falado: desce pela tela conforme a fala avança.
  useEffect(() => {
    const spots: [number, number][] = [[58, 30], [36, 42], [66, 52], [44, 63], [60, 72], [38, 82]];
    const i = Math.min(spots.length - 1, Math.floor(progress * spots.length));
    setCursorPos(spots[i]);
  }, [progress, sceneKey]);

  // Autoplay pode ser barrado no começo: tenta liberar o som sozinho.
  useEffect(() => {
    const t = setInterval(() => {
      const a = audioRef.current;
      if (startedRef.current && !replyingRef.current && !vinheta && a && a.paused && a.src && !a.ended) {
        a.play().catch(() => {});
      }
    }, 3000);
    return () => clearInterval(t);
  }, [vinheta]);

  // Palco limpo, sem controles: inicia sozinho pelo ?user=@dono
  // (padrão @dvmacedo3661) — fonte de link do TikTok LIVE Studio.
  const autoRef = useRef(false);
  useEffect(() => {
    if (autoRef.current) return;
    autoRef.current = true;
    const q = new URLSearchParams(window.location.search);
    start((q.get("user") || "dvmacedo3661").trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    startedRef.current = false;
    if (pollRef.current) clearTimeout(pollRef.current);
    window.speechSynthesis?.cancel();
  }, []);

  const tick = [...TICKER, ...TICKER];
  return (
    <div className="lj-root">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="lj-bg" />
      <div className="lj-ribbon lj-r1" /><div className="lj-ribbon lj-r2" /><div className="lj-ribbon lj-r3" />
      <div className="lj-stars" />
      <div className="lj-stage">
        <div className="lj-top">
          <span className="lj-live"><i />AO VIVO</span>
          <span className="lj-brand">AURORA AI</span>
          <span className="lj-class">AULA AO VIVO</span>
        </div>
        <div className="lj-head" key={`h${sceneKey}`}>
          <div className="lj-title">{sceneNow.title}</div>
          <span className="lj-step">{sceneNow.step}</span>
        </div>
        <div className="lj-segs">
          {LESSON.map((_, i) => (
            <div key={i} className={`lj-seg${i < pos ? " done" : i === pos ? " now" : ""}`}>
              {i === pos && <i ref={barRef} />}
            </div>
          ))}
        </div>
        <div className="lj-main">
          <div className="lj-browser" key={`p${sceneKey}`}>
            <div className="lj-chrome">
              <div className="lj-tabrow">
                <span className="lj-dots"><i /><i /><i /></span>
                <div className="lj-tab"><span className="lj-favicon">A</span><span>{BROWSER[sceneNow.img]?.tab ?? "AURORA AI"}</span><b>×</b></div>
                <span className="lj-plus">+</span>
              </div>
              <div className="lj-addrrow">
                <span className="lj-nav">‹ › ⟳</span>
                <div className="lj-addr"><span className="lj-lock">🔒</span><span>{BROWSER[sceneNow.img]?.url ?? "aurora-ai-app.vercel.app"}</span></div>
                <span className="lj-nav">☆</span>
              </div>
            </div>
            <div className="lj-load"><i style={{ width: `${Math.max(6, progress * 100)}%` }} /></div>
            <div className="lj-viewport">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="lj-screenbg" src={`/live-jubileu/assets/${sceneNow.img}.jpg`} alt="" aria-hidden />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="lj-screen"
                src={`/live-jubileu/assets/${sceneNow.img}.jpg`}
                alt="Tela real da AURORA aberta no navegador"
                style={{ transform: `translateY(${-(pan % 2 ? 1 - progress : progress) * (BROWSER[sceneNow.img]?.scroll ?? 0.35) * 100}%) scale(${BROWSER[sceneNow.img]?.scale ?? 1})` }}
              />
              <span className="lj-real">● TELA REAL DA AURORA</span>
              <div className="lj-scrollbar"><i style={{ top: `${(pan % 2 ? 1 - progress : progress) * 72}%` }} /></div>
              <div key={tapKey} className="lj-cursor tap" style={{ left: `${cursorPos[0]}%`, top: `${cursorPos[1]}%` }} />
              {ripples.map((r) => (
                <div key={r.id} className="lj-ripple" style={{ left: `${r.x}%`, top: `${r.y}%` }} />
              ))}
            </div>
          </div>
          <div className="lj-side">
            <div className="lj-halo" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={`lj-jubi${talking ? " talking" : ""}`} src="/live-jubileu/jubileu.png" alt="JUBILEU, apresentador da live" />
            <div className="lj-pedestal" />
            <div className="lj-name">JUBILEU 🎙️</div>
            <div className={`lj-eq${talking ? " on" : ""}`}><i /><i /><i /><i /><i /><i /><i /></div>
          </div>
        </div>
        {comment && <div className="lj-comment">💬 <b>{comment.user}</b> {comment.text}</div>}
        <div className="lj-cap">{cap}</div>
        <div className="lj-cta">{cta}</div>
        <div className="lj-ticker"><div className="lj-tick">{tick.map((t, i) => <span key={i}>✦ {t}</span>)}</div></div>
      </div>
      {vinheta && (
        <div className="lj-vinheta">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/live-jubileu/jubileu.png" alt="JUBILEU" />
          <h2>{vinheta}</h2>
          <p>JUBILEU · AURORA AI</p>
        </div>
      )}
      <audio
        ref={audioRef}
        preload="auto"
        onTimeUpdate={() => {
          const audio = audioRef.current;
          if (!audio?.duration || replyingRef.current) return;
          const p = audio.currentTime / audio.duration;
          if (barRef.current) barRef.current.style.width = `${p * 100}%`;
          setProgress(p);
          const c = capsRef.current[Math.min(capsRef.current.length - 1, Math.floor(p * capsRef.current.length))];
          if (c) setCap(c);
        }}
        onEnded={() => {
          if (replyingRef.current || !startedRef.current) return;
          setTimeout(() => advance(true), 700);
        }}
      />
    </div>
  );
}
