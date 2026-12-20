// Presença online da empresa — classificação compartilhada entre
// servidor (busca/enriquecimento) e tela (Hunter/Online).
//
// Regra de honestidade: "online sem site" só com evidência real da
// fonte (Instagram/Facebook/Linktree/TikTok, diretório/listagem,
// avaliação pública, página web casada). Link social/diretório
// gravado no campo website NÃO é site próprio — e site próprio de
// verdade nunca entra no Online como "sem site".

export type PresenceKind =
  | "own" | "instagram" | "facebook" | "tiktok" | "linktree"
  | "social" | "directory" | "none";

const LINK_IN_BIO = [
  "linktr.ee", "beacons.ai", "bio.link", "taplink.cc", "campsite.bio",
  "linkin.bio", "msha.ke", "solo.to", "allmylinks.com", "linkbio.co",
  "hoo.be", "stan.store", "lnk.bio", "withkoji.com",
];
const SOCIAL = [
  "instagram.com", "facebook.com", "fb.com", "tiktok.com", "youtube.com",
  "youtu.be", "twitter.com", "x.com", "linkedin.com", "threads.net",
  "pinterest.", "kwai.com", "snapchat.com",
];
/** Diretórios, marketplaces de pedido/agendamento e listagens: a
 * empresa está online ali, mas a página não é dela. */
export const DIRECTORY_HINTS = [
  "tripadvisor.", "yelp.", "foursquare.com", "guiamais.com.br",
  "telelistas.net", "apontador.com.br", "soludo.com.br", "booksy.com",
  "fresha.com", "doctoralia.", "ifood.com.br", "rappi.", "ubereats.",
  "bestbarbers.app", "topsalao.com", "divulgaempresasmarketing.com.br",
  "cnpj.biz", "empresaqui.com.br", "econodata.com.br", "infobel.com",
  "yellowpages.", "hotfrog.", "cylex.", "brownbook.net",
  "chamberofcommerce.com", "mapquest.com", "agendamentos.",
  "treatwell.", "thefork.", "zomato.", "menudino.com", "pedeagora.",
  "anota.ai", "goomer.", "deliverydireto.", "abrahao.", "cardapio.",
  "pedidos10.", "deliverymuch.", "aiqfome.", "ubereats", "justeat.",
  "hotels.com", "booking.com", "expedia.", "trivago.", "airbnb.",
  "kayak.", "jusbrasil.com.br", "reclameaqui.com.br", "solutudo.",
  "kekanto.", "ondeir.", "horariodefuncionamento24",
];

export function hostOfUrl(raw?: string | null): string {
  const v = (raw ?? "").trim();
  if (!v) return "";
  try {
    return new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`)
      .hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function hostMatches(host: string, hints: string[]): boolean {
  return hints.some((d) => host === d || host.endsWith(`.${d}`) || host.includes(d));
}

/** O que este link é: site próprio da empresa ou só presença. */
export function classifyPresenceUrl(raw?: string | null): PresenceKind {
  const host = hostOfUrl(raw);
  if (!host) return "none";
  if (hostMatches(host, LINK_IN_BIO)) return "linktree";
  if (host.includes("instagram.com")) return "instagram";
  if (host.includes("facebook.com") || host === "fb.com" || host.endsWith(".fb.com")) return "facebook";
  if (host.includes("tiktok.com")) return "tiktok";
  if (hostMatches(host, SOCIAL)) return "social";
  if (hostMatches(host, DIRECTORY_HINTS)) return "directory";
  // Mapa/buscador NÃO é presença da empresa: sourceUrl do
  // OpenStreetMap classificava TODA empresa do mapa como
  // "diretório online" — presença inventada, proibido.
  if (/^(google\.|maps\.google|bing\.com|duckduckgo\.com|openstreetmap\.org|apple\.com|wikipedia\.org|wikimapia\.org)$/.test(host)
    || host.endsWith(".gov.br")) return "none";
  return "own";
}

type PresenceLead = {
  hasSite?: boolean;
  website?: string;
  sourceUrl?: string;
  instagram?: string;
  rating?: number | null;
  reviews?: number | null;
  source?: string;
  sources?: string[];
};

/** Site PRÓPRIO de verdade. Não confia cegamente em hasSite: build
 * antiga marcava hasSite=true para Facebook/Instagram gravado como
 * website (era um dos motivos do Online voltar zerado). */
export function hasOwnSite(r: PresenceLead): boolean {
  const kind = classifyPresenceUrl(r.website);
  if (kind === "own") return true;
  if (kind !== "none") return false;
  return r.hasSite === true;
}

/** Motivo real de estar online sem site próprio, ou null sem
 * evidência. O selo da tela mostra exatamente este motivo. */
export function onlineReason(r: PresenceLead): string | null {
  if (hasOwnSite(r)) return null;
  const kinds = [classifyPresenceUrl(r.website), classifyPresenceUrl(r.sourceUrl)];
  if (kinds.includes("linktree")) return "Só Linktree";
  if (r.instagram?.trim() || kinds.includes("instagram")) return "Só tem Instagram";
  if (kinds.includes("facebook")) return "Só tem Facebook";
  if (kinds.includes("tiktok")) return "Só tem TikTok";
  if (kinds.includes("social")) return "Só tem rede social";
  if (kinds.includes("directory")) return "Só em diretório online";
  if (typeof r.rating === "number" || (typeof r.reviews === "number" && r.reviews > 0)) {
    return "Sem site, com avaliação online";
  }
  const src = `${r.source ?? ""} ${(r.sources ?? []).join(" ")}`;
  if (/foto do instagram/i.test(src)) return "Só tem Instagram";
  if (/foto do facebook/i.test(src)) return "Só tem Facebook";
  if (/foursquare/i.test(src)) return "Listada no Foursquare, sem site";
  if (/bing|duckduckgo|web/i.test(src)) return "Online nas buscas, sem site";
  return null;
}
