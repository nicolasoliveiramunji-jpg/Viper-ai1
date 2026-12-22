"use client";
import type { ReactNode } from "react";

/**
 * Topo visual do card de empresa (layout em grade pedido pelo Nicolas):
 * foto REAL da fonte quando existe; sem foto, placeholder bonito
 * AURORA (gradiente dark blue/cyan/purple + inicial + nicho) —
 * nunca foto inventada/de outra empresa.
 */
export default function LeadMedia({
  name,
  niche,
  photoUrl,
  photoKind,
  children,
  compact = false,
}: {
  name: string;
  niche?: string;
  photoUrl?: string;
  photoKind?: "photo" | "profile";
  children?: ReactNode;
  compact?: boolean;
}) {
  const initial = (name.trim()[0] ?? "A").toUpperCase();
  // Foto externa passa pelo proxy da AURORA (a CSP bloqueia img-src
  // de domínio qualquer e o card ficava sem foto).
  const src = photoUrl && /^https?:\/\//i.test(photoUrl)
    ? `/api/lead-photo?u=${encodeURIComponent(photoUrl)}`
    : photoUrl;
  // Fallback bonito por nicho: paleta muda com o nicho, sem emoji e
  // sem fingir que é foto da empresa.
  const palettes = [
    "radial-gradient(120% 140% at 15% 0%, rgba(34,211,238,.42) 0%, transparent 55%), radial-gradient(120% 140% at 90% 110%, rgba(168,85,247,.45) 0%, transparent 55%), linear-gradient(135deg, #0a1e46 0%, #06122b 55%, #160b38 100%)",
    "radial-gradient(120% 140% at 85% 0%, rgba(59,130,246,.45) 0%, transparent 55%), radial-gradient(120% 140% at 10% 110%, rgba(34,211,238,.38) 0%, transparent 55%), linear-gradient(135deg, #071a3d 0%, #06122b 55%, #0b1e4b 100%)",
    "radial-gradient(120% 140% at 15% 100%, rgba(168,85,247,.45) 0%, transparent 55%), radial-gradient(120% 140% at 90% 0%, rgba(59,130,246,.42) 0%, transparent 55%), linear-gradient(135deg, #160b38 0%, #06122b 55%, #0a1e46 100%)",
  ];
  const nicheKey = (niche ?? name).toLowerCase();
  const palette = palettes[nicheKey.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % palettes.length];
  return (
    <div className={`relative w-full shrink-0 overflow-hidden bg-[#06122b] ${compact ? "h-32" : "h-40 sm:h-44"}`}>
      {/* Placeholder AURORA (fica atrás da foto; se a foto falhar, ele aparece) */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background: palette,
        }}
      >
        <span className="absolute -right-4 -top-8 select-none text-[150px] font-black leading-none text-white/[0.07]">
          {initial}
        </span>
        <span className="absolute bottom-3 left-4 flex items-center gap-2.5">
          <span className="grid h-11 w-11 place-items-center rounded-2xl border border-cyan-300/40 bg-cyan-400/15 text-lg font-black text-cyan-100 shadow-[0_10px_24px_-10px_rgba(34,211,238,.9)]">
            {initial}
          </span>
          {niche ? (
            <span className="max-w-[180px] truncate text-[12px] font-bold uppercase tracking-wider text-cyan-100/80">
              {niche}
            </span>
          ) : null}
        </span>
      </div>
      {src ? (
        // Foto da empresa como BANNER: cobre o espaço inteiro do topo
        // do card (object-cover, sem bola/círculo) — pedido do Nicolas.
        // Vale pra foto de perfil/logo também.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          referrerPolicy="no-referrer"
          alt={`Foto de ${name}`}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover object-center transition duration-500 group-hover:scale-[1.04]"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      ) : null}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 to-transparent"
      />
      {children}
    </div>
  );
}
