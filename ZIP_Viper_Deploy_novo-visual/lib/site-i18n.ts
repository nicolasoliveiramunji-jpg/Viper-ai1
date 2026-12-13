// Idiomas dos SITES gerados pelo VIPER Studio (modelos prontos + IA).
// A interface da plataforma continua PT-BR; isto aqui é só o texto que
// aparece DENTRO do site da empresa. Sem dependências: pode ser
// importado pelo cliente (Studio), pelos templates e pela geração IA.

export type SiteLang = "pt" | "en" | "es" | "fr" | "de" | "it";

export const SITE_LANGUAGES: { code: SiteLang; label: string; htmlLang: string; name: string }[] = [
  { code: "pt", label: "Português (Brasil)", htmlLang: "pt-BR", name: "português brasileiro (PT-BR)" },
  { code: "en", label: "Inglês (EUA e outros países)", htmlLang: "en", name: "inglês" },
  { code: "es", label: "Espanhol", htmlLang: "es", name: "espanhol" },
  { code: "fr", label: "Francês", htmlLang: "fr", name: "francês" },
  { code: "de", label: "Alemão", htmlLang: "de", name: "alemão" },
  { code: "it", label: "Italiano", htmlLang: "it", name: "italiano" },
];

export function isSiteLang(v: unknown): v is SiteLang {
  return v === "pt" || v === "en" || v === "es" || v === "fr" || v === "de" || v === "it";
}
export function htmlLangFor(lang: SiteLang): string {
  return SITE_LANGUAGES.find((l) => l.code === lang)?.htmlLang ?? "pt-BR";
}
export function languageNameFor(lang: SiteLang): string {
  return SITE_LANGUAGES.find((l) => l.code === lang)?.name ?? "português brasileiro (PT-BR)";
}

export interface SiteStrings {
  tabs: { home: string; services: string; about: string; reviews: string; faq: string; hours: string; contact: string };
  bookWhatsApp: string;
  chatWhatsApp: string;
  viewServices: string;
  ourServices: string;
  servicesIntro: string;
  aboutTitle: string;
  differentialsTitle: string;
  differentials: [string, string][];
  howItWorksTitle: string;
  howItWorks: string[];
  galleryTitle: string;
  reviewsTitle: string;
  reviewsInvite: string;
  reviewsInviteSub: string;
  faqTitle: string;
  faq: [string, string][];
  hoursTitle: string;
  hoursNote: string;
  hoursDefault: string[];
  contactTitle: string;
  contactSub: string;
  illustrativePhotos: string;
  locationLabel: string;
  footerNote: string;
}

