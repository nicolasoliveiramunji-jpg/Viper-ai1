// AURORA X1 — explicação completa: como funciona, regras, modos e dicas.
// Conteúdo estático (sem aposta, sem XP — só honra).
const STEPS = [
  {
    icon: "⚔️",
    title: "1. Desafia um membro",
    text: "Escolhe o oponente aqui em cima e o modo de tempo: Livre, 24h ou 7 dias. Só dá pra ter 1 X1 aberto por vez.",
  },
  {
    icon: "🔔",
    title: "2. Ele recebe o aviso e aceita",
    text: "O desafio aparece em qualquer tela do app, com contador no menu. Ele pode aceitar ou recusar direto no aviso, sem precisar entrar aqui.",
  },
  {
    icon: "⏱️",
    title: "3. O cronômetro começa no aceite",
    text: "Assim que ele aceita, o X1 tá valendo e o tempo começa a contar. Venda de antes do aceite não conta pra ninguém.",
  },
  {
    icon: "💸",
    title: "4. Primeira venda ganha (com verificação)",
    text: "Quem registrar a primeira venda na Central de Vendas depois do aceite sai na frente — mas a venda entra em verificação anti-cheat antes de declarar o vencedor. Aprovou, é campeão 🏆 Aí é só pedir a revanche 🔁",
  },
];

const RULES = [
  "🏆 Ganha quem registrar a primeira venda depois do aceite — valor não importa, é velocidade.",
  "📍 A venda tem que ser registrada na Central de Vendas (Cliente, Valor e Data).",
  "🚫 Venda registrada antes do aceite não conta, nem pro desafiante nem pro desafiado.",
  "1️⃣ Só 1 X1 aberto por vez: termina o atual pra desafiar outro membro.",
  "↩️ Enquanto tá pendente, quem desafiou pode cancelar e o desafiado pode recusar. Depois do aceite, é até alguém vender (ou o prazo acabar).",
  "🤝 Nos modos 24h e 7 dias, se o prazo vencer sem venda de nenhum dos dois, termina empatado.",
  "😤 Sem aposta e sem XP: o prêmio é a honra, a sequência de vitórias 🔥 e a rivalidade.",
  "🛡️ Anti-cheat: a venda do X1 fica em verificação por até 2h. O oponente pode contestar se achar que é fake.",
  "⚠️ Venda suspeita (valor menor que R$ 10, registrada em menos de 5min, cliente repetido ou data retroativa) só vale depois que o dono revisar e aprovar.",
  "🧾 Quem vendeu pode anexar prova: nota explicando a venda + lead ou site vinculado. Prova boa aprova rápido.",
  "🚫 Venda rejeitada na verificação não conta e o duelo reabre pra próxima venda de verdade.",
];

const MODES = [
  { icon: "♾️", name: "Livre", text: "Sem prazo. O X1 fica valendo até alguém registrar a primeira venda. Bom pra rivalidade longa." },
  { icon: "⚡", name: "24h", text: "Decide em 1 dia. Pressão máxima: quem não vender hoje, perde a chance (ou empata)." },
  { icon: "📅", name: "7 dias", text: "Semana inteira pra vender. Bom pra quem prospecta no ritmo, sem desespero." },
];

const TIPS = [
  "🎯 Deixa a prévia do site pronta antes de desafiar: aceitou, tu já manda a abordagem.",
  "🏪 Mira em empresa sem site no Hunter — é a venda mais rápida de fechar.",
  "📲 Registra a venda na Central assim que o cliente fechar. Demorou, o rival passa na frente.",
  "🔔 Ativa a notificação do aparelho aqui na página pra não perder nenhum desafio.",
  "📋 Copia o texto do desafio e cola no WhatsApp pra chamar o rival pra briga.",
];

