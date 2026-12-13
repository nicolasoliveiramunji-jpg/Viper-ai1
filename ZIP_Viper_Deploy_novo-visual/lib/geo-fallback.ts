// Fallback enxuto do Hunter mundial: usado só se a base aberta
// dr5hn (countries-states-cities-database) estiver indisponível.
// Não substitui a base completa — a tela avisa quando está em fallback.
export type GeoCountry = { code: string; name: string; englishName: string; capital?: string };
export type GeoState = { id: number; name: string; englishName?: string; code?: string; type?: string; level?: string | null; parentId?: number | null };
export type GeoCity = { name: string; population?: number | null };

export const FALLBACK_COUNTRIES: GeoCountry[] = [
  ["BR", "Brasil", "Brazil", "Brasília"], ["PT", "Portugal", "Portugal", "Lisbon"],
  ["US", "Estados Unidos", "United States", "Washington"], ["CA", "Canadá", "Canada", "Ottawa"],
  ["MX", "México", "Mexico", "Mexico City"], ["AR", "Argentina", "Argentina", "Buenos Aires"],
  ["CL", "Chile", "Chile", "Santiago"], ["CO", "Colômbia", "Colombia", "Bogotá"],
  ["PE", "Peru", "Peru", "Lima"], ["UY", "Uruguai", "Uruguay", "Montevideo"],
  ["PY", "Paraguai", "Paraguay", "Asunción"], ["BO", "Bolívia", "Bolivia", "Sucre"],
  ["VE", "Venezuela", "Venezuela", "Caracas"], ["EC", "Equador", "Ecuador", "Quito"],
  ["ES", "Espanha", "Spain", "Madrid"], ["FR", "França", "France", "Paris"],
  ["IT", "Itália", "Italy", "Rome"], ["DE", "Alemanha", "Germany", "Berlin"],
  ["GB", "Reino Unido", "United Kingdom", "London"], ["IE", "Irlanda", "Ireland", "Dublin"],
  ["NL", "Países Baixos", "Netherlands", "Amsterdam"], ["BE", "Bélgica", "Belgium", "Brussels"],
  ["CH", "Suíça", "Switzerland", "Bern"], ["AT", "Áustria", "Austria", "Vienna"],
  ["PL", "Polônia", "Poland", "Warsaw"], ["GR", "Grécia", "Greece", "Athens"],
  ["TR", "Turquia", "Turkey", "Ankara"], ["RU", "Rússia", "Russia", "Moscow"],
  ["UA", "Ucrânia", "Ukraine", "Kyiv"], ["SE", "Suécia", "Sweden", "Stockholm"],
  ["NO", "Noruega", "Norway", "Oslo"], ["DK", "Dinamarca", "Denmark", "Copenhagen"],
  ["FI", "Finlândia", "Finland", "Helsinki"], ["AU", "Austrália", "Australia", "Canberra"],
  ["NZ", "Nova Zelândia", "New Zealand", "Wellington"], ["JP", "Japão", "Japan", "Tokyo"],
  ["CN", "China", "China", "Beijing"], ["KR", "Coreia do Sul", "South Korea", "Seoul"],
  ["IN", "Índia", "India", "New Delhi"], ["ID", "Indonésia", "Indonesia", "Jakarta"],
  ["TH", "Tailândia", "Thailand", "Bangkok"], ["VN", "Vietnã", "Vietnam", "Hanoi"],
  ["PH", "Filipinas", "Philippines", "Manila"], ["MY", "Malásia", "Malaysia", "Kuala Lumpur"],
  ["SG", "Singapura", "Singapore", "Singapore"], ["AE", "Emirados Árabes Unidos", "United Arab Emirates", "Abu Dhabi"],
  ["SA", "Arábia Saudita", "Saudi Arabia", "Riyadh"], ["IL", "Israel", "Israel", "Jerusalem"],
  ["EG", "Egito", "Egypt", "Cairo"], ["MA", "Marrocos", "Morocco", "Rabat"],
  ["NG", "Nigéria", "Nigeria", "Abuja"], ["KE", "Quênia", "Kenya", "Nairobi"],
  ["ZA", "África do Sul", "South Africa", "Pretoria"], ["AO", "Angola", "Angola", "Luanda"],
  ["MZ", "Moçambique", "Mozambique", "Maputo"],
].map(([code, name, englishName, capital]) => ({ code, name, englishName, capital }));

