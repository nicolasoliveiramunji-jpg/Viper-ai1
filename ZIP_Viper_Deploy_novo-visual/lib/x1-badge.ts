"use client";
// Badge do AURORA X1 no menu: quantos desafios pendentes esperando
// resposta. Quem alimenta é o X1Notifier (poll global); o Nav só lê.
import { useEffect, useState } from "react";

export const X1_CHANGED_EVENT = "aurora-x1-changed";
export const X1_SOUND_KEY = "aurora-x1-sound";

let count = 0;
const listeners = new Set<() => void>();

export function setX1Badge(next: number) {
  const value = Math.max(0, Math.floor(next) || 0);
  if (value === count) return;
  count = value;
  listeners.forEach((fn) => fn());
}

export function useX1Badge(): number {
  const [value, setValue] = useState(count);
  useEffect(() => {
    const fn = () => setValue(count);
    listeners.add(fn);
    fn();
    return () => { listeners.delete(fn); };
  }, []);
  return value;
}

/** Avisa o notificador global pra reconferir já (após aceitar/recusar/desafiar). */
export function notifyX1Changed() {
  try { window.dispatchEvent(new Event(X1_CHANGED_EVENT)); } catch { /* sem window */ }
}

export function x1SoundEnabled(): boolean {
  try { return localStorage.getItem(X1_SOUND_KEY) !== "0"; } catch { return true; }
}
export function setX1SoundEnabled(on: boolean) {
  try { localStorage.setItem(X1_SOUND_KEY, on ? "1" : "0"); } catch { /* ignora */ }
}
