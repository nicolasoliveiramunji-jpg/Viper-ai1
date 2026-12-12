import "./globals.css";
import Nav, { MobileNav } from "../components/Nav";
import TopBar from "../components/TopBar";
import PrefsApplier from "../components/PrefsApplier";
import PwaRegister from "../components/PwaRegister";
import Splash from "../components/Splash";
import OnboardingGate from "../components/OnboardingGate";
import type { Metadata, Viewport } from "next";
import { Unbounded, Manrope, JetBrains_Mono } from "next/font/google";
const display = Unbounded({ subsets: ["latin"], variable: "--font-display" });
const body = Manrope({ subsets: ["latin"], variable: "--font-body" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });
export const metadata: Metadata = {
  title: "Viper AI — Encontre. Pontue. Venda. Publique.",
  description: "Prospecção de empresas sem site profissional e criação de sites com IA.",
  // PWA instalável: o navegador lê o manifest para oferecer "Instalar app".
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "Viper AI", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  other: { "mobile-web-app-capable": "yes" },
};
// Viewport explícito: sem ele, alguns navegadores de celular abrem a página
// em largura de desktop e espremem o layout (menu lateral minúsculo).
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#030504" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${display.variable} ${body.variable} ${mono.variable}`}><body className="min-h-screen antialiased">
      <PwaRegister />
      <PrefsApplier />
      <Splash />
      <OnboardingGate />
      <div className="flex">
        <Nav />
        <main className="flex-1 min-w-0 relative">
          <TopBar />
          <div className="page-enter p-4 md:p-8 pb-[calc(7.5rem+env(safe-area-inset-bottom))] md:pb-8 max-w-6xl mx-auto">{children}</div>
          <MobileNav />
        </main>
      </div>
    </body></html>
  );
}