const FAQ = [
  {
    q: "E se eu já tiver vendido hoje, antes do X1?",
    a: "Não conta. Só vale venda registrada depois que o desafiado aceita. É corrida justa pros dois.",
  },
  {
    q: "Preciso apostar dinheiro ou pagar alguma coisa?",
    a: "Não. X1 é só honra: sem aposta, sem XP, sem custo. Tu ganha estatística, sequência e moral 😤",
  },
  {
    q: "Como sei que fui desafiado?",
    a: "Com o app aberto, o aviso aparece em qualquer tela e o menu AURORA X1 mostra o contador. Ativando a notificação do aparelho, tu recebe o alerta também.",
  },
  {
    q: "Perdi. E agora?",
    a: "Pede revanche 🔁 no histórico ou no card de rivalidade. A rivalidade guarda o placar de vocês dois.",
  },
  {
    q: "E se o rival inventar uma venda fake pra ganhar?",
    a: "A venda entra em verificação por até 2h e tu pode contestar com o motivo. Venda suspeita (valorzinho, instantânea, cliente repetido, data retroativa) fica travada até o dono revisar. Se for fake, é rejeitada e o X1 reabre.",
  },
  {
    q: "Vendi de verdade. Preciso provar?",
    a: "Ajuda muito: anexa uma nota (como fechou, Pix recebido) e vincula o lead ou o site da venda. Venda limpa sem contestação confirma sozinha após a janela de 2h.",
  },
];

export default function X1Guide() {
  return (
    <section id="como-funciona" aria-label="Como funciona o X1" className="space-y-3 scroll-mt-24">
      <div className="fade-up">
        <p className="eyebrow mb-1">Guia rápido</p>
        <h2 className="section-title text-xl">📖 Como funciona o X1</h2>
        <p className="text-sm text-zinc-400 mt-1 leading-relaxed">
          O X1 é um duelo 1 contra 1 entre membros da AURORA: os dois saem pra vender
          ao mesmo tempo e <strong className="text-zinc-200">quem registrar a primeira venda ganha</strong>.
          É pra fazer a tropa trabalhar e vender mais — sem aposta, só honra.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 gap-2 stagger">
        {STEPS.map((s) => (
          <article key={s.title} className="card p-4">
            <div className="text-2xl" aria-hidden="true">{s.icon}</div>
            <h3 className="font-black mt-1.5">{s.title}</h3>
            <p className="text-sm text-zinc-400 mt-1 leading-relaxed">{s.text}</p>
          </article>
        ))}
      </div>

      <div className="card p-4 fade-up-1">
        <h3 className="font-black">📜 Regras do duelo</h3>
        <ul className="mt-2 space-y-1.5">
          {RULES.map((r) => (
            <li key={r} className="text-sm text-zinc-300 leading-relaxed">{r}</li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="font-black mb-2">⏳ Modos de tempo</h3>
        <div className="grid sm:grid-cols-3 gap-2 stagger">
          {MODES.map((m) => (
            <article key={m.name} className="card p-4 text-center">
              <div className="text-2xl" aria-hidden="true">{m.icon}</div>
              <h4 className="font-black mt-1">{m.name}</h4>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">{m.text}</p>
            </article>
          ))}
        </div>
      </div>

      <div className="card p-4 fade-up-2">
        <h3 className="font-black">🔥 Dicas pra ganhar</h3>
        <ul className="mt-2 space-y-1.5">
          {TIPS.map((t) => (
            <li key={t} className="text-sm text-zinc-300 leading-relaxed">{t}</li>
          ))}
        </ul>
      </div>

      <div className="card divide-y divide-white/5 overflow-hidden fade-up-3">
        <p className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-500">Perguntas rápidas</p>
        {FAQ.map((f) => (
          <details key={f.q} className="group px-4 py-3">
            <summary className="font-bold text-sm cursor-pointer list-none flex items-center justify-between gap-3 min-h-[28px]">
              {f.q}
              <span className="text-purple-300 transition-transform group-open:rotate-45 shrink-0" aria-hidden="true">＋</span>
            </summary>
            <p className="text-sm text-zinc-400 mt-1.5 leading-relaxed">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
