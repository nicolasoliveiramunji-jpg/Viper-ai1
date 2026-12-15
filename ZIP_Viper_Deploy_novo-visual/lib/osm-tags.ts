// Mapeamento nicho → consultas Overpass (tags do OpenStreetMap).
// Cada nicho tem 1+ consultas { key, value, cuisine?, extraKey?, extraValue? }.
// `null` = sem tag honesta no mapa para esse nicho: o Hunter NÃO inventa
// resultados — usa o Foursquare como fallback (ver NICHE_FSQ_QUERY
// abaixo) quando FSQ_API_KEY existe, e devolve erro honesto quando não.
// Os 78 nichos de lib/niches.ts estão todos aqui: 77 com mapeamento
// OSM, 1 com fallback Foursquare (Reforço escolar).
// Notas de mapeamento (julgamento documentado, não certeza absoluta):
// - "Marmita" → amenity=restaurant (marmita é vendida por restaurantes;
//   o mapa não distingue quem vende marmita de quem não vende).
// - "Açaí" → amenity=fast_food (não há tag própria para açaí).
// - "Buffet" → amenity=events_venue (buffet como espaço de eventos).
// - "Marketing" → office=advertising_agency (a tag mais próxima de
//   agência de marketing); "Consultoria" → office=consulting;
//   "Corretora" → office=insurance (corretora de seguros).
// - "Nutricionista" → healthcare=dietitian; "Fisioterapia" →
//   healthcare=physiotherapist; "Psicologia" → healthcare=psychotherapist;
//   "Laboratório" → healthcare=laboratory (tags healthcare=* menos comuns).
// - "Dedetização" → craft=pest_control (tag documentada do OSM para
//   controle de pragas); "Limpeza" → craft=cleaning (empresas de
//   limpeza); "Informática" → shop=computer (loja de informática);
//   "Pré-vestibular" → amenity=prep_school (no OSM, "test prep centre"
//   — cursinho pré-vestibular/ENEM, não escola preparatória americana).
// - "Personal trainer" → leisure=fitness_centre (não há tag própria
//   para o profissional: o personal trabalha dentro de academias, então
//   a busca devolve academias — amplo, mas é o mais próximo que o mapa
//   oferece; o Foursquare continua como enriquecimento opcional).
// - "Reforço escolar" segue sem tag honesta: não existe tag OSM para
//   professor particular/reforço (amenity=tutoring não é estabelecida e
//   amenity=school devolveria TODAS as escolas), então fica no fallback
//   Foursquare — sem a chave, erro honesto.
// - "Aula de dança" / "Studio de dança" → amenity=dance_school (tag
//   pouco usada — pode devolver poucos resultados).
// - "Crossfit" / "Pilates" / "Yoga" / "Boxe" → leisure=fitness_centre
//   com o esporte como filtro extra (sport=...); sem o filtro viriam
//   todas as academias.
export type OsmTagQuery = { key: string; value: string; cuisine?: string; extraKey?: string; extraValue?: string; nameRegex?: string };
export const NICHE_OSM: Record<string, OsmTagQuery[] | null> = {
  // Beleza e Bem-estar
  "Barbearia": [{ key: "shop", value: "hairdresser" }, { key: "name", value: "", nameRegex: "barbearia|barber" }],
  "Salão de beleza": [{ key: "shop", value: "beauty" }, { key: "shop", value: "hairdresser" }, { key: "name", value: "", nameRegex: "salão|salao|beleza|hair" }],
  "Estética": [{ key: "shop", value: "beauty" }],
  "Tatuagem": [{ key: "shop", value: "tattoo" }],
  "Massagem": [{ key: "shop", value: "massage" }],
  "Manicure e pedicure": [{ key: "shop", value: "beauty" }],
  "Spa": [{ key: "leisure", value: "spa" }],
  "Depilação": [{ key: "shop", value: "beauty" }],
  "Design de sobrancelha": [{ key: "shop", value: "beauty" }],
  // Alimentação
  "Restaurante": [{ key: "amenity", value: "restaurant" }, { key: "amenity", value: "fast_food" }],
  "Lanchonete": [{ key: "amenity", value: "fast_food" }],
  "Pizzaria": [{ key: "amenity", value: "restaurant", cuisine: "pizza" }],
  "Padaria": [{ key: "shop", value: "bakery" }],
  "Hamburgueria": [{ key: "amenity", value: "fast_food", cuisine: "burger" }],
  "Cafeteria": [{ key: "amenity", value: "cafe" }],
  "Sorveteria": [{ key: "amenity", value: "ice_cream" }],
  "Marmita": [{ key: "amenity", value: "restaurant" }],
  "Açaí": [{ key: "amenity", value: "fast_food" }],
  // Saúde
  "Dentista": [{ key: "amenity", value: "dentist" }],
  "Clínica médica": [{ key: "amenity", value: "clinic" }, { key: "amenity", value: "doctors" }],
  "Farmácia": [{ key: "amenity", value: "pharmacy" }],
  "Fisioterapia": [{ key: "healthcare", value: "physiotherapist" }],
  "Psicologia": [{ key: "healthcare", value: "psychotherapist" }],
  "Nutricionista": [{ key: "healthcare", value: "dietitian" }],
  "Laboratório": [{ key: "healthcare", value: "laboratory" }],
  "Ótica": [{ key: "shop", value: "optician" }],
  "Veterinária": [{ key: "amenity", value: "veterinary" }],
  // Serviços
  "Mecânica": [{ key: "shop", value: "car_repair" }],
  "Lava-jato": [{ key: "amenity", value: "car_wash" }],
  "Eletricista": [{ key: "craft", value: "electrician" }],
  "Encanador": [{ key: "craft", value: "plumber" }],
  "Chaveiro": [{ key: "craft", value: "locksmith" }],
  "Marcenaria": [{ key: "craft", value: "carpenter" }],
  "Vidraçaria": [{ key: "craft", value: "glazier" }],
  "Dedetização": [{ key: "craft", value: "pest_control" }],
  "Limpeza": [{ key: "craft", value: "cleaning" }],
  // Comércio
  "Loja de roupas": [{ key: "shop", value: "clothes" }],
  "Mercado": [{ key: "shop", value: "supermarket" }, { key: "shop", value: "convenience" }],
  "Pet shop": [{ key: "shop", value: "pet" }, { key: "name", value: "", nameRegex: "pet shop|petshop|agropecuária|agropecuaria" }],
  "Papelaria": [{ key: "shop", value: "stationery" }],
  "Floricultura": [{ key: "shop", value: "florist" }],
  "Joalheria": [{ key: "shop", value: "jewelry" }],
  "Loja de móveis": [{ key: "shop", value: "furniture" }],
  "Eletrônicos": [{ key: "shop", value: "electronics" }],
  "Calçados": [{ key: "shop", value: "shoes" }],
  // Profissional
  "Advocacia": [{ key: "office", value: "lawyer" }],
  "Contabilidade": [{ key: "office", value: "accountant" }],
  "Arquitetura": [{ key: "office", value: "architect" }],
  "Engenharia": [{ key: "office", value: "engineer" }],
  "Marketing": [{ key: "office", value: "advertising_agency" }],
  "Consultoria": [{ key: "office", value: "consulting" }],
  "Imobiliária": [{ key: "office", value: "estate_agent" }],
  "Corretora": [{ key: "office", value: "insurance" }],
  "Fotografia": [{ key: "craft", value: "photographer" }],
  // Educação
  "Escola": [{ key: "amenity", value: "school" }],
  "Curso de inglês": [{ key: "amenity", value: "language_school" }],
  "Autoescola": [{ key: "amenity", value: "driving_school" }],
  "Reforço escolar": null,
  "Aula de música": [{ key: "amenity", value: "music_school" }],
  "Aula de dança": [{ key: "amenity", value: "dance_school" }],
  "Informática": [{ key: "shop", value: "computer" }],
  "Idiomas": [{ key: "amenity", value: "language_school" }],
  "Pré-vestibular": [{ key: "amenity", value: "prep_school" }],
  // Fitness
  "Academia": [{ key: "leisure", value: "fitness_centre" }, { key: "leisure", value: "sports_centre" }, { key: "amenity", value: "gym" }, { key: "name", value: "", nameRegex: "academia|fitness|muscula|crossfit|gym" }],
  "Crossfit": [{ key: "leisure", value: "fitness_centre" }, { key: "leisure", value: "sports_centre" }, { key: "name", value: "", nameRegex: "crossfit|cross fit" }],
  "Pilates": [{ key: "leisure", value: "fitness_centre" }, { key: "leisure", value: "sports_centre" }, { key: "name", value: "", nameRegex: "pilates" }],
  "Yoga": [{ key: "leisure", value: "fitness_centre" }, { key: "leisure", value: "sports_centre" }, { key: "name", value: "", nameRegex: "yoga" }],
  "Natação": [{ key: "leisure", value: "swimming_pool" }],
  "Artes marciais": [{ key: "amenity", value: "dojo" }, { key: "leisure", value: "sports_centre" }, { key: "name", value: "", nameRegex: "artes marciais|jiu|judô|judo|karatê|karate|muay|taekwondo" }],
  "Personal trainer": [{ key: "leisure", value: "fitness_centre" }, { key: "leisure", value: "sports_centre" }],
  "Studio de dança": [{ key: "amenity", value: "dance_school" }],
  "Boxe": [{ key: "leisure", value: "fitness_centre" }, { key: "leisure", value: "sports_centre" }, { key: "name", value: "", nameRegex: "boxe|boxing" }],
  // Lazer e Outros
  "Hotel": [{ key: "tourism", value: "hotel" }],
  "Pousada": [{ key: "tourism", value: "guest_house" }],
  "Salão de festas": [{ key: "amenity", value: "events_venue" }],
  "Buffet": [{ key: "amenity", value: "events_venue" }],
  "Locadora": [{ key: "amenity", value: "car_rental" }],
  "Lavanderia": [{ key: "shop", value: "laundry" }],
};
/**
 * Fallback Foursquare (item 29 do lote) para o nicho sem tag honesta
 * no OpenStreetMap (só "Reforço escolar" — os outros 5 nichos que
 * estavam aqui ganharam mapeamento OSM). O valor é o TERMO DE BUSCA em
 * português enviado à Places Search do Foursquare (busca por texto —
 * sem category id inventado). Só é usado quando FSQ_API_KEY existe no
 * servidor; sem a chave, o Hunter devolve erro honesto (nunca dados de
 * demonstração). Nichos com mapeamento OSM retornam null aqui — o
 * Foursquare só entra como ENRIQUECIMENTO opcional nesses casos (ver
 * app/api/hunter/search).
 */
export const NICHE_FSQ_QUERY: Record<string, string> = {
  "Reforço escolar": "reforço escolar",
};
/** Termo de busca do Foursquare para o nicho, ou null se o nicho tem cobertura OSM (ou não existe). */
export function fsqQueryFor(niche: string): string | null {
  return Object.prototype.hasOwnProperty.call(NICHE_FSQ_QUERY, niche) ? NICHE_FSQ_QUERY[niche] : null;
}
