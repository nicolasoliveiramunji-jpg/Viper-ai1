// Servidor — aleatoriedade criptográfica para referências de pagamento
// e caminhos públicos (auditoria 2026-12-14, M7). Math.random é
// previsível: a referência externa é a "senha" que liga pagamento →
// plano, e o caminho público do site/foto/vídeo não pode ser enumerado.
// Nunca importar em componente cliente (usa node:crypto).
import { randomBytes } from "node:crypto";

/** Token hex de `bytes` bytes (padrão 16 = 128 bits). */
export function randomToken(bytes = 16): string {
  return randomBytes(bytes).toString("hex");
}

/** Sufixo curto p/ caminho público: 12 chars hex (48 bits) por padrão. */
export function randomPathSuffix(bytes = 6): string {
  return randomBytes(bytes).toString("hex");
}
