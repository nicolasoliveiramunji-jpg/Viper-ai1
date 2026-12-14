// Lugares das fotos no site (AURORA Studio) — fonte única de verdade
// para o mapa visual do Studio, os modelos prontos e o prompt/gate da IA.
// O dono escolhe ONDE cada foto entra; geração respeita exatamente.

export type PhotoPlace =
  | "hero" | "featured" | "about" | "services" | "team" | "gallery" | "contact";

export interface PhotoPlaceInfo {
  id: PhotoPlace;
  label: string;
  short: string;
  desc: string;
  icon: string;
  /** true = aceita várias fotos (Serviços/Galeria). */
  multi: boolean;
  /** Instrução de onde a foto entra no HTML gerado. */
  where: string;
}

export const PHOTO_PLACES: PhotoPlaceInfo[] = [
  { id: "hero", label: "Capa / Hero", short: "Capa", desc: "A foto grande que abre o site", icon: "★", multi: false, where: "HERO da aba Início (foto principal, sem lazy)" },
  { id: "featured", label: "Destaque", short: "Destaque", desc: "No card do serviço em destaque", icon: "✦", multi: false, where: "card do SERVIÇO EM DESTAQUE (Início e Serviços)" },
  { id: "about", label: "Sobre", short: "Sobre", desc: "Ao lado do texto sobre a empresa", icon: "◎", multi: false, where: "split da aba SOBRE, ao lado do texto" },
  { id: "services", label: "Serviços", short: "Serviços", desc: "Na aba de serviços (pode várias)", icon: "▦", multi: true, where: "aba SERVIÇOS (faixa/linhas de serviço)" },
  { id: "team", label: "Equipe / Ambiente", short: "Equipe", desc: "Equipe e interior do espaço", icon: "◉", multi: true, where: "seção EQUIPE/AMBIENTE da aba Sobre" },
  { id: "gallery", label: "Galeria", short: "Galeria", desc: "Grade de fotos da Início (pode várias)", icon: "▤", multi: true, where: "GALERIA masonry da aba Início" },
  { id: "contact", label: "Fundo do contato", short: "Contato", desc: "Fundo da faixa de contato", icon: "✉", multi: false, where: "FUNDO da faixa de CONTATO (com overlay p/ leitura)" },
];

export const PHOTO_PLACE_IDS = PHOTO_PLACES.map((p) => p.id) as PhotoPlace[];
export const isPhotoPlace = (v: unknown): v is PhotoPlace =>
  typeof v === "string" && (PHOTO_PLACE_IDS as string[]).includes(v);
export const photoPlaceInfo = (id: PhotoPlace): PhotoPlaceInfo =>
  PHOTO_PLACES.find((p) => p.id === id) ?? PHOTO_PLACES[5];
export const photoPlaceLabel = (id: PhotoPlace): string => photoPlaceInfo(id).label;

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Palpite pelo texto (alt/nome): fachada→capa, equipe→equipe etc. */
function hintPlace(alt?: string): PhotoPlace | null {
  const a = norm(alt ?? "");
  if (!a) return null;
  if (/fachada|frente da loja|exterior|storefront|logo|letreiro/.test(a)) return "hero";
  if (/equipe|team|funcionario|profissional|atendente|barbeiro|barber at work/.test(a)) return "team";
  if (/interior|ambiente|salao|espaco|inside|interior design/.test(a)) return "team";
  if (/resultado|antes e depois|produto|dish|prato|comida|food/.test(a)) return "featured";
  if (/servico|atendimento|corte|haircut|treino|workout|grooming|banho|tosa/.test(a)) return "services";
  return null;
}

/**
 * Sugestão automática p/ uma foto nova, olhando o que já está ocupado:
 * 1ª foto real da empresa vira capa; depois destaque → sobre → serviços
 * → equipe → galeria. Ilustrativa/IA não rouba a capa de foto real.
 */
export function suggestPlace(
  existing: { place?: PhotoPlace; source?: string }[],
  photo: { alt?: string; source?: string },
): PhotoPlace {
  const taken = new Set(existing.map((p) => p.place).filter(Boolean));
  const hint = hintPlace(photo.alt);
  if (hint && (photoPlaceInfo(hint).multi || !taken.has(hint))) {
    if (hint !== "hero" || photo.source === "upload" || photo.source === "company" || !existing.length) return hint;
  }
  const real = photo.source === "upload" || photo.source === "company";
  if (!taken.has("hero") && (real || existing.length === 0)) return "hero";
  for (const id of ["featured", "about", "services", "team"] as PhotoPlace[]) {
    if (!taken.has(id)) return id;
  }
  if (!taken.has("hero")) return "hero";
  return "gallery";
}

/** Redistribui TODAS as fotos do zero (botão "distribuir automaticamente"). */
export function autoDistribute<T extends { alt?: string; source?: string }>(
  photos: T[],
): PhotoPlace[] {
  const placed: { place: PhotoPlace; source?: string }[] = [];
  // Fotos reais primeiro na fila da capa, sem mudar a ordem exibida.
  const order = photos
    .map((p, i) => ({ p, i, real: p.source === "upload" || p.source === "company" ? 0 : 1 }))
    .sort((a, b) => a.real - b.real || a.i - b.i);
  const result: PhotoPlace[] = new Array(photos.length).fill("gallery");
  for (const { p, i } of order) {
    const place = suggestPlace(placed, p);
    result[i] = place;
    placed.push({ place, source: p.source });
  }
  // Com 8+ fotos, a última ilustrativa vira fundo do contato (se livre).
  if (photos.length >= 8 && !result.includes("contact")) {
    const idx = result.lastIndexOf("gallery");
    if (idx >= 0) result[idx] = "contact";
  }
  return result;
}
