export const NICHE_GROUPS: { group: string; niches: string[] }[] = [
  { group: "Beleza e Bem-estar", niches: ["Barbearia","Salão de beleza","Estética","Tatuagem","Massagem","Manicure e pedicure","Spa","Depilação","Design de sobrancelha"] },
  { group: "Alimentação", niches: ["Restaurante","Lanchonete","Pizzaria","Padaria","Hamburgueria","Cafeteria","Sorveteria","Marmita","Açaí"] },
  { group: "Saúde", niches: ["Dentista","Clínica médica","Farmácia","Fisioterapia","Psicologia","Nutricionista","Laboratório","Ótica","Veterinária"] },
  { group: "Serviços", niches: ["Mecânica","Lava-jato","Eletricista","Encanador","Chaveiro","Marcenaria","Vidraçaria","Dedetização","Limpeza"] },
  { group: "Comércio", niches: ["Loja de roupas","Mercado","Pet shop","Papelaria","Floricultura","Joalheria","Loja de móveis","Eletrônicos","Calçados"] },
  { group: "Profissional", niches: ["Advocacia","Contabilidade","Arquitetura","Engenharia","Marketing","Consultoria","Imobiliária","Corretora","Fotografia"] },
  { group: "Educação", niches: ["Escola","Curso de inglês","Autoescola","Reforço escolar","Aula de música","Aula de dança","Informática","Idiomas","Pré-vestibular"] },
  { group: "Fitness", niches: ["Academia","Crossfit","Pilates","Yoga","Natação","Artes marciais","Personal trainer","Studio de dança","Boxe"] },
  { group: "Lazer e Outros", niches: ["Hotel","Pousada","Salão de festas","Buffet","Locadora","Lavanderia"] },
];
export const ALL_NICHES = NICHE_GROUPS.flatMap(g => g.niches);
// 78 nichos em 9 grupos: 8 grupos x 9 + 1 grupo x 6 = 78
