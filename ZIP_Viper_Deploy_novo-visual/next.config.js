/** @type {import('next').NextConfig} */

// Headers de segurança (auditoria 2026-12-14, A5): segunda camada atrás
// da sessão Supabase em localStorage e contra clickjacking (a plataforma
// não pode ser embutida em iframe alheio).
// CSP compatível com o app real, conferido no código:
//  - script: 'self' + 'unsafe-inline' (bootstrap inline do Next + script
//    de tema em app/layout.tsx) + YouTube IFrame API
//    (www.youtube.com/iframe_api, lib/youtube.ts);
//  - frame: só o player do YouTube (música);
//  - connect: Supabase (REST/Auth/Realtime wss) + oEmbed do YouTube
//    (components/MusicToggle.tsx);
//  - img/media: Supabase Storage (fotos/avatar/vídeos do Shop),
//    thumbnails do YouTube, data:/blob: (QR Code, prévias locais);
//  - Hunter mapa: tiles CARTO/OSM em img-src e geocode Nominatim em
//    connect-src (Leaflet é bundled via npm, sem CDN — CSP bloqueava);
//  - form-action 'self': nenhum formulário do app posta para fora
//    (checkout é redirect de navegação, não form).
// /sites/* (sites/cardápios publicados) fica FORA: aquela rota já serve
// CSP própria e mais estrita (script-src 'none' + form-action wa.me).
const isDev = process.env.NODE_ENV === "development";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://www.youtube.com https://s.ytimg.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co https://i.ytimg.com https://*.ytimg.com https://*.basemaps.cartocdn.com https://tile.openstreetmap.org",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://www.youtube.com https://nominatim.openstreetmap.org",
  "frame-src https://www.youtube.com https://www.youtube-nocookie.com",
  "media-src 'self' blob: https://*.supabase.co",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
];

const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        // Tudo, menos /sites/* (CSP própria da rota publicada).
        source: "/((?!sites(?:/|$)).*)",
        headers: securityHeaders,
      },
      {
        // PWA: sw.js e manifest NUNCA podem vir de cache HTTP velho —
        // é assim que atualização vira "outro app". Sempre revalidar.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/manifest.json",
        headers: [{ key: "Cache-Control", value: "no-cache, must-revalidate" }],
      },
    ];
  },
  experimental: {
    // AURORA Shop: ffmpeg-static (binário ~80 MB) e msedge-tts rodam só
    // no servidor. Sem external + tracing includes, o binário do
    // ffmpeg e as fontes das legendas não entram no bundle da função
    // na Vercel e a geração quebra em produção.
    serverComponentsExternalPackages: ["ffmpeg-static", "msedge-tts"],
    outputFileTracingIncludes: {
      "/api/shop/generate": ["./node_modules/ffmpeg-static/ffmpeg", "./assets/fonts/**"],
    },
  },
};
module.exports = nextConfig;
