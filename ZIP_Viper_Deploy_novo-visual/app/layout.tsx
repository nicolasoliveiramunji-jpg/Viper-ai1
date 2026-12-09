import "./globals.css";
import Nav, { MobileNav } from "../components/Nav";
import TopBar from "../components/TopBar";
import PrefsApplier from "../components/PrefsApplier";
import Splash from "../components/Splash";
import OnboardingGate from "../components/OnboardingGate";
import type { Metadata, Viewport } from "next";
import { Unbounded, Manrope, JetBrains_Mono } from "next/font/google";
const display = Unbounded({ subsets: ["latin"], variable: "--font-display" });
const body = Manrope({ subsets: ["latin"], variable: "--font-body" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });
export const metadata: Metadata = { title: "Viper AI — Encontre. Pontue. Venda. Publique.", description: "Prospecção de empresas sem site profissional e criação de sites com IA." };
// Viewport explícito: sem ele, alguns navegadores de celular abrem a página
// em largura de desktop e espremem o layout (menu lateral minúsculo).
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${display.variable} ${body.variable} ${mono.variable}`}><body className="min-h-screen">
      <PrefsApplier />
      <Splash />
      <OnboardingGate />
      <div className="flex">
        <Nav />
        <main className="flex-1 min-w-0">
          <TopBar />
          <div className="page-enter p-4 md:p-8 pb-28 md:pb-8 max-w-6xl mx-auto">{children}</div>
          <MobileNav />
        </main>
      </div>
    </body></html>
  );
}
