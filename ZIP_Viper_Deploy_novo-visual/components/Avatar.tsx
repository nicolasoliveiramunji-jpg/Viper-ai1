"use client";
import { useEffect, useState } from "react";

/** Avatar com foto ou iniciais (fallback honesto, sem imagem inventada). */
export default function Avatar({
  name,
  src,
  size = 36,
  className = "",
}: {
  name?: string | null;
  src?: string | null;
  size?: number;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  const initial = (name || "?").trim().charAt(0).toUpperCase() || "?";
  if (src && !broken) {
    return (
      <img
        src={src}
        alt={name ? `Foto de ${name}` : "Foto de perfil"}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={`shrink-0 rounded-full border border-cyan-400/40 object-cover shadow-[0_0_18px_-6px_rgba(34,211,238,0.65)] ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`avatar grid shrink-0 place-items-center rounded-full font-bold ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.42)) }}
    >
      {initial}
    </span>
  );
}
