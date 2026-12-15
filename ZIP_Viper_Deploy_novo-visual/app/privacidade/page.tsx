import Link from "next/link";
import PageHeader from "../../components/ui/PageHeader";

// Política de Privacidade da AURORA AI — página PÚBLICA (sem login).
// O OnboardingGate libera /privacidade sem sessão nem perfil: o Google
// exige o link desta página no Branding do OAuth para publicar o app, e
// qualquer visitante precisa conseguir lê-la. Conteúdo honesto, só sobre
// o que o app realmente faz: login com Google, dados que o usuário
// cadastra (leads, sites, vendas, metas), pagamentos via Sunize/Kiwify
// (o app não guarda dados de cartão) e armazenamento no Supabase.
// NÃO há nome de empresa, CNPJ, endereço, telefone ou DPO inventados —
// o contato é o e-mail de suporte. Última atualização: 10/12/2026.
export const metadata = {
  title: "Política de Privacidade — AURORA AI",
  description:
    "Como a AURORA AI coleta, usa e protege os seus dados: login com Google, leads, sites, vendas e pagamentos.",
};

const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: "O que a AURORA AI coleta",
    body: [
      "Quando você entra com o Google, recebemos o seu nome, o seu e-mail e a sua foto de perfil — só o que o Google compartilha no login. Se você criar a conta com e-mail e senha, guardamos apenas o e-mail e a senha criptografada.",
      "Dentro da plataforma, guardamos o que VOCÊ cadastra: empresas e leads da prospecção, sites criados no Studio, vendas registradas na Central de Vendas, metas e anotações do CRM. Nada disso é coletado sem você digitar ou salvar.",
      "Também guardamos dados técnicos mínimos para o app funcionar: a sua sessão de login e preferências (como volume e trilha de música), salvos no seu navegador.",
    ],
  },
  {
    title: "Como os dados são usados",
    body: [
      "Seus dados servem só para a plataforma funcionar para você: mostrar seus leads, seus sites, suas vendas e suas metas, e para o dono da plataforma aprovar novas contas.",
      "A AURORA AI não vende, não aluga e não compartilha os seus dados com ninguém para propaganda. Seus leads e suas vendas são seus.",
      "A busca de empresas usa mapas e listagens públicas (OpenStreetMap, Foursquare e busca na web) para encontrar empresas reais — a busca envia apenas o nicho, a cidade e o raio que você escolheu, nunca os seus dados pessoais.",
    ],
  },
  {
    title: "Pagamentos",
    body: [
      "Os pagamentos da assinatura acontecem nas páginas de checkout da Sunize ou da Kiwify, fora do aplicativo. A AURORA AI não recebe, não guarda e não vê os dados do seu cartão.",
      "O que guardamos sobre o pagamento é só o necessário para liberar o seu plano: qual plano você comprou e até quando ele vale.",
    ],
  },
  {
    title: "Onde os dados ficam",
    body: [
      "Os dados da plataforma ficam armazenados no Supabase, que guarda as contas, os leads, os sites publicados, as vendas e as metas, com acesso protegido por login.",
      "Sites publicados pela função “Publicar online” ficam em um armazenamento público do Supabase: qualquer pessoa com o link consegue abrir o site publicado — é assim que a publicação funciona. Não publique informações que você não queira que fiquem públicas.",
    ],
  },
  {
    title: "Seus direitos",
    body: [
      "Você pode pedir para ver, corrigir ou excluir os seus dados a qualquer momento. Para excluir a sua conta e todos os dados ligados a ela, escreva para o e-mail de suporte abaixo pedindo a exclusão e informando o e-mail da conta.",
      "Contas aguardando aprovação que nunca forem aprovadas não usam a plataforma — e você pode pedir a exclusão delas do mesmo jeito.",
    ],
  },
  {
    title: "Mudanças nesta política",
    body: [
      "Se esta política mudar, a data de atualização no final da página muda junto. Mudanças importantes aparecem também dentro da plataforma.",
    ],
  },
];

export default function Privacidade() {
  return (
    <div className="space-y-5 page-enter">
      <PageHeader
        eyebrow="Documento público · Sem login"
        title="Política de Privacidade"
        description="Como a AURORA AI coleta, usa e protege os seus dados — em linguagem direta, sem juridiquês."
        actions={
          <Link href="/login" className="btn btn-shine">
            Entrar na AURORA AI →
          </Link>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 fade-up">
        {[
          ["Login com Google", "Nome, e-mail e foto"],
          ["Seus dados", "Leads, sites e vendas"],
          ["Pagamentos", "Sunize e Kiwify — sem cartão no app"],
          ["Armazenamento", "Supabase"],
          ["Compartilhamento", "Não vendemos seus dados"],
          ["Exclusão", "Peça pelo e-mail de suporte"],
        ].map(([t, d], i) => (
          <div key={t} className="card hover-lift p-4 min-w-0 animate-rise" style={{ animationDelay: `${i * 60}ms` }}>
            <p className="mono text-xs font-bold text-cyan-400" aria-hidden="true">{String(i + 1).padStart(2, "0")}</p><p className="font-bold leading-snug mt-1">{t}</p>
            <p className="hint mt-0.5">{d}</p>
          </div>
        ))}
      </div>

      <section className="space-y-4" aria-label="Política de Privacidade">
        {SECTIONS.map((s, i) => (
          <article key={s.title} className="card card-premium p-5 sm:p-6 fade-up" style={{ animationDelay: `${i * 40}ms` }}>
            <p className="eyebrow">{String(i + 1).padStart(2, "0")} · Privacidade</p><h2 className="section-title mt-1">{s.title}</h2>
            {s.body.map((p) => (
              <p key={p.slice(0, 32)} className="text-sm text-zinc-300 leading-relaxed mt-2">
                {p}
              </p>
            ))}
          </article>
        ))}
      </section>

      <section className="card card-premium glow p-5 sm:p-6 fade-up" aria-label="Contato e suporte">
        <p className="eyebrow">Dúvidas, pedidos e exclusão de dados</p>
        <h2 className="section-title mt-1">Fale com a AURORA AI</h2>
        <p className="text-sm text-zinc-300 leading-relaxed mt-2">
          Para qualquer assunto sobre esta política, sobre os seus dados ou para pedir a exclusão da sua conta, escreva para o e-mail de suporte:
        </p>
        <p className="mt-3">
          <a href="mailto:nicolasoliveiramunji@gmail.com" className="font-bold text-cyan-300 underline underline-offset-4 break-all inline-flex min-h-[44px] items-center hover:text-cyan-200">
            nicolasoliveiramunji@gmail.com
          </a>
        </p>
      </section>

      <p className="text-xs text-zinc-500 text-center pb-2">
        AURORA AI · Política de Privacidade · Última atualização: 10/12/2026
      </p>
    </div>
  );
}
