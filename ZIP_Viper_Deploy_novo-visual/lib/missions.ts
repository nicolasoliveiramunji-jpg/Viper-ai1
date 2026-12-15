// Missões Diárias (card da Central; sem menu/página própria) — definições compartilhadas.
// Missões automáticas são conferidas no servidor (eventos reais);
// manuais são check honesto do próprio usuário (abordar/divulgar).
export interface MissionDef {
  id: string;
  icon: string;
  title: string;
  desc: string;
  target: number;
  kind: "auto" | "manual";
  href: string;
  cta: string;
}

export const MISSIONS: MissionDef[] = [
  { id: "prospectar", icon: "🎯", title: "Prospectar empresas", desc: "Encontre empresas no AURORA Hunter", target: 50, kind: "auto", href: "/hunter", cta: "Buscar" },
  { id: "abordar", icon: "💬", title: "Abordar 5 empresas", desc: "Chame 5 empresas no WhatsApp e marque aqui", target: 5, kind: "manual", href: "/leads", cta: "Ver leads" },
  { id: "gerar_site", icon: "🎨", title: "Gerar 1 site com IA", desc: "Crie uma prévia no AURORA Studio", target: 1, kind: "auto", href: "/studio", cta: "Criar site" },
  { id: "publicar", icon: "🚀", title: "Publicar 1 site", desc: "Coloque um site no ar pelo Studio", target: 1, kind: "auto", href: "/studio", cta: "Publicar" },
  { id: "divulgar", icon: "📣", title: "Postar divulgação", desc: "Poste 1 vídeo ou texto divulgando e marque aqui", target: 1, kind: "manual", href: "/grupos", cta: "Divulgar" },
  { id: "vender", icon: "💸", title: "Registrar 1 venda", desc: "Venda registrada na Central de Vendas", target: 1, kind: "auto", href: "/central", cta: "Registrar" },
];

export const MISSION_BY_ID: Record<string, MissionDef> = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));

/** Metas inteligentes: sobem com o histórico (missões feitas antes de hoje).
 *  Começa fácil e chega em 150 prospecções pra quem já tem ritmo. */
export type MissionTier = "comecando" | "ritmo" | "profissional";
export function tierFromHistory(doneBeforeToday: number): MissionTier {
  if (doneBeforeToday >= 36) return "profissional";
  if (doneBeforeToday >= 12) return "ritmo";
  return "comecando";
}
export const TIER_LABEL: Record<MissionTier, string> = {
  comecando: "Começando (metas leves)",
  ritmo: "Pegando ritmo (metas médias)",
  profissional: "Profissional (metas pesadas)",
};
export function targetsForTier(tier: MissionTier): Record<string, number> {
  if (tier === "profissional") return { prospectar: 150, abordar: 20, gerar_site: 2, publicar: 1, divulgar: 1, vender: 1 };
  if (tier === "ritmo") return { prospectar: 100, abordar: 10, gerar_site: 1, publicar: 1, divulgar: 1, vender: 1 };
  return { prospectar: 50, abordar: 5, gerar_site: 1, publicar: 1, divulgar: 1, vender: 1 };
}
