// Marca AURORA — V alternativo com corte de presa (PNG, sem depender de SVG).
// Usada no menu, splash e login para a identidade ser sempre a mesma.
export default function ViperMark({ size = 30, className = "", glow = false }: { size?: number; className?: string; glow?: boolean }) {
  return (
    <img src="/viper-logo.png" alt="AURORA AI" width={size} height={size} draggable={false} aria-hidden="true" decoding="async" className={`transition-transform duration-300 hover:scale-[1.04] ${className}`}
      style={{
        objectFit: "contain",
        flexShrink: 0,
        ...(glow ? { filter: "drop-shadow(0 0 10px rgba(34,211,238,.55))" } : undefined),
      }} />
  );
}
