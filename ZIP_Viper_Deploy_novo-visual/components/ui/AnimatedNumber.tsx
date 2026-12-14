"use client";
import { useEffect, useRef, useState } from "react";

/** Número que conta até o valor final (real, vindo das props) ao entrar
 *  na tela e desliza do valor anterior quando o valor muda. Respeita
 *  prefers-reduced-motion e a preferência .no-motion (valor direto). */
export default function AnimatedNumber({ value, format, duration = 1150, from = 0 }: { value: number; format?: (n: number) => string; duration?: number; from?: number }) {
  const [shown, setShown] = useState(from);
  const fromRef = useRef(from);
  const raf = useRef<number | null>(null);
  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      ((typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) ||
        document.documentElement.classList.contains("no-motion"));
    if (reduced || duration <= 0 || !Number.isFinite(value)) {
      fromRef.current = value;
      setShown(value);
      return;
    }
    const from = fromRef.current;
    if (from === value) { setShown(value); return; }
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      // easeOutExpo: arranca rápido e pousa suave no número exato.
      const eased = p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
      const current = from + (value - from) * eased;
      fromRef.current = current;
      setShown(current);
      if (p < 1) raf.current = requestAnimationFrame(tick);
      else fromRef.current = value;
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [value, duration]);
  const text = format ? format(shown) : String(Math.round(shown));
  return <span className="mono tabular-nums">{text}</span>;
}
