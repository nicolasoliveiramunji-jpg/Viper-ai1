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
  return (
    <div className={`relative w-full shrink-0 overflow-hidden bg-[#06122b] ${compact ? "h-32" : "h-40 sm:h-44"}`}>
      {/* Placeholder AURORA (fica atrás da foto; se a foto falhar, ele aparece) */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 140% at 15% 0%, rgba(34,211,238,.38) 0%, transparent 55%), radial-gradient(120% 140% at 90% 110%, rgba(168,85,247,.42) 0%, transparent 55%), linear-gradient(135deg, #0a1e46 0%, #06122b 55%, #160b38 100%)",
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
      {photoUrl && photoKind === "profile" ? (
        <>
          {/* Foto de perfil/logo: fundo borrado da mesma imagem + logo
              inteira no centro (sem esticar/cortar a marca). */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photoUrl} alt="" aria-hidden="true" loading="lazy"
            className="absolute inset-0 h-full w-full scale-125 object-cover opacity-50 blur-xl"
            onError={(e) => { e.currentTarget.style.display = "none"; }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photoUrl} alt={`Foto de ${name}`} loading="lazy"
            className="absolute left-1/2 top-1/2 h-[78%] aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/40 object-cover shadow-[0_16px_40px_-12px_rgba(0,0,0,.85)]"
            onError={(e) => { e.currentTarget.style.display = "none"; }} />
        </>
      ) : photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photoUrl}
          alt={`Foto de ${name}`}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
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
