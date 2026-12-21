"use client";
import { useEffect, useRef, useState } from "react";
import type { Lead } from "../lib/score";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";

export type HunterMapMode = "mundi" | "radar";
export type HunterMapPin = { r: Lead & { score?: number }; s: { score: number } };

/** Emoji de cada nicho — o pin no mapa é o nicho (pizzaria = 🍕). */
export const NICHE_EMOJI: Record<string, string> = {
  "Barbearia": "💈", "Salão de beleza": "💇", "Estética": "✨", "Tatuagem": "🎨", "Massagem": "💆",
  "Manicure e pedicure": "💅", "Spa": "🧖", "Depilação": "🪒", "Design de sobrancelha": "👁️",
  "Restaurante": "🍽️", "Lanchonete": "🍔", "Pizzaria": "🍕", "Padaria": "🥐", "Hamburgueria": "🍔",
  "Cafeteria": "☕", "Sorveteria": "🍦", "Marmita": "🍱", "Açaí": "🫐",
  "Dentista": "🦷", "Clínica médica": "🩺", "Farmácia": "💊", "Fisioterapia": "🦴", "Psicologia": "🧠",
  "Nutricionista": "🥗", "Laboratório": "🔬", "Ótica": "👓", "Veterinária": "🐾",
  "Mecânica": "🔧", "Lava-jato": "🚗", "Eletricista": "⚡", "Encanador": "🔩", "Chaveiro": "🔑",
  "Marcenaria": "🪵", "Vidraçaria": "🪟", "Dedetização": "🐜", "Limpeza": "🧹",
  "Loja de roupas": "👕", "Mercado": "🛒", "Pet shop": "🐶", "Papelaria": "✏️", "Floricultura": "🌸",
  "Joalheria": "💎", "Loja de móveis": "🛋️", "Eletrônicos": "📱", "Calçados": "👟",
  "Advocacia": "⚖️", "Contabilidade": "🧮", "Arquitetura": "📐", "Engenharia": "🏗️", "Marketing": "📣",
  "Consultoria": "💼", "Imobiliária": "🏠", "Corretora": "📈", "Fotografia": "📸",
  "Escola": "🎓", "Curso de inglês": "🇬🇧", "Autoescola": "🚙", "Reforço escolar": "📚",
  "Aula de música": "🎵", "Aula de dança": "💃", "Informática": "💻", "Idiomas": "🌎", "Pré-vestibular": "📝",
  "Academia": "🏋️", "Crossfit": "🏋️", "Pilates": "🧘", "Yoga": "🧘", "Natação": "🏊",
  "Artes marciais": "🥋", "Personal trainer": "💪", "Studio de dança": "🩰", "Boxe": "🥊",
  "Hotel": "🏨", "Pousada": "🛏️", "Salão de festas": "🎉", "Buffet": "🍰", "Locadora": "🚘", "Lavanderia": "🧺",
};
export const nicheEmoji = (niche: string) => NICHE_EMOJI[niche] ?? "📍";

const esc = (v: string) => v.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
function hash(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }

