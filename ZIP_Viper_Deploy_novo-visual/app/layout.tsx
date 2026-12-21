import "./globals.css";
import AppShell from "../components/AppShell";
import PrefsApplier from "../components/PrefsApplier";
import PwaRegister from "../components/PwaRegister";
import Splash from "../components/Splash";
import OnboardingGate from "../components/OnboardingGate";
import { THEME_INIT_SCRIPT } from "../lib/theme";
import type { Metadata, Viewport } from "next";
import { Unbounded, Manrope, JetBrains_Mono } from "next/font/google";
const display = Unbounded({ subsets: ["latin"], variable: "--font-display" });
const body = Manrope({ subsets: ["latin"], variable: "--font-body" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });
export const metadata: Metadata = {
  title: "AURORA AI — Encontre. Pontue. Venda. Publique.",
  description: "Prospecção de empresas sem site profissional e criação de sites com IA.",
  // PWA instalável: o navegador lê o manifest para oferecer "Instalar app".
  manifest: "/manifest.json",
  // Domínio oficial (auditoria 2026-12-14, M11/F-10): OG/canonical no
  // aurora-ai-app, não no domínio antigo do Viper.
  metadataBase: new URL("https://aurora-ai-app.vercel.app"),
  openGraph: {
    title: "AURORA AI — Encontre. Pontue. Venda. Publique.",
    description: "Prospecte empresas, crie sites e cardápios com IA.",
    type: "website",
    images: [{ url: "/aurora-og.jpg", width: 1200, height: 630, alt: "AURORA AI" }],
  },
  twitter: { card: "summary_large_image", title: "AURORA AI", description: "Prospecte empresas, crie sites e cardápios com IA.", images: ["/aurora-og.jpg"] },
  appleWebApp: { capable: true, title: "AURORA AI", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/aurora-logo-natal.svg", type: "image/svg+xml" },
      { url: "/aurora-favicon.png", sizes: "64x64", type: "image/png" },
      { url: "/icons/aurora-icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/aurora-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/aurora-apple-touch-icon.png",
  },
  other: { "mobile-web-app-capable": "yes" },
};
// Viewport explícito: sem ele, alguns navegadores de celular abrem a página
// em largura de desktop e espremem o layout (menu lateral minúsculo).
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#020617" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" data-theme="dark" suppressHydrationWarning className={`${display.variable} ${body.variable} ${mono.variable}`}><head><script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} /></head><body className="min-h-screen antialiased">
      <PwaRegister />
      <PrefsApplier />
      <Splash />
      <OnboardingGate>
        <AppShell>{children}</AppShell>
      </OnboardingGate>
    </body></html>
  );
}
