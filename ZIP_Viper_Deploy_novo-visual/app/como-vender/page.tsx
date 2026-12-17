"use client";
import { useState } from "react";
import Link from "next/link";
import PageHeader from "../../components/ui/PageHeader";

// Guia "Como vender" — item 36 do lote. Página só de leitura: ensina o
// fluxo completo (prospectar → abordar → mostrar o site → fechar →
// acompanhar) com honestidade sobre o que a Aurora faz e o que ela NÃO faz
// ainda. O botão "Baixar / Imprimir PDF" usa window.print() com uma
// folha de estilo de impressão embutida — o navegador gera o PDF
// (Imprimir → Salvar como PDF). NÃO há geração de PDF no servidor.
// O curso completo em vídeo já está pronto (5 módulos, 15 aulas) e é
// bônus grátis de quem compra a Aurora. O link de acesso vai na mensagem
// de boas-vindas do comprador — nunca aparece aqui na plataforma.
const STEPS = [
  {
    n: "1",
    title: "Prospecte com o AURORA Hunter",
    body: "No Hunter, escolha o nicho, a cidade e o raio nos filtros (não digite à toa: os filtros são listas prontas) e rode a busca. A busca real traz empresas de verdade, com nome, endereço e, quando existe, telefone e site. Salve como lead só as empresas que fazem sentido para você — qualidade vale mais que quantidade: 10 leads bons valem mais que 100 aleatórios.",
    tip: "Comece pelo seu bairro e pela sua cidade. Negócio perto de você atende o telefone com mais confiança e você pode até passar na porta.",
  },
  {
    n: "2",
    title: "Priorize pelo Lead Score",
    body: "Cada lead nasce com uma nota de 0 a 100 e os motivos da nota. Comece sempre pelos de nota mais alta: são os que mais precisam de um site — sem site próprio, sem botão de WhatsApp, com avaliação boa mas presença fraca na internet. Toque em “Por que esse score?” no detalhe do lead para ver exatamente o que pesou.",
    tip: "Score alto não é promessa de venda — é ordem de ligação. Ligue primeiro para os de 80+, depois desça a lista.",
  },
  {
    n: "3",
    title: "Aborde: WhatsApp ou ligação",
    body: "Aborde no WhatsApp ou ligando, em horário comercial (9h às 18h, nunca domingo de manhã). Apresente-se em uma frase, diga o que você viu no negócio dele e faça UMA pergunta — não mande preço, catálogo e textão na primeira mensagem. Se não responder em 2 dias, mande um lembrete curto. Se disser não, agradeça e siga: anote no CRM e não insista.",
    tip: "Nunca ligue para leads de demonstração do Hunter: eles são dados de exemplo e não existem. Aborde só leads da busca real.",
  },
  {
    n: "4",
    title: "Mostre o site pronto no Studio",
    body: "Antes de falar de preço, gere o site do lead no AURORA Studio (o botão “Criar site” já leva os dados do lead preenchidos). Mostre o site aberto no celular dele: foto, serviços, botão de WhatsApp e mapa. O cliente compra o que ele VÊ — um site pronto na tela dele vale mais que qualquer promessa. Explique que o site é feito para o negócio dele, com as informações dele. Ou publique online no botão “Publicar online” e abra o link público no celular dele. A publicação online precisa do armazenamento (bucket) configurado no projeto — se ele não estiver configurado, o Studio avisa e você ainda pode baixar o arquivo HTML.",
    tip: "Mostre o antes e o depois: “hoje quem procura você no Google não acha nada — com esse site, acha isto aqui”.",
  },
  {
    n: "5",
    title: "Feche e registre a venda",
    body: "Quando ele topar, combine o valor e a forma de pagamento antes de entregar qualquer arquivo (os valores são definidos por você, o dono — a Aurora não inventa preço). Receba pelo meio combinado (Pix é o mais rápido) e registre a venda na hora na Central de Vendas: é ela que alimenta o faturamento, as Metas e o Sales. Sem registro, a venda não existe nos seus números.",
    tip: "Não entregue o site antes de receber — ou combine metade na entrada e metade na entrega, por escrito no WhatsApp.",
  },
  {
    n: "6",
    title: "Acompanhe no CRM e volte sempre",
    body: "Depois da venda, mova o lead no CRM para “Vendido” e anote o que foi combinado (prazo, revisões, pagamento). Em 2 ou 3 dias, mande uma mensagem perguntando se chegou algum cliente pelo site. Cliente atendido vira indicação — e indicação é a venda mais barata que existe. Revise suas Metas toda semana: se a Meta do Dia não está sendo batida, o problema quase sempre está no passo 1 ou no 3 (pouca prospecção ou pouca abordagem).",
    tip: "Guarde o contato de todo mundo que disse “depois eu vejo”: daqui a 15 dias, é a sua lista mais quente.",
  },
];

