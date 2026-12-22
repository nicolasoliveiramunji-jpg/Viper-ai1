// Service worker da AURORA AI — PWA instalável.
// Regras de segurança (não afrouxar):
//  - NUNCA intercepta chamadas de API (/api/*), Supabase ou qualquer origem
//    externa: pagamentos, login e sessão passam sempre direto pela rede.
//  - Navegações (HTML): network-first — a página exibida é sempre a versão
//    atual do servidor. Só usa o cache como fallback quando NÃO há rede
//    (offline básico), e o cache é atualizado a cada navegação com rede.
//  - Cache (stale-while-revalidate) só para assets estáticos do MESMO
//    domínio e sem query: chunks com hash (/_next/static/*), ícones,
//    imagens e o manifest. Chunks do Next têm hash no nome e são imutáveis,
//    então não há risco de servir JS/CSS velho como se fosse novo.
//  - Cache versionado: ao ativar uma versão nova, os caches antigos são
//    apagados. A nova versão assume imediatamente (skipWaiting + claim) e
//    o app recarrega UMA vez sozinho para ela (PwaRegister.tsx, com trava
//    contra loop). NÃO há botão nem aviso manual de atualização.
// v6 (2026-12-22): menu do celular ganhou AURORA Live em destaque;
// bump força o PWA instalado a baixar a versão nova e limpar cache velho.
const VERSION = "aurora-pwa-v6";
const STATIC_CACHE = `aurora-static-${VERSION}`;
const PAGE_CACHE = `aurora-pages-${VERSION}`;

// Prefixos de assets estáticos do mesmo domínio que podem ir para o cache.
const STATIC_PREFIXES = ["/_next/static/", "/icons/", "/aurora-logo", "/aurora-hero", "/aurora-favicon", "/favicon.ico"];

function isStaticAsset(url) {
  if (url.search) return false; // nada com query string
  return STATIC_PREFIXES.some((p) => url.pathname.startsWith(p));
}

self.addEventListener("install", (event) => {
  // Assume o controle assim que instalar (não espera fechar as abas).
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Apaga caches de versões antigas.
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k !== STATIC_CACHE && k !== PAGE_CACHE).map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  // Só GET, só mesmo domínio. Todo o resto passa direto (APIs, Supabase,
  // Google, pagamentos, POSTs, etc. nunca são tocados por este SW).
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Navegação (HTML): rede primeiro, cache só como fallback offline.
  // CORRIGIDO (2026-12-09): a busca na rede agora tem prazo de 10 s —
  // numa rede móvel travada, o fetch podia ficar pendurado para sempre
  // e a página nunca montava. Ao estourar, cai para o cache (se houver)
  // ou devolve o erro, em vez de pendurar a navegação.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        try {
          const res = await fetch(request, { signal: controller.signal });
          clearTimeout(timer);
          if (res && res.ok) {
            const cache = await caches.open(PAGE_CACHE);
            cache.put(request, res.clone()).catch(() => {});
          }
          return res;
        } catch (e) {
          clearTimeout(timer);
          const cached = await caches.match(request, { ignoreSearch: true });
          if (cached) return cached;
          throw e;
        }
      })()
    );
    return;
  }

  // Asset estático: stale-while-revalidate (responde rápido, atualiza em
  // segundo plano). Só guarda respostas OK.
  if (isStaticAsset(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((res) => {
            if (res && res.ok) cache.put(request, res.clone()).catch(() => {});
            return res;
          })
          .catch(() => null);
        if (cached) {
          network.catch(() => {});
          return cached;
        }
        const res = await network;
        if (res) return res;
        throw new Error("offline");
      })()
    );
  }
  // Qualquer outro GET do mesmo domínio (ex.: /login com query): rede pura.
});
