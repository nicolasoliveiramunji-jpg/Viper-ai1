"use client";
// Landing pública da AURORA AI (2026-12-14, pedido do dono): quem
// chega deslogado vê esta página — hero com "Fazer teste grátis"
// (1 busca + 1 site), seções rolando (O que somos / Serviços /
// Módulos / Como funciona / Planos) e, no canto superior direito,
// "Se cadastrar" + "Já tem uma conta? Entrar". Login/cadastro são
// páginas separadas (/login e /cadastro, Google dentro delas).
// Preços vêm de lib/plans.ts (valores do dono, nunca inventados);
// a compra continua dentro da plataforma/afiliados — aqui o CTA é
// criar conta e fazer o teste.
import Link from "next/link";
import ScoreRing from "./ui/ScoreRing";
import { useEffect } from "react";
import AuroraMark from "./AuroraMark";
import { PLANS } from "../lib/plans";


// Ícones de traço simples (sem emoji): mesmo desenho em toda a landing.
const ICON_PATHS: Record<string, string> = {
  search: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm4.5 10.5L20 20",
  layout: "M4 5h16v14H4zM4 10h16M10 10v9",
  qr: "M5 5h6v6H5zM13 5h6v6h-6zM5 13h6v6H5zM13 13h3v3h-3zM19 16v3h-3",
  play: "M6 5h12v14H6zM10.5 9.5l5 2.5-5 2.5z",
  message: "M5 6h14v10H9l-4 4z",
  chart: "M5 20V10M11 20V4M17 20v-8M3 20h18",
  receipt: "M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21zM9 8h6M9 12h6",
  users: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3.5 20c.6-3 2.8-4.5 5.5-4.5S13.9 17 14.5 20M16 5.2a3.5 3.5 0 0 1 0 6.3M17.8 15.7c1.5.7 2.4 2.1 2.7 4.3",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3.5 9h17M3.5 15h17M12 3c2.4 2.5 3.6 5.6 3.6 9S14.4 18.5 12 21c-2.4-2.5-3.6-5.6-3.6-9S9.6 5.5 12 3Z",
  phone: "M8 3h8v18H8zM11 18h2",
  video: "M4 7h11v10H4zM15 10.5l5-3v9l-5-3",
};
function LandingIcon({ name }: { name: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICON_PATHS[name] ?? ICON_PATHS.layout} />
    </svg>
  );
}

const MODULES: [string, string, string][] = [
  ["search", "AURORA Hunter", "Encontra empresas reais sem site na sua cidade — e no mundo todo — com telefone e Lead Score."],
  ["layout", "AURORA Studio", "A IA cria o site profissional da empresa em minutos: abas, fotos, agendamento e loja pelo WhatsApp."],
  ["qr", "AURORA Digital", "Cardápio digital com QR Code pra mesa: o cliente aponta a câmera e pede direto no WhatsApp."],
  ["play", "AURORA Shop", "Vídeo de produto pronto pra postar, com pessoa usando, narração e legenda — você só publica."],
  ["message", "ORION AI", "A IA da plataforma que responde suas dúvidas de venda, abordagem e estratégia na hora."],
  ["chart", "AURORA Sales", "Gráfico de faturamento estilo plataforma de trade: veja suas vendas subindo dia a dia."],
  ["receipt", "Central de Vendas", "Registre cada venda em segundos e acompanhe quanto você faturou no mês."],
  ["users", "AURORA Members", "Comunidade de quem vende site e cardápio — e afiliado ganha 30% divulgando a plataforma."],
];

const SERVICES: [string, string, string][] = [
  ["globe", "Sites para empresas locais", "Barbearia, salão, academia, pet shop, restaurante… A empresa sem site perde cliente todo dia — você chega com a prévia pronta no WhatsApp do dono."],
  ["phone", "Cardápios digitais com QR", "Pizzaria e lanchonete querem cardápio no celular. Você monta, gera o QR Code da mesa e entrega pronto."],
  ["video", "Vídeos que vendem produto", "Vídeo vertical com narração e preço grande pra TikTok e Reels, sem você aparecer na câmera."],
];

const STEPS: [string, string, string][] = [
  ["1", "Busque empresas sem site", "Escolha o nicho e a cidade. O Hunter mostra quem não tem site, com telefone e score de quem mais vale o contato."],
  ["2", "A IA cria o site", "Um toque e o Studio monta o site profissional da empresa — com fotos, abas e botão de WhatsApp."],
  ["3", "Mande a prévia no WhatsApp", "Você apresenta o site pronto pro dono. Sem programar, sem aparecer, sem live."],
  ["4", "Registre a venda e comemore", "Fechou? Registra na Central, o gráfico sobe e a tela comemora com você. "],
];