const SCRIPT = `Olá, [nome]! Aqui é [seu nome], da AURORA AI. Vi a [nome da empresa] na internet e notei que vocês ainda não têm um site próprio — quem procura acaba caindo no Instagram ou em concorrente.

Montei uma prévia do site de vocês, com fotos, serviços e botão de WhatsApp. Posso te mostrar? Leva 2 minutinhos.`;

const ERROS = [
  ["Mandar preço na primeira mensagem", "Preço sem contexto assusta. Primeiro mostre o site, depois fale de valor."],
  ["Abordar sem olhar o negócio", "Se você não sabe o que ele vende, ele percebe em 5 segundos. Olhe o Instagram e o Google dele antes."],
  ["Falar demais e ouvir de menos", "Faça perguntas: “hoje os clientes chegam por onde?”. Quem fala é o cliente; você escuta e encaixa."],
  ["Desistir no primeiro “não” ou no silêncio", "A maioria fecha na segunda ou terceira conversa. Anote no CRM e volte em 2 dias — sem ser chato."],
  ["Prometer o que a Aurora ainda não faz", "O Studio gera o site para download ou publicação online (link público) — mas a publicação precisa do armazenamento (bucket) configurado no projeto, não é automática e não garante posição no Google."],
  ["Não registrar a venda", "Venda fora da Central não aparece no faturamento nem nas Metas. Registrou, contou."],
];

