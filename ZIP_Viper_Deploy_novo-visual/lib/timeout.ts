// Timeout duro para qualquer promessa de rede/dados.
// Motivo (2026-12-09): a Home ficou presa nos esqueletos de carregamento
// para sempre no celular do dono — `useLoad` aguardava `fn()` sem prazo e
// as consultas do Supabase (`getSession`, migração, selects) também não
// tinham prazo. Numa rede móvel instável, uma promessa que nunca resolve
// travava a tela. Com `withTimeout`, tudo que demora demais vira erro
// tratável (a tela mostra conteúdo vazio + "Tentar de novo"), nunca
// esqueleto infinito. A promessa original continua em segundo plano, mas
// o usuário não fica mais esperando por ela.
export class TimeoutError extends Error {
  constructor(message = "Tempo esgotado") {
    super(message);
    this.name = "TimeoutError";
  }
}

export const SLOW_NETWORK_MSG =
  "A conexão demorou demais para responder. Verifique sua internet e toque em tentar de novo.";

export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string = SLOW_NETWORK_MSG
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(message)), ms);
  });
  return Promise.race([
    promise.then(
      (v) => {
        if (timer) clearTimeout(timer);
        return v;
      },
      (e) => {
        if (timer) clearTimeout(timer);
        throw e;
      }
    ),
    timeout,
  ]);
}
