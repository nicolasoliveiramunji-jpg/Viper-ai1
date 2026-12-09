"use client";
import { useEffect, useState } from "react";

// Registra o service worker da Viper AI e avisa quando há uma versão nova.
// A atualização nunca é forçada no meio do uso: quando um SW novo fica
// esperando, mostramos um aviso discreto e só recarregamos depois que o
// usuário clica em "Atualizar".
export default function PwaRegister() {
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    let waiting: ServiceWorker | null = null;
    let reloading = false;

    const onControllerChange = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => {
        const checkWaiting = () => {
          if (reg.waiting) {
            waiting = reg.waiting;
            setUpdateReady(true);
          }
        };
        checkWaiting();
        reg.addEventListener("updatefound", () => {
          const next = reg.installing;
          if (!next) return;
          next.addEventListener("statechange", () => {
            if (next.state === "installed" && navigator.serviceWorker.controller) {
              waiting = next;
              setUpdateReady(true);
            }
          });
        });
        // Verifica por atualização a cada abertura de página já é feito pelo
        // navegador; este intervalo cobre sessões longas com o app aberto.
        const timer = window.setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
        return () => window.clearInterval(timer);
      })
      .catch(() => {});

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  function applyUpdate() {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.getRegistration().then((reg) => {
      const worker = reg?.waiting;
      if (worker) {
        worker.postMessage({ type: "SKIP_WAITING" });
      } else {
        window.location.reload();
      }
    });
  }

  if (!updateReady) return null;
  return (
    <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[90] w-[calc(100%-2rem)] max-w-md">
      <div className="card !p-3 flex items-center gap-3 shadow-2xl">
        <span className="pulse-dot shrink-0" aria-hidden="true" />
        <p className="flex-1 min-w-0 text-sm text-zinc-200">
          <b className="text-white">Nova versão da Viper AI disponível.</b>
          <span className="block text-xs text-zinc-400">Atualize para receber as novidades.</span>
        </p>
        <button type="button" onClick={applyUpdate} className="btn !py-2 !px-3 text-sm shrink-0">Atualizar</button>
        <button type="button" onClick={() => setUpdateReady(false)} aria-label="Dispensar atualização" className="shrink-0 text-zinc-500 hover:text-white px-1">✕</button>
      </div>
    </div>
  );
}
