/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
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
