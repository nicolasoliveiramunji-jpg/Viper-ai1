// Marca VIPER — presa em "V" (SVG inline, sem depender de imagem externa).
// Usada no menu, splash e login para a identidade ser sempre a mesma.
export default function ViperMark({ size = 30, className = "", glow = false }: { size?: number; className?: string; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={className}
      style={glow ? { filter: "drop-shadow(0 0 10px rgba(43,240,154,.55))" } : undefined}>
      <path d="M4 6l12 20L28 6l-6 0-6 10.5L10 6z" fill="#2bf09a" />
      <circle cx="16" cy="6.5" r="1.6" fill="#030504" />
    </svg>
  );
}
