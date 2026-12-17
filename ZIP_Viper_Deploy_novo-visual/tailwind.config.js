/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // "emerald" e "viper" agora apontam para o ciano neon da marca: todas as páginas antigas herdam o novo visual
        emerald: { 300: "#bfe3ec", 400: "#4fb3c9", 500: "#2b93ad", 600: "#147d9c" },
        viper: { 400: "#4fb3c9", 500: "#2b93ad", 600: "#147d9c" },
        aurora: { bg: "#080e1a", panel: "#0d1626", panel2: "#111d31", cyan: "#4fb3c9", blue: "#2f6fb4", purple: "#9385c9", ash: "#93a5bd" },
      },
      borderRadius: { card: "14px", "card-lg": "16px", btn: "10px" },
      boxShadow: {
        card: "0 1px 2px rgba(0,0,0,.35)",
        pop: "0 16px 40px -16px rgba(0,0,0,.65)",
        glow: "0 1px 2px rgba(0,0,0,.35)",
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
          "0%, 100%": { boxShadow: "0 1px 2px rgba(0,0,0,.35)" },
          "50%": { boxShadow: "0 1px 2px rgba(0,0,0,.35)" },
        },
      },
      animation: { sweep: "sweep 4.5s linear infinite", ping2: "ping2 2s ease-out infinite", rise: "rise .35s ease-out both", pop: "anim-pop-in .28s cubic-bezier(.22,1,.36,1) both", "slide-up": "anim-slide-up-in .3s ease-out both", glow: "anim-glow-pulse 2.6s ease-in-out infinite" },
    },
  },
  plugins: [],
};