/** Geocodifica a cidade escolhida (Nominatim) com cache no aparelho. */
async function geocodeCity(query: string): Promise<{ lat: number; lon: number } | null> {
  const key = `aurora-geo:${query.toLowerCase()}`;
  try {
    const hit = window.localStorage.getItem(key);
    if (hit) return JSON.parse(hit);
  } catch { /* sem cache: busca direto */ }
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`);
    const data = await res.json();
    const lat = Number(data?.[0]?.lat), lon = Number(data?.[0]?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    try { window.localStorage.setItem(key, JSON.stringify({ lat, lon })); } catch { /* ok */ }
    return { lat, lon };
  } catch { return null; }
}

export default function HunterMap({
  mode, pins, niche, placeQuery, center, teleportSignal, onSelect,
}: {
  mode: HunterMapMode;
  pins: HunterMapPin[];
  niche: string;
  /** "Cidade, UF, País" escolhidos nos filtros (para teleportar). */
  placeQuery: string;
  /** Centro real da última busca, quando a API devolveu. */
  center?: { lat: number; lon: number } | null;
  /** Incrementa a cada clique em Teleportar. */
  teleportSignal: number;
  onSelect: (pin: HunterMapPin) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState("");
  const pinsRef = useRef(pins); pinsRef.current = pins;
  const onSelectRef = useRef(onSelect); onSelectRef.current = onSelect;

  // Cria o mapa uma vez; mundi e radar reusam a mesma instância.
  // Leaflet vem do bundle (npm), sem CDN: a CSP do app bloqueia script
  // externo e o mapa não carregava no celular.
  useEffect(() => {
    if (!boxRef.current || mapRef.current) return;
    let dead = false;
    // Import dinâmico: Leaflet usa window e quebra o prerender (SSR).
    import("leaflet").then(mod => {
      const L = mod.default;
      leafletRef.current = L;
      if (dead || !boxRef.current || mapRef.current) return;
      try {
      const map = L.map(boxRef.current, {
        worldCopyJump: true, minZoom: 2, maxZoom: 18,
        zoomControl: true, attributionControl: true,
      }).setView([-14.2, -51.9], 3);
      // Tiles OpenStreetMap padrão (grátis, sem chave — CARTO passou a
      // exigir API key e mostrava "API KEY REQUIRED" no mapa). O visual
      // escuro azulado vem do filtro CSS em .aurora-map .leaflet-tile.
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);
      layerRef.current = L.layerGroup().addTo(map);
      // Nome dos continentes: visível no zoom afastado, some ao aproximar.
      const continents: [string, number, number][] = [
        ["América do Norte", 48, -102], ["América do Sul", -16, -59],
        ["África", 6, 20], ["Europa", 50, 16], ["Ásia", 46, 88], ["Oceania", -25, 134],
      ];
      const continentLayer = L.layerGroup(continents.map(([name, lat, lon]) =>
        L.marker([lat, lon], {
          interactive: false, keyboard: false,
          icon: L.divIcon({ className: "aurora-continent-wrap", html: `<span class="aurora-continent">${name}</span>`, iconSize: [0, 0] }),
        })));
      const syncContinents = () => {
        if (map.getZoom() <= 4) { if (!map.hasLayer(continentLayer)) continentLayer.addTo(map); }
        else if (map.hasLayer(continentLayer)) map.removeLayer(continentLayer);
      };
      map.on("zoomend", syncContinents);
      syncContinents();
      mapRef.current = map;
      setReady(true);
      setTimeout(() => map.invalidateSize(), 60);
      setTimeout(() => map.invalidateSize(), 400);
      } catch { if (!dead) setFailed(true); }
    }).catch(() => { if (!dead) setFailed(true); });
    return () => { dead = true; };
  }, []);

  // Modo: mundi = zoom livre nos pins; radar = mundo inteiro.
  useEffect(() => {
    const map = mapRef.current; if (!map || !ready) return;
    if (mode === "radar") map.flyTo([18, 0], 2, { duration: 1.4 });
    else if (pinsRef.current.length) fitPins();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, ready]);

  function pinLatLon(pin: HunterMapPin, base: { lat: number; lon: number } | null) {
    const { r } = pin;
    if (typeof r.lat === "number" && typeof r.lon === "number") return { lat: r.lat, lon: r.lon, real: true };
    if (!base) return null;
    // Sem coordenada da fonte: espalha ao redor do centro da cidade
    // buscada (posição aproximada, marcada como tal no popup).
    const h = hash(r.id + r.name);
    const angle = (h % 360) * (Math.PI / 180);
    const dist = 0.008 + ((h >> 9) % 100) / 100 * 0.035;
    return { lat: base.lat + Math.sin(angle) * dist, lon: base.lon + Math.cos(angle) * dist / Math.max(0.35, Math.cos(base.lat * Math.PI / 180)), real: false };
  }

  function fitPins() {
    const map = mapRef.current, L = leafletRef.current;
    if (!map || !L) return;
    const pts = pinsRef.current.map(p => pinLatLon(p, center ?? null)).filter(Boolean) as { lat: number; lon: number }[];
    if (pts.length === 1) map.flyTo([pts[0].lat, pts[0].lon], 13, { duration: 1.4 });
    else if (pts.length > 1) map.flyToBounds(L.latLngBounds(pts.map(p => [p.lat, p.lon])), { padding: [36, 36], maxZoom: 14, duration: 1.4 });
    else if (center) map.flyTo([center.lat, center.lon], 12, { duration: 1.4 });
  }

  // Pins a partir dos resultados reais (filtrados) da busca.
  useEffect(() => {
    const map = mapRef.current, layer = layerRef.current, L = leafletRef.current;
    if (!map || !layer || !L || !ready) return;
    layer.clearLayers();
    let placed = 0, approx = 0;
    for (const pin of pins) {
      const pos = pinLatLon(pin, center ?? null);
      if (!pos) continue;
      placed++; if (!pos.real) approx++;
      const emoji = nicheEmoji(pin.r.niche || niche);
      const icon = L.divIcon({
        className: "aurora-pin-wrap",
        html: `<span class="aurora-pin${mode === "radar" ? " aurora-pin-radar" : ""}" title="${esc(pin.r.name)}">${emoji}</span>`,
        iconSize: [34, 34], iconAnchor: [17, 17],
      });
      const marker = L.marker([pos.lat, pos.lon], { icon, title: pin.r.name });
      marker.bindPopup(
        `<div class="aurora-popup"><b>${emoji} ${esc(pin.r.name)}</b>` +
        `<span>${esc(pin.r.niche)} · score ${pin.s.score}</span>` +
        (pin.r.address ? `<span>${esc(pin.r.address)}</span>` : "") +
        (pin.r.phone ? `<span>📞 ${esc(pin.r.phone)}</span>` : "") +
        (pos.real ? "" : `<span class="aurora-popup-approx">posição aproximada na cidade</span>`) +
        `<button type="button" data-aurora-lead="${esc(pin.r.id)}">Ver detalhes</button></div>`,
      );
      marker.on("popupopen", (e: any) => {
        const btn = e.popup.getElement()?.querySelector("[data-aurora-lead]");
        btn?.addEventListener("click", () => onSelectRef.current(pin), { once: true });
      });
      marker.addTo(layer);
    }
    setStatus(pins.length
      ? `${placed} ${placed === 1 ? "empresa" : "empresas"} no mapa${approx ? ` · ${approx} com posição aproximada` : ""}`
      : mode === "radar" ? "Radar no mundo inteiro — escolha nicho, cidade, estado e país e busque." : "Dê zoom no mundo ou teleporte pra cidade escolhida.");
    if (mode === "mundi" && placed) fitPins();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins, center, mode, ready, niche]);

  // Teleportar: voa até a cidade escolhida nos filtros.
  useEffect(() => {
    if (!teleportSignal || !ready) return;
    const map = mapRef.current; if (!map) return;
    const target = center && placeQuery ? null : center;
    (async () => {
      setStatus(`Teleportando pra ${placeQuery || "cidade escolhida"}…`);
      const dest = (await geocodeCity(placeQuery)) ?? target;
      if (!dest) { setStatus("Não achei essa cidade no mapa — confira cidade/estado/país."); return; }
      map.flyTo([dest.lat, dest.lon], mode === "radar" ? 11 : 13, { duration: 2.2 });
      setStatus(`Você está em ${placeQuery}. Busque empresas pra ver os pins ${nicheEmoji(niche)} aqui.`);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teleportSignal]);

  return (
    <div className="card overflow-hidden fade-up" aria-label={mode === "radar" ? "Radar de empresas no mundo" : "Mapa mundi de empresas"}>
      <div className="relative">
        <div ref={boxRef} className="aurora-map h-[420px] w-full sm:h-[520px]" role="application" aria-label="Mapa de empresas encontradas" />
        {mode === "radar" && <div className="aurora-radar" aria-hidden="true"><span /></div>}
        {!ready && !failed && (
          <div className="absolute inset-0 grid place-items-center bg-[#020617]/80 text-sm font-semibold text-cyan-200">
            Carregando mapa…
          </div>
        )}
        {failed && (
          <div className="absolute inset-0 grid place-items-center bg-[#020617]/90 px-6 text-center text-sm text-zinc-300">
            O mapa não carregou agora (conexão?). A lista de empresas continua funcionando abaixo.
          </div>
        )}
        <div className="pointer-events-none absolute left-3 top-3 z-[500] rounded-xl border border-cyan-400/30 bg-[#020617]/85 px-3 py-2 backdrop-blur">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">
            {mode === "radar" ? "📡 Radar AURORA" : "🌍 Mapa Mundi"} · {nicheEmoji(niche)} {niche}
          </p>
          <p className="mt-0.5 max-w-[260px] text-[12px] leading-snug text-zinc-300">{status}</p>
        </div>
        <div className="pointer-events-none absolute bottom-3 left-3 z-[500] rounded-xl border border-cyan-400/30 bg-[#020617]/85 px-3 py-2 text-[11px] font-semibold leading-snug text-zinc-200 backdrop-blur">
          🔍 Zoom: pinça / scroll / botões + −<br />
          ✋ Arrasta pra mover · Toca no pin pra ver a empresa
        </div>
      </div>
    </div>
  );
}