export const SITE_STRINGS: Record<SiteLang, SiteStrings> = {
  pt: {
    tabs: { home: "Início", services: "Serviços", about: "Sobre", reviews: "Avaliações", faq: "Perguntas", hours: "Horários", contact: "Contato" },
    bookWhatsApp: "Agendar pelo WhatsApp",
    chatWhatsApp: "Chamar no WhatsApp",
    viewServices: "Ver serviços",
    ourServices: "Nossos serviços",
    servicesIntro: "Escolha o serviço ideal e agende em poucos toques pelo WhatsApp.",
    aboutTitle: "Sobre nós",
    differentialsTitle: "Por que escolher a gente",
    differentials: [
      ["Agendamento fácil", "Chame no WhatsApp, escolha o melhor horário e pronto."],
      ["Atendimento com hora marcada", "Seu horário reservado, sem espera desnecessária."],
      ["Perto de você", "Atendimento na sua região, com facilidade para chegar."],
    ],
    howItWorksTitle: "Como funciona",
    howItWorks: ["Escolha o serviço que você quer", "Chame no WhatsApp e agende seu horário", "Chegue no horário combinado e aproveite"],
    galleryTitle: "Galeria",
    reviewsTitle: "Avaliações",
    reviewsInvite: "As avaliações dos clientes aparecem aqui",
    reviewsInviteSub: "Já foi atendido pela gente? Conte como foi pelo WhatsApp — sua opinião ajuda outras pessoas a nos conhecer.",
    faqTitle: "Perguntas frequentes",
    faq: [
      ["Como faço para agendar?", "É só chamar no WhatsApp, dizer o serviço que você quer e escolher o melhor horário."],
      ["Preciso agendar antes ou posso chegar direto?", "Recomendamos agendar pelo WhatsApp para garantir seu horário. Chame a gente e confirmamos a disponibilidade."],
      ["Quais formas de pagamento vocês aceitam?", "Chame no WhatsApp que confirmamos as formas de pagamento aceitas antes do atendimento."],
      ["Onde vocês ficam?", "Atendemos na região indicada neste site. Chame no WhatsApp para receber a localização exata."],
    ],
    hoursTitle: "Horários de funcionamento",
    hoursNote: "Confirme o horário do dia pelo WhatsApp antes de sair de casa.",
    hoursDefault: ["Segunda a sexta — horário a confirmar", "Sábado — horário a confirmar", "Domingo — fechado ou a confirmar"],
    contactTitle: "Fale com a gente",
    contactSub: "Chame no WhatsApp e tire suas dúvidas ou agende seu horário.",
    illustrativePhotos: "Fotos ilustrativas do segmento.",
    locationLabel: "Localização",
    footerNote: "Todos os direitos reservados.",
  },
  en: {
    tabs: { home: "Home", services: "Services", about: "About", reviews: "Reviews", faq: "FAQ", hours: "Hours", contact: "Contact" },
    bookWhatsApp: "Book on WhatsApp",
    chatWhatsApp: "Chat on WhatsApp",
    viewServices: "View services",
    ourServices: "Our services",
    servicesIntro: "Pick the right service and book in a few taps on WhatsApp.",
    aboutTitle: "About us",
    differentialsTitle: "Why choose us",
    differentials: [
      ["Easy booking", "Message us on WhatsApp, pick the best time, and you're set."],
      ["Appointments on time", "Your slot is reserved — no unnecessary waiting."],
      ["Close to you", "Local service that's easy to get to."],
    ],
    howItWorksTitle: "How it works",
    howItWorks: ["Choose the service you want", "Message us on WhatsApp and book your time", "Show up at your appointment and enjoy"],
    galleryTitle: "Gallery",
    reviewsTitle: "Reviews",
    reviewsInvite: "Customer reviews will appear here",
    reviewsInviteSub: "Visited us already? Tell us how it went on WhatsApp — your opinion helps others find us.",
    faqTitle: "Frequently asked questions",
    faq: [
      ["How do I book?", "Just message us on WhatsApp, tell us the service you want, and pick the best time."],
      ["Do I need an appointment, or can I walk in?", "We recommend booking on WhatsApp to guarantee your slot. Message us and we'll confirm availability."],
      ["What payment methods do you accept?", "Message us on WhatsApp and we'll confirm the accepted payment methods before your visit."],
      ["Where are you located?", "We serve the area shown on this site. Message us on WhatsApp for the exact location."],
    ],
    hoursTitle: "Opening hours",
    hoursNote: "Please confirm today's hours on WhatsApp before heading over.",
    hoursDefault: ["Monday to Friday — hours to be confirmed", "Saturday — hours to be confirmed", "Sunday — closed or to be confirmed"],
    contactTitle: "Get in touch",
    contactSub: "Message us on WhatsApp with questions or to book your appointment.",
    illustrativePhotos: "Illustrative photos of this type of business.",
    locationLabel: "Location",
    footerNote: "All rights reserved.",
  },
  es: {
    tabs: { home: "Inicio", services: "Servicios", about: "Nosotros", reviews: "Opiniones", faq: "Preguntas", hours: "Horarios", contact: "Contacto" },
    bookWhatsApp: "Reservar por WhatsApp",
    chatWhatsApp: "Escribir por WhatsApp",
    viewServices: "Ver servicios",
    ourServices: "Nuestros servicios",
    servicesIntro: "Elige el servicio ideal y reserva en pocos toques por WhatsApp.",
    aboutTitle: "Sobre nosotros",
    differentialsTitle: "Por qué elegirnos",
    differentials: [
      ["Reserva fácil", "Escríbenos por WhatsApp, elige el mejor horario y listo."],
      ["Citas puntuales", "Tu horario reservado, sin esperas innecesarias."],
      ["Cerca de ti", "Atención en tu zona, fácil de llegar."],
    ],
    howItWorksTitle: "Cómo funciona",
    howItWorks: ["Elige el servicio que quieres", "Escríbenos por WhatsApp y reserva tu horario", "Llega a tu cita y disfruta"],
    galleryTitle: "Galería",
    reviewsTitle: "Opiniones",
    reviewsInvite: "Las opiniones de los clientes aparecerán aquí",
    reviewsInviteSub: "¿Ya nos visitaste? Cuéntanos cómo te fue por WhatsApp: tu opinión ayuda a que otras personas nos conozcan.",
    faqTitle: "Preguntas frecuentes",
    faq: [
      ["¿Cómo hago una reserva?", "Solo escríbenos por WhatsApp, dinos el servicio que quieres y elige el mejor horario."],
      ["¿Necesito reservar o puedo llegar directamente?", "Recomendamos reservar por WhatsApp para garantizar tu horario. Escríbenos y confirmamos la disponibilidad."],
      ["¿Qué formas de pago aceptan?", "Escríbenos por WhatsApp y te confirmamos las formas de pago antes de tu visita."],
      ["¿Dónde están ubicados?", "Atendemos en la zona indicada en este sitio. Escríbenos por WhatsApp para recibir la ubicación exacta."],
    ],
    hoursTitle: "Horarios de atención",
    hoursNote: "Confirma el horario de hoy por WhatsApp antes de salir.",
    hoursDefault: ["Lunes a viernes — horario por confirmar", "Sábado — horario por confirmar", "Domingo — cerrado o por confirmar"],
    contactTitle: "Contáctanos",
    contactSub: "Escríbenos por WhatsApp para resolver tus dudas o reservar tu horario.",
    illustrativePhotos: "Fotos ilustrativas del rubro.",
    locationLabel: "Ubicación",
    footerNote: "Todos los derechos reservados.",
  },
  fr: {
    tabs: { home: "Accueil", services: "Services", about: "À propos", reviews: "Avis", faq: "Questions", hours: "Horaires", contact: "Contact" },
    bookWhatsApp: "Réserver sur WhatsApp",
    chatWhatsApp: "Discuter sur WhatsApp",
    viewServices: "Voir les services",
    ourServices: "Nos services",
    servicesIntro: "Choisissez le service idéal et réservez en quelques touches sur WhatsApp.",
    aboutTitle: "À propos de nous",
    differentialsTitle: "Pourquoi nous choisir",
    differentials: [
      ["Réservation facile", "Écrivez-nous sur WhatsApp, choisissez le meilleur horaire, et c'est fait."],
      ["Rendez-vous à l'heure", "Votre créneau est réservé, sans attente inutile."],
      ["Près de chez vous", "Un service local, facile d'accès."],
    ],
    howItWorksTitle: "Comment ça marche",
    howItWorks: ["Choisissez le service souhaité", "Écrivez-nous sur WhatsApp et réservez votre horaire", "Venez à l'heure convenue et profitez-en"],
    galleryTitle: "Galerie",
    reviewsTitle: "Avis",
    reviewsInvite: "Les avis des clients apparaîtront ici",
    reviewsInviteSub: "Vous êtes déjà venu chez nous ? Racontez-nous sur WhatsApp — votre avis aide les autres à nous découvrir.",
    faqTitle: "Questions fréquentes",
    faq: [
      ["Comment réserver ?", "Écrivez-nous simplement sur WhatsApp, dites-nous le service souhaité et choisissez le meilleur horaire."],
      ["Faut-il réserver ou puis-je venir directement ?", "Nous recommandons de réserver sur WhatsApp pour garantir votre créneau. Écrivez-nous et nous confirmerons la disponibilité."],
      ["Quels moyens de paiement acceptez-vous ?", "Écrivez-nous sur WhatsApp et nous confirmerons les moyens de paiement acceptés avant votre visite."],
      ["Où êtes-vous situés ?", "Nous desservons la zone indiquée sur ce site. Écrivez-nous sur WhatsApp pour l'adresse exacte."],
    ],
    hoursTitle: "Horaires d'ouverture",
    hoursNote: "Confirmez les horaires du jour sur WhatsApp avant de partir.",
    hoursDefault: ["Lundi à vendredi — horaires à confirmer", "Samedi — horaires à confirmer", "Dimanche — fermé ou à confirmer"],
    contactTitle: "Contactez-nous",
    contactSub: "Écrivez-nous sur WhatsApp pour vos questions ou pour réserver.",
    illustrativePhotos: "Photos illustratives du secteur.",
    locationLabel: "Adresse",
    footerNote: "Tous droits réservés.",
  },
  de: {
    tabs: { home: "Start", services: "Leistungen", about: "Über uns", reviews: "Bewertungen", faq: "Fragen", hours: "Öffnungszeiten", contact: "Kontakt" },
    bookWhatsApp: "Per WhatsApp buchen",
    chatWhatsApp: "Per WhatsApp schreiben",
    viewServices: "Leistungen ansehen",
    ourServices: "Unsere Leistungen",
    servicesIntro: "Wählen Sie die passende Leistung und buchen Sie mit wenigen Tipps per WhatsApp.",
    aboutTitle: "Über uns",
    differentialsTitle: "Warum wir",
    differentials: [
      ["Einfach buchen", "Schreiben Sie uns per WhatsApp, wählen Sie die beste Zeit – fertig."],
      ["Termine ohne Wartezeit", "Ihr Termin ist reserviert, kein unnötiges Warten."],
      ["In Ihrer Nähe", "Lokaler Service, leicht zu erreichen."],
    ],
    howItWorksTitle: "So funktioniert es",
    howItWorks: ["Wählen Sie die gewünschte Leistung", "Schreiben Sie uns per WhatsApp und buchen Sie Ihren Termin", "Kommen Sie zum vereinbarten Termin und genießen Sie"],
    galleryTitle: "Galerie",
    reviewsTitle: "Bewertungen",
    reviewsInvite: "Kundenbewertungen erscheinen hier",
    reviewsInviteSub: "Waren Sie schon bei uns? Erzählen Sie es uns per WhatsApp – Ihre Meinung hilft anderen, uns zu finden.",
    faqTitle: "Häufige Fragen",
    faq: [
      ["Wie kann ich buchen?", "Schreiben Sie uns einfach per WhatsApp, nennen Sie die gewünschte Leistung und wählen Sie die beste Zeit."],
      ["Brauche ich einen Termin oder kann ich spontan kommen?", "Wir empfehlen eine Buchung per WhatsApp, damit Ihr Termin sicher ist. Schreiben Sie uns, wir bestätigen die Verfügbarkeit."],
      ["Welche Zahlungsarten akzeptieren Sie?", "Schreiben Sie uns per WhatsApp, wir bestätigen die akzeptierten Zahlungsarten vor Ihrem Besuch."],
      ["Wo befinden Sie sich?", "Wir sind in der auf dieser Seite angegebenen Gegend. Schreiben Sie uns per WhatsApp für die genaue Adresse."],
    ],
    hoursTitle: "Öffnungszeiten",
    hoursNote: "Bitte bestätigen Sie die heutigen Zeiten per WhatsApp, bevor Sie losfahren.",
    hoursDefault: ["Montag bis Freitag — Zeiten zu bestätigen", "Samstag — Zeiten zu bestätigen", "Sonntag — geschlossen oder zu bestätigen"],
    contactTitle: "Kontakt",
    contactSub: "Schreiben Sie uns per WhatsApp bei Fragen oder zur Terminbuchung.",
    illustrativePhotos: "Beispielfotos dieser Branche.",
    locationLabel: "Standort",
    footerNote: "Alle Rechte vorbehalten.",
  },
  it: {
    tabs: { home: "Home", services: "Servizi", about: "Chi siamo", reviews: "Recensioni", faq: "Domande", hours: "Orari", contact: "Contatti" },
    bookWhatsApp: "Prenota su WhatsApp",
    chatWhatsApp: "Scrivici su WhatsApp",
    viewServices: "Vedi i servizi",
    ourServices: "I nostri servizi",
    servicesIntro: "Scegli il servizio ideale e prenota in pochi tocchi su WhatsApp.",
    aboutTitle: "Chi siamo",
    differentialsTitle: "Perché sceglierci",
    differentials: [
      ["Prenotazione facile", "Scrivici su WhatsApp, scegli l'orario migliore e il gioco è fatto."],
      ["Appuntamenti puntuali", "Il tuo orario è riservato, senza attese inutili."],
      ["Vicino a te", "Servizio nella tua zona, facile da raggiungere."],
    ],
    howItWorksTitle: "Come funziona",
    howItWorks: ["Scegli il servizio che desideri", "Scrivici su WhatsApp e prenota il tuo orario", "Presentati all'orario concordato e rilassati"],
    galleryTitle: "Galleria",
    reviewsTitle: "Recensioni",
    reviewsInvite: "Le recensioni dei clienti appariranno qui",
    reviewsInviteSub: "Sei già stato da noi? Raccontaci com'è andata su WhatsApp: la tua opinione aiuta gli altri a conoscerci.",
    faqTitle: "Domande frequenti",
    faq: [
      ["Come posso prenotare?", "Scrivici su WhatsApp, dicci il servizio che desideri e scegli l'orario migliore."],
      ["Devo prenotare o posso venire direttamente?", "Consigliamo di prenotare su WhatsApp per garantire il tuo orario. Scrivici e confermeremo la disponibilità."],
      ["Quali metodi di pagamento accettate?", "Scrivici su WhatsApp e ti confermeremo i metodi di pagamento accettati prima della visita."],
      ["Dove vi trovate?", "Operiamo nella zona indicata su questo sito. Scrivici su WhatsApp per la posizione esatta."],
    ],
    hoursTitle: "Orari di apertura",
    hoursNote: "Conferma gli orari di oggi su WhatsApp prima di uscire.",
    hoursDefault: ["Lunedì a venerdì — orari da confermare", "Sabato — orari da confermare", "Domenica — chiuso o da confermare"],
    contactTitle: "Contattaci",
    contactSub: "Scrivici su WhatsApp per domande o per prenotare il tuo appuntamento.",
    illustrativePhotos: "Foto illustrative del settore.",
    locationLabel: "Posizione",
    footerNote: "Tutti i diritti riservati.",
  },
};