const states = (rows: Array<[number, string, string]>): GeoState[] =>
  rows.map(([id, name, code]) => ({ id, name, englishName: name, code, level: "1", parentId: null }));

export const FALLBACK_STATES: Record<string, GeoState[]> = {
  US: states([[1400, "Alabama", "AL"], [1401, "Alaska", "AK"], [1403, "Arizona", "AZ"], [1404, "Arkansas", "AR"], [1408, "California", "CA"], [1411, "Florida", "FL"], [1412, "Georgia", "GA"], [1419, "Massachusetts", "MA"], [1424, "New Jersey", "NJ"], [1425, "New York", "NY"], [1436, "Pennsylvania", "PA"], [1442, "Texas", "TX"], [1447, "Washington", "WA"]]),
  PT: states([[2220, "Aveiro", "01"], [2222, "Braga", "03"], [2225, "Coimbra", "06"], [2226, "Évora", "07"], [2227, "Faro", "08"], [2228, "Lisboa", "11"], [2243, "Porto", "13"], [2248, "Setúbal", "15"]]),
  ES: states([[5325, "Andaluzia", "AN"], [5331, "Catalunha", "CT"], [5334, "Galiza", "GA"], [5338, "Madrid", "MD"], [5340, "Valência", "VC"]]),
  GB: states([[9001, "England", "ENG"], [9002, "Scotland", "SCT"], [9003, "Wales", "WLS"], [9004, "Northern Ireland", "NIR"]]),
  FR: states([[9101, "Île-de-France", "IDF"], [9102, "Provence-Alpes-Côte d'Azur", "PAC"], [9103, "Auvergne-Rhône-Alpes", "ARA"]]),
  DE: states([[9201, "Berlin", "BE"], [9202, "Bayern", "BY"], [9203, "Nordrhein-Westfalen", "NW"]]),
};

const cities = (names: string[]): GeoCity[] => names.map(name => ({ name }));
export const FALLBACK_CITIES: Record<string, GeoCity[]> = {
  US: cities(["New York", "Los Angeles", "Chicago", "Houston", "Phoenix", "Miami", "Orlando", "Boston", "Seattle", "San Francisco", "Austin", "Dallas", "Atlanta", "Las Vegas", "Washington"]),
  PT: cities(["Lisboa", "Porto", "Braga", "Coimbra", "Faro", "Aveiro", "Évora", "Setúbal", "Cascais", "Sintra"]),
  ES: cities(["Madrid", "Barcelona", "Valencia", "Sevilla", "Bilbao", "Málaga", "Alicante", "Granada", "Zaragoza", "Palma"]),
  GB: cities(["London", "Manchester", "Birmingham", "Liverpool", "Leeds", "Glasgow", "Edinburgh", "Bristol", "Cardiff", "Belfast"]),
  FR: cities(["Paris", "Marseille", "Lyon", "Toulouse", "Nice", "Nantes", "Bordeaux", "Lille", "Strasbourg", "Montpellier"]),
  DE: cities(["Berlin", "Hamburg", "München", "Köln", "Frankfurt am Main", "Stuttgart", "Düsseldorf", "Leipzig", "Dortmund", "Essen"]),
  IT: cities(["Roma", "Milano", "Napoli", "Torino", "Palermo", "Genova", "Bologna", "Firenze", "Venezia", "Verona"]),
  CA: cities(["Toronto", "Montréal", "Vancouver", "Calgary", "Edmonton", "Ottawa", "Winnipeg", "Québec", "Hamilton", "Kitchener"]),
  MX: cities(["Ciudad de México", "Guadalajara", "Monterrey", "Puebla", "Tijuana", "León", "Juárez", "Zapopan", "Mérida", "Cancún"]),
  AR: cities(["Buenos Aires", "Córdoba", "Rosario", "Mendoza", "La Plata", "San Miguel de Tucumán", "Mar del Plata", "Salta", "Santa Fe", "San Juan"]),
  AU: cities(["Sydney", "Melbourne", "Brisbane", "Perth", "Adelaide", "Gold Coast", "Canberra", "Newcastle", "Wollongong", "Hobart"]),
  JP: cities(["Tokyo", "Yokohama", "Osaka", "Nagoya", "Sapporo", "Fukuoka", "Kawasaki", "Kobe", "Kyoto", "Saitama"]),
};
