// Nichos de GRUPOS de divulgação — lista própria, bem maior que os 78
// nichos de empresas do Hunter/Studio (lib/niches.ts, intocado).
// Grupo é tema de comunidade: emagrecimento, adestramento, mães,
// afiliados, achadinhos... tudo que o povo procura pra divulgar.
// Quem não achar o tema aqui usa o campo de texto livre da busca.
import { ALL_NICHES } from "./niches";

export const GROUP_NICHE_GROUPS: { group: string; niches: string[] }[] = [
  { group: "Saúde e corpo", niches: ["Emagrecimento", "Dieta e reeducação alimentar", "Fitness e musculação", "Crossfit", "Corrida de rua", "Ciclismo", "Yoga e pilates", "Saúde mental", "Diabetes", "Hipertensão", "Autismo", "TDAH", "Gestantes", "Pós-parto", "Amamentação", "Menopausa", "Suplementos", "Jejum intermitente", "Low carb", "Vegano e vegetariano", "Saúde da mulher", "Saúde do homem", "Idosos e terceira idade", "Fisioterapia e dores", "Estética corporal"] },
  { group: "Pets e animais", niches: ["Adestramento de cães", "Cães e cachorros", "Gatos", "Pets em geral", "Adoção de animais", "Animais perdidos", "Raças de cachorro", "Pássaros", "Peixes e aquário", "Cavalos", "Animais de fazenda", "Veterinária e cuidados pet"] },
  { group: "Mães, família e casa", niches: ["Mães e maternidade", "Mães de primeira viagem", "Bebês e enxoval", "Crianças", "Família", "Donas de casa", "Organização da casa", "Limpeza e faxina", "Decoração", "Reforma e construção", "Jardinagem e plantas", "Horta em casa", "Receitas caseiras", "Culinária", "Confeitaria e bolos", "Marmitas", "Air fryer", "Churrasco"] },
  { group: "Dinheiro e vendas online", niches: ["Afiliados", "Marketing digital", "Renda extra", "Vendas online", "Shopee", "Mercado Livre", "TikTok Shop", "Achadinhos e promoções", "Cupons de desconto", "Dropshipping", "Infoprodutos e ebooks", "Tráfego pago", "Copywriting", "Social media", "Empreendedorismo", "Pequenos negócios", "MEI e autônomos", "Investimentos", "Criptomoedas", "Trabalho em casa / home office", "Freelancer", "Vendas no WhatsApp", "Sites e criação de sites", "Inteligência artificial"] },
  { group: "Compra, venda e cidade", niches: ["Compra e venda local", "Desapego e bazar", "Brechó", "Notícias da cidade", "Bairro e comunidade", "Carros usados", "Motos", "Peças e acessórios auto", "Imóveis à venda", "Aluguel de imóveis", "Empregos e vagas", "Bicos e serviços", "Prestadores de serviço", "Achados e perdidos", "Eventos da cidade", "Feiras e bazares locais"] },
  { group: "Beleza e moda", niches: ["Beleza", "Unhas e manicure", "Cabelo", "Maquiagem", "Skincare", "Moda feminina", "Moda masculina", "Moda infantil", "Perfumes", "Barbearia e barbeiros", "Tatuagem", "Cílios e sobrancelha"] },
  { group: "Estudos e carreira", niches: ["Concursos públicos", "ENEM e vestibular", "Estudos e escola", "Idiomas", "Inglês", "Espanhol", "Programação e tecnologia", "Informática", "Cursos e capacitação", "Carreira e currículo", "OAB e direito", "Medicina e saúde (estudos)", "Professores", "Redação"] },
  { group: "Games e tecnologia", niches: ["Games", "Roblox", "Free Fire", "Minecraft", "Fortnite", "FIFA / EA FC", "PlayStation", "Xbox", "PC gamer", "Celulares e smartphones", "Tecnologia", "Apps e utilidades"] },
  { group: "Esporte e lazer", niches: ["Futebol", "Times de futebol", "Futebol amador / várzea", "Artes marciais", "Pesca", "Camping e trilha", "Viagens e turismo", "Praia", "Música", "Violão e instrumentos", "Filmes e séries", "Animes", "Livros e leitura", "Humor e memes", "Relacionamento", "Solteiros"] },
  { group: "Fé e espiritualidade", niches: ["Igreja e gospel", "Evangélicos", "Católicos", "Espiritualidade", "Tarô e oráculos", "Astrologia e signos", "Umbanda e candomblé", "Espiritismo", "Orações e devocional"] },
  { group: "Artesanato e hobbies", niches: ["Artesanato", "Crochê e tricô", "Costura", "Pintura e desenho", "Fotografia", "DIY / faça você mesmo", "Colecionadores", "Jardinagem", "Cozinha artesanal", "Doces para vender", "Salgados para vender"] },
  { group: "Negócios locais (empresas)", niches: ["Empresas da cidade", "Comércio local", "Restaurantes e delivery", "Pizzarias", "Lanchonetes", "Salões de beleza", "Academias", "Clínicas e dentistas", "Pet shops", "Oficinas e mecânicas", "Lojas de roupas", "Imobiliárias", "Escolas e cursos", "Buffets e festas"] },
];

export const ALL_GROUP_NICHES: string[] = Array.from(
  new Set(GROUP_NICHE_GROUPS.flatMap((g) => g.niches))
);

/** Temas rápidos (chips) — 1 toque preenche a busca. */
export const POPULAR_GROUP_TOPICS = [
  "Emagrecimento",
  "Adestramento de cães",
  "Afiliados",
  "Renda extra",
  "Mães e maternidade",
  "Achadinhos e promoções",
  "Marketing digital",
  "Compra e venda local",
  "Receitas caseiras",
  "Fitness e musculação",
  "Empregos e vagas",
  "Beleza",
];

/**
 * Nicho válido pra salvar grupo: tema de grupo OU nicho antigo de
 * empresa (compatibilidade com grupos já salvos nos 78 nichos).
 */
export function isValidGroupNiche(niche: string): boolean {
  return ALL_GROUP_NICHES.includes(niche) || ALL_NICHES.includes(niche);
}

/** Normaliza pra comparar texto livre (sem acento, minúsculo). */
export function normalizeTopic(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
