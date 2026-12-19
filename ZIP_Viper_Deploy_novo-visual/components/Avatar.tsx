"use client";
import { useEffect, useState } from "react";

/** Avatar com foto ou iniciais. A foto só aparece depois de carregar —
 *  enquanto carrega (ou se falhar) ficam as iniciais, nunca o alt quebrado. */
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
  const [state, setState] = useState<"loading" | "ok" | "broken">("loading");
  useEffect(() => setState("loading"), [src]);
  const initial = (name || "?").trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full border border-cyan-400/40 font-bold shadow-[0_0_18px_-6px_rgba(34,211,238,0.65)] ${className}`}
      style={{
        width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.42)),
        background: "linear-gradient(135deg, rgba(34,211,238,.35), rgba(37,99,235,.35) 55%, rgba(147,51,234,.4))",
        color: "#e0f7ff",
      }}
      aria-hidden={!src || state !== "ok"}
    >
      {initial}
      {src && state !== "broken" && (
        <img
          src={src}
          alt={name ? `Foto de ${name}` : "Foto de perfil"}
          referrerPolicy="no-referrer"
          onLoad={() => setState("ok")}
          onError={() => setState("broken")}
          className="absolute inset-0 h-full w-full object-cover transition-opacity duration-200"
          style={{ opacity: state === "ok" ? 1 : 0 }}
        />
      )}
    </span>
  );
}
