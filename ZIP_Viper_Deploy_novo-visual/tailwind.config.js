/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // "emerald" e "viper" agora apontam para o ciano neon da marca: todas as páginas antigas herdam o novo visual
        emerald: { 300: "#a5f3fc", 400: "#22d3ee", 500: "#06b6d4", 600: "#0891b2" },
        viper: { 400: "#22d3ee", 500: "#06b6d4", 600: "#0891b2" },
        aurora: { bg: "#020617", panel: "#071426", panel2: "#0a1830", cyan: "#22d3ee", blue: "#2563eb", purple: "#a855f7", ash: "#8ba3c4" },
      },
      borderRadius: { card: "20px", "card-lg": "24px", btn: "13px" },
      boxShadow: {
        card: "inset 0 1px 0 rgba(255,255,255,.06), 0 22px 44px -26px rgba(0,0,0,.85)",
        pop: "0 28px 56px -20px rgba(0,0,0,.9), 0 0 40px -14px rgba(34,211,238,.35)",
        glow: "0 10px 30px -10px rgba(37,99,235,.65)",
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        body: ["var(--font-body)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      keyframes: {
        sweep: { to: { transform: "rotate(360deg)" } },
        ping2: { "0%": { transform: "scale(1)", opacity: ".7" }, "100%": { transform: "scale(3.2)", opacity: "0" } },
        rise: { from: { opacity: "0", transform: "translateY(8px)" }, to: { opacity: "1", transform: "none" } },
        // Espelhos das classes .anim-* de globals.css (mesmos valores).
        "anim-pop-in": { from: { opacity: "0", transform: "scale(.96)" }, to: { opacity: "1", transform: "scale(1)" } },
        "anim-slide-up-in": { from: { opacity: "0", transform: "translateY(12px)" }, to: { opacity: "1", transform: "none" } },
        "anim-glow-pulse": {
          "0%, 100%": { boxShadow: "0 0 0 1px rgba(255,255,255,.18) inset, 0 8px 28px -8px rgba(34,211,238,.55)" },
          "50%": { boxShadow: "0 0 0 1px rgba(255,255,255,.18) inset, 0 8px 34px -6px rgba(34,211,238,.85), 0 0 22px -4px rgba(34,211,238,.55)" },
        },
      },
      animation: { sweep: "sweep 4.5s linear infinite", ping2: "ping2 2s ease-out infinite", rise: "rise .35s ease-out both", pop: "anim-pop-in .28s cubic-bezier(.22,1,.36,1) both", "slide-up": "anim-slide-up-in .3s ease-out both", glow: "anim-glow-pulse 2.6s ease-in-out infinite" },
    },
  },
  plugins: [],
};