export default function Landing() {
  // Reveal suave ao rolar (respeita reduced-motion via CSS).
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    // Só esconde p/ revelar depois que o JS assumiu (sem JS, nada some).
    document.querySelector(".landing")?.classList.add("js-reveal");
    if (!("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add("is-visible"); io.unobserve(e.target); }
      }),
      { threshold: 0.12 }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="landing min-h-screen text-zinc-100">
      {/* Topo: logo à esquerda; Entrar + Se cadastrar no canto direito */}
      <header className="landing-header sticky top-0 z-40 border-b border-white/[0.06] backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 min-w-0" aria-label="AURORA AI — início">
            <AuroraMark size={30} />
            <span className="leading-none">
              <span className="block font-bold tracking-wide text-white">AURORA <span className="text-cyan-300">AI</span></span>
              <span className="mt-1 block text-[8px] tracking-[.14em] text-zinc-500">PROSPECÇÃO E SITES COM IA</span>
            </span>
          </Link>
          <nav className="ml-auto flex items-center gap-2 sm:gap-3" aria-label="Conta">
            <span className="hidden text-sm text-zinc-400 md:inline">Já tem uma conta?</span>
            <Link href="/login" className="btn-ghost inline-flex min-h-[44px] items-center px-4 text-sm">
              Entrar
            </Link>
            <Link href="/cadastro" className="btn btn-shine inline-flex min-h-[44px] items-center px-4 text-sm sm:px-5">
              Se cadastrar
            </Link>
          </nav>
        </div>
      </header>

      {/* HERO */}
      <section className="landing-hero relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true" style={{ background: "radial-gradient(800px 420px at 85% -10%, rgba(79,179,201,.06), transparent 60%)" }} />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-12 sm:px-6 md:pb-24 md:pt-20 lg:grid-cols-[1.05fr_.95fr]">
          <div>
            <p className="landing-rise inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3.5 py-1.5 text-xs font-bold text-emerald-200"><span className="landing-live-dot" /> Teste grátis liberado · sem cadastro pra ver a prévia</p>
            <h1 className="landing-rise mt-5 text-[2.6rem] sm:text-5xl lg:text-6xl font-bold leading-[1.02] tracking-tight text-white" style={{ animationDelay: ".08s" }}>
              Empresa sem site tá <span className="grad-text">perdendo cliente</span>. Você vende a solução.
            </h1>
            <p className="landing-rise mt-5 max-w-xl text-base leading-relaxed text-zinc-300 sm:text-lg">
              A AURORA AI encontra empresas reais sem site, a IA cria o site profissional em minutos
              e você oferece direto no WhatsApp do dono — sem programar e sem aparecer.
            </p>
            <div className="landing-rise mt-7 flex flex-col gap-3 sm:flex-row sm:items-center" style={{ animationDelay: ".16s" }}>
              <Link href="/teste" className="btn btn-shine landing-cta-glow inline-flex min-h-[60px] w-full items-center justify-center px-7 text-lg sm:w-auto">
                Fazer teste grátis agora
              </Link>
              <a href="#como-funciona" className="btn-ghost inline-flex min-h-[56px] items-center justify-center px-7 text-base">
                Ver como funciona ↓
              </a>
            </div>
            <div className="landing-rise mt-5 flex flex-wrap gap-1.5" style={{ animationDelay: ".24s" }}>
              <span className="badge badge-green">1 busca de empresas grátis</span>
              <span className="badge badge-green">1 site com IA grátis</span>
              <span className="badge badge-gray">Sem cartão no teste</span>
            </div>
            <p className="mt-4 text-sm text-zinc-500">
              Já tem uma conta? <Link href="/login" className="font-bold text-cyan-300 underline-offset-2 hover:underline">Entrar</Link>
            </p>
          </div>

          {/* Mock da plataforma (CSS, sem imagem externa) */}
          <div className="landing-mock relative mx-auto w-full max-w-md lg:max-w-none" aria-hidden="true">
            <div className="card card-premium hero-band p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">AURORA Hunter · Fortaleza/CE</p>
                <span className="badge badge-green">ao vivo</span>
              </div>
              <div className="mt-4 space-y-2.5">
                {[
                  ["Barbearia Corte Fino", "Sem site", 92],
                  ["Salão Beleza Pura", "Sem site", 88],
                  ["Academia Força Total", "Sem site", 85],
                ].map(([name, tag, score]) => (
                  <div key={name as string} className="relative flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-black/25 px-3.5 py-3 pb-4">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white">{name}</p>
                      <span className="badge badge-green mt-1">{tag}</span>
                    </div>
                    <ScoreRing score={score as number} size={56} />
                    <div className="landing-score-bar absolute inset-x-3.5 bottom-1.5"><span style={{ width: `${score}%` }} /></div>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-2xl border border-cyan-400/25 bg-cyan-400/[0.07] px-4 py-3.5">
                <p className="text-sm font-bold text-white">Site criado com IA em minutos</p>
                <p className="mt-0.5 text-xs text-zinc-400">Abas, fotos e botão de WhatsApp — pronto pra mandar pro dono.</p>
              </div>
              <div className="mt-3 flex items-center justify-between rounded-2xl border border-white/[0.07] bg-black/25 px-4 py-3.5">
                <p className="text-sm font-semibold text-white">Nova venda registrada</p>
                <p className="text-xs text-zinc-400">Central de Vendas</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="landing-marquee border-y border-white/[0.06] bg-white/[0.02] py-3" aria-hidden="true">
        <div className="landing-marquee-track">
          {["Barbearia","Salão de beleza","Academia","Pet shop","Pizzaria","Lanchonete","Odontologia","Oficina","Barbearia","Salão de beleza","Academia","Pet shop","Pizzaria","Lanchonete","Odontologia","Oficina"].map((n, i) => (
            <span key={i} className="shrink-0 rounded-full border border-white/[0.08] bg-black/25 px-4 py-1.5 text-sm font-bold text-zinc-300">{n} <span className="text-emerald-300">· sem site</span></span>
          ))}
        </div>
      </div>
      <Link href="/teste" className="btn btn-shine landing-cta-glow landing-sticky-cta inline-flex min-h-[56px] items-center justify-center text-base">Fazer teste grátis</Link>

      {/* O QUE SOMOS */}
      <section id="o-que-somos" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20" data-reveal>
        <p className="eyebrow">O que somos</p>
        <h2 className="mt-3 max-w-2xl text-3xl font-bold leading-tight text-white sm:text-4xl">
          Uma plataforma só pra <span className="grad-text">achar cliente, criar e vender</span>
        </h2>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <p className="leading-relaxed text-zinc-300">
            A AURORA AI nasceu pra quem quer vender site e cardápio digital pra empresa local,
            mas não sabe programar — e não quer aparecer em live. Você prospecta empresas reais
            que ainda não têm site, a inteligência artificial monta a página profissional e você
            apresenta a prévia pronta no WhatsApp.
          </p>
          <p className="leading-relaxed text-zinc-300">
            Tudo num lugar só: busca de empresas no mundo todo, criação de sites e cardápios com
            QR Code, vídeos de produto, CRM, gráfico de faturamento e a ORION AI pra tirar suas
            dúvidas de venda. Comece pelo teste grátis: <b className="text-white">1 busca + 1 site</b>, sem cartão.
          </p>
        </div>
      </section>

      {/* SERVIÇOS */}
      <section id="servicos" className="border-y border-white/[0.06] bg-white/[0.015]">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
          <div data-reveal>
            <p className="eyebrow">Serviços</p>
            <h2 className="mt-3 text-3xl font-bold leading-tight text-white sm:text-4xl">O que você vende com a AURORA</h2>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {SERVICES.map(([icon, title, text]) => (
              <article key={title} className="card card-premium p-6" data-reveal>
                <span className="icon-chip" aria-hidden="true"><LandingIcon name={icon} /></span>
                <h3 className="mt-4 text-lg font-bold text-white">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* MÓDULOS */}
      <section id="modulos" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
        <div data-reveal>
          <p className="eyebrow">Módulos</p>
          <h2 className="mt-3 text-3xl font-bold leading-tight text-white sm:text-4xl">Tudo que vem dentro da plataforma</h2>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {MODULES.map(([icon, title, text]) => (
            <article key={title} className="card p-5" data-reveal>
              <span className="icon-chip" aria-hidden="true"><LandingIcon name={icon} /></span>
              <h3 className="mt-3 font-bold text-white">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* COMO FUNCIONA */}
      <section id="como-funciona" className="border-y border-white/[0.06] bg-white/[0.015]">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
          <div data-reveal>
            <p className="eyebrow">Como funciona</p>
            <h2 className="mt-3 text-3xl font-bold leading-tight text-white sm:text-4xl">Do zero à primeira venda em 4 passos</h2>
          </div>
          <ol className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([n, title, text]) => (
              <li key={n} className="card card-premium p-6" data-reveal>
                <span className="grid h-11 w-11 place-items-center rounded-[10px] border border-white/10 bg-white/[0.04] text-base font-semibold text-zinc-100" aria-hidden="true">{n}</span>
                <h3 className="mt-4 font-bold text-white">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{text}</p>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex flex-col items-start gap-3 rounded-3xl border border-cyan-400/25 bg-cyan-400/[0.06] p-6 sm:flex-row sm:items-center" data-reveal>
            <p className="flex-1 leading-relaxed text-zinc-200">
              <b className="text-white">Teste grátis de verdade:</b> crie sua conta e faça
              <b className="text-white"> 1 busca de empresas</b> e <b className="text-white">1 site com IA</b> sem pagar nada.
              Depois disso, assine um plano para usar sem limite.
            </p>
            <Link href="/teste" className="btn btn-shine inline-flex min-h-[52px] shrink-0 items-center justify-center px-6">
              Fazer teste grátis
            </Link>
          </div>
        </div>
      </section>

      {/* PLANOS */}
      <section id="planos" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
        <div data-reveal>
          <p className="eyebrow">Planos</p>
          <h2 className="mt-3 text-3xl font-bold leading-tight text-white sm:text-4xl">Depois do teste, escolha seu plano</h2>
          <p className="mt-3 max-w-2xl leading-relaxed text-zinc-400">
            Todos os planos liberam a plataforma inteira, sem limite de busca e de site.
            A assinatura é feita dentro da sua conta, com Pix e cartão.
          </p>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((p) => (
            <article key={p.id} className={`card p-6 ${p.bestValue ? "card-premium border-cyan-400/40" : ""}`} data-reveal>
              {p.bestValue && <span className="badge badge-green">Melhor valor</span>}
              <h3 className="mt-2 text-lg font-bold text-white">{p.name}</h3>
              <p className="mt-3">
                <span className="text-3xl font-bold text-white">{p.priceLabel}</span>{" "}
                <span className="text-sm text-zinc-400">{p.period}</span>
              </p>
              <p className="mt-2 min-h-[3.5rem] text-sm leading-relaxed text-zinc-400">{p.bestValueReason ?? p.tagline}</p>
              <Link href="/teste" className={`${p.bestValue ? "btn btn-shine" : "btn-ghost"} mt-4 inline-flex min-h-[48px] w-full items-center justify-center px-5`}>
                Começar pelo teste grátis
              </Link>
            </article>
          ))}
        </div>
      </section>

      {/* CTA FINAL */}
      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 md:pb-24">
        <div className="card card-premium hero-band overflow-hidden p-8 text-center sm:p-12" data-reveal>
          <h2 className="mx-auto max-w-2xl text-3xl font-bold leading-tight text-white sm:text-4xl">
            Sua primeira busca e seu primeiro site são <span className="grad-text">grátis</span>
          </h2>
          <p className="mx-auto mt-4 max-w-xl leading-relaxed text-zinc-300">
            Crie a conta, teste a plataforma de verdade e só assine se fizer sentido pra você.
          </p>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/teste" className="btn btn-shine inline-flex min-h-[56px] items-center justify-center px-8 text-base">
              Fazer teste grátis
            </Link>
            <Link href="/login" className="btn-ghost inline-flex min-h-[56px] items-center justify-center px-8 text-base">
              Já tem uma conta? Entrar
            </Link>
          </div>
        </div>
      </section>

      <footer className="landing-footer border-t border-white/[0.06]">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-8 text-center sm:px-6 md:flex-row md:text-left">
          <div className="flex items-center gap-2.5">
            <AuroraMark size={24} />
            <span className="font-bold tracking-wide text-white">AURORA <span className="text-cyan-300">AI</span></span>
          </div>
          <p className="flex-1 text-sm text-zinc-500">Encontre. Pontue. Venda. Publique.</p>
          <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm" aria-label="Rodapé">
            <a href="#o-que-somos" className="text-zinc-400 hover:text-cyan-300">O que somos</a>
            <a href="#planos" className="text-zinc-400 hover:text-cyan-300">Planos</a>
            <Link href="/login" className="text-zinc-400 hover:text-cyan-300">Entrar</Link>
            <Link href="/cadastro" className="text-zinc-400 hover:text-cyan-300">Se cadastrar</Link>
            <Link href="/privacidade" className="text-zinc-400 hover:text-cyan-300">Privacidade</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
