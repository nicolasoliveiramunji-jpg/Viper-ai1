/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // "emerald" e "viper" agora apontam para o verde-veneno da marca: todas as páginas antigas herdam o novo visual
        emerald: { 300: "#8dffcc", 400: "#2bf09a", 500: "#17c97d", 600: "#0e9f62" },
        viper: { 400: "#2bf09a", 500: "#17c97d", 600: "#0e9f62" },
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
      },
      animation: { sweep: "sweep 4.5s linear infinite", ping2: "ping2 2s ease-out infinite", rise: "rise .35s ease-out both" },
    },
  },
  plugins: [],
};
