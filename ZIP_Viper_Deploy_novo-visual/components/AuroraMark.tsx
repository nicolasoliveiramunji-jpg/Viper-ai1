// Marca AURORA — A angular lâmina ciano→roxo (PNG transparente).
// Nome de arquivo novo (aurora-logo.png) p/ quebrar o cache do V antigo.
// Usada no menu, drawer, splash, login e pagamento.
export default function AuroraMark({ size = 30, className = "", glow = false }: { size?: number; className?: string; glow?: boolean }) {
  return (
    <img src="/aurora-logo.png" alt="AURORA AI" width={size} height={size} draggable={false} aria-hidden="true" decoding="async" className={`transition-transform duration-300 hover:scale-[1.04] ${className}`}
      style={{
        objectFit: "contain",
        flexShrink: 0,
        ...(glow ? { filter: "drop-shadow(0 0 10px rgba(34,211,238,.55)) drop-shadow(0 0 22px rgba(168,85,247,.35))" } : undefined),
      }} />
  );
}
