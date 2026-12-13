import PaymentReturn from "../../../components/PaymentReturn";
import AuroraMark from "../../../components/AuroraMark";
export const dynamic = "force-dynamic";

/** Retorno do checkout (pendente): moldura premium em volta do
    PaymentReturn — a conferência do pagamento e a ativação do plano
    continuam inteiras dentro dele. */
export default function PagamentoPendente() {
  return (
    <div className="page-enter mx-auto w-full max-w-md px-1 pt-2 sm:pt-6">
      <header className="fade-up mb-5 flex flex-col items-center text-center">
        <div className="splash-mark" style={{ width: "3rem", height: "3rem" }}>
          <AuroraMark size={26} glow />
        </div>
        <p className="mt-2.5 text-[.68rem] font-extrabold tracking-[.28em] text-zinc-500">AURORA.AI · RETORNO DO PAGAMENTO</p>
      </header>
      <div className="fade-up-1">
        <PaymentReturn outcome="pending" />
      </div>
      <p className="hint mt-5 text-center fade-up-2">Retorno seguro do checkout — o plano só é ativado depois da confirmação do gateway.</p>
    </div>
  );
}