function normalizeCountryName(v: string | undefined | null): string {
  return (v ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

const PT_COUNTRIES = new Set(["brasil", "brazil", "portugal", "angola", "mocambique", "mozambique", "cabo verde", "guine-bissau", "sao tome e principe", "timor-leste"]);
const ES_COUNTRIES = new Set(["espanha", "spain", "mexico", "argentina", "chile", "colombia", "peru", "venezuela", "equador", "ecuador", "bolivia", "paraguai", "paraguay", "uruguai", "uruguay", "cuba", "republica dominicana", "dominican republic", "guatemala", "honduras", "el salvador", "nicaragua", "costa rica", "panama", "porto rico", "puerto rico"]);
const FR_COUNTRIES = new Set(["franca", "france", "belgica", "belgium"]);
const DE_COUNTRIES = new Set(["alemanha", "germany", "austria", "suica", "switzerland"]);
const IT_COUNTRIES = new Set(["italia", "italy"]);

/**
 * Idioma padrão do site a partir do país do negócio (Hunter mundial).
 * Sem país informado → português (padrão da plataforma). País conhecido
 * fora das listas (EUA, Reino Unido, Japão…) → inglês.
 */
export function languageForCountry(country: string | undefined | null): SiteLang {
  const c = normalizeCountryName(country);
  if (!c) return "pt";
  if (PT_COUNTRIES.has(c)) return "pt";
  if (ES_COUNTRIES.has(c)) return "es";
  if (IT_COUNTRIES.has(c)) return "it";
  if (c === "alemanha" || c === "germany" || c === "austria") return "de";
  if (FR_COUNTRIES.has(c)) return "fr";
  if (DE_COUNTRIES.has(c)) return "de";
  return "en";
}