export default function ComoVender() {
  const [copied, setCopied] = useState(false);
  async function copyScript() {
    try {
      await navigator.clipboard.writeText(SCRIPT);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="space-y-5 page-enter print-guide">
      <style>{`@media print {
        body > div.flex > aside, main > header, main > nav { display: none !important; }
        .no-print { display: none !important; }
        .splash { display: none !important; }
        [class*="z-[200]"] { display: none !important; }
        body { background: #fff !important; }
        .print-guide, .print-guide * { color: #111 !important; background: transparent !important; box-shadow: none !important; text-shadow: none !important; animation: none !important; }
        .print-guide .card { border: 1px solid #bbb !important; }
        .print-guide a { text-decoration: none !important; }
        .print-guide .badge { border: 1px solid #999 !important; }
      }`}</style>
      <PageHeader
        eyebrow="Guia prático · Vender sites"
        title="Como vender"
        description="Passo a passo simples para sair do primeiro lead, mostrar o site, fechar a venda e acompanhar o cliente."
        actions={
          <button className="btn btn-shine no-print" onClick={() => window.print()}>
            Baixar / Imprimir PDF
          </button>
        }
      />
      <p className="text-sm text-zinc-400 -mt-2">
        O botão acima abre a impressão do navegador — escolha “Salvar como PDF” para baixar o guia. Abaixo, o passo a passo completo.
      </p>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 fade-up">
        {[
          ["Prospectar", "Hunter com busca real"],
          ["Priorizar", "Lead Score de 0 a 100"],
          ["Abordar", "WhatsApp ou ligação"],
          ["Mostrar", "Site pronto no Studio"],
          ["Fechar", "Pix + Central de Vendas"],
          ["Acompanhar", "CRM e follow-up"],
        ].map(([t, d], i) => (
          <div key={t} className="card hover-lift p-4 min-w-0 animate-rise" style={{ animationDelay: `${i * 60}ms` }}>
            <b className="mono text-cyan-400 text-lg">{i + 1}</b>
            <p className="font-bold mt-1 leading-snug">{t}</p>
            <p className="hint mt-0.5">{d}</p>
          </div>
        ))}
      </div>

      <section className="space-y-4" aria-label="Passo a passo para vender">
        {STEPS.map((s, i) => (
          <article key={s.n} className="card card-premium p-5 sm:p-6 fade-up" style={{ animationDelay: `${i * 40}ms` }}>
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-cyan-400/20 via-blue-600/15 to-purple-500/20 border border-cyan-400/40 text-cyan-300 font-black" aria-hidden="true">{s.n}</span>
              <div className="min-w-0">
                <h2 className="section-title">{s.title}</h2>
                <p className="text-sm text-zinc-300 leading-relaxed mt-2">{s.body}</p>
                <p className="text-sm mt-3 rounded-xl border border-cyan-500/25 bg-cyan-500/[0.06] px-3.5 py-2.5 leading-relaxed">
                  <b className="text-cyan-300">Dica: </b>{s.tip}
                </p>
              </div>
            </div>
          </article>
        ))}
      </section>

      <section className="card card-premium glow p-5 sm:p-6 fade-up" aria-label="Script pronto para abordar">
        <p className="eyebrow">Copie e adapte</p>
        <h2 className="section-title mt-1">Script pronto de abordagem</h2>
        <p className="hint mt-1">Troque o que está entre colchetes e mande no WhatsApp do negócio. Curto, direto e sem preço na primeira mensagem.</p>
        <blockquote className="mt-4 whitespace-pre-wrap rounded-2xl border border-white/10 bg-black/40 px-4 py-3.5 text-sm leading-relaxed text-zinc-200">
          {SCRIPT}
        </blockquote>
        <button className="btn-ghost mt-3 no-print" onClick={copyScript}>
          {copied ? "Copiado! ✓" : "Copiar script"}
        </button>
      </section>

      <section className="card p-5 sm:p-6 fade-up" aria-label="Erros comuns">
        <p className="eyebrow">Evite</p>
        <h2 className="section-title mt-1">Erros que matam a venda</h2>
        <ul className="mt-4 space-y-3">
          {ERROS.map(([e, d]) => (
            <li key={e} className="list-row border border-white/10 bg-white/[0.02]">
              <span className="min-w-0"><b className="text-red-300">✕ {e}</b><span className="block text-sm text-zinc-400 mt-0.5 leading-relaxed">{d}</span></span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card card-premium p-5 sm:p-6 fade-up" aria-label="Curso em vídeo">
        <p className="eyebrow">Aprenda vendo</p>
        <h2 className="section-title mt-1">Curso completo em vídeo — bônus de quem entra pra Aurora</h2>
        <p className="text-sm text-zinc-300 leading-relaxed mt-2">
          15 aulas ensinando na tela, com legenda: como vender, funil de vendas, tráfego pago, TikTok (aquecer conta e o que postar) e como usar a plataforma passo a passo. O curso é bônus grátis de quem compra a Aurora — o link de acesso vai na mensagem de boas-vindas de quem compra. Se tu comprou e não recebeu, chama no suporte/grupo oficial.
        </p>
        <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            ["Módulo 1", "Como vender"],
            ["Módulo 2", "Funil de vendas"],
            ["Módulo 3", "Tráfego pago"],
            ["Módulo 4", "TikTok"],
            ["Módulo 5", "Plataforma AURORA AI"],
          ].map(([m, t]) => (
            <li key={m} className="list-row border border-white/10 bg-white/[0.02]">
              <span className="min-w-0"><b className="text-cyan-300">{m} · </b><span className="text-sm text-zinc-200">{t}</span><span className="block text-xs text-zinc-400 mt-0.5">3 aulas em vídeo</span></span>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap gap-2 no-print fade-up">
        <Link href="/hunter" className="btn btn-shine">Começar a prospectar →</Link>
        <Link href="/studio" className="btn-ghost">Abrir o Studio</Link>
        <Link href="/crm" className="btn-ghost">Abrir o CRM</Link>
        <Link href="/central" className="btn-ghost">Central de Vendas</Link>
      </div>
    </div>
  );
}
