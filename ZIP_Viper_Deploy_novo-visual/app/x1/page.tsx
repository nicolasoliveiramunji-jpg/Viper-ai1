"use client";
// AURORA X1 — página própria no menu. Duelo entre membros:
// quem registrar a primeira venda depois do aceite, ganha.
import PageHeader from "../../components/ui/PageHeader";
import Duels from "../../components/Duels";

export default function X1Page() {
  return (
    <div className="page-enter space-y-5">
      <PageHeader
        eyebrow="AURORA X1"
        title="Duelo de vendas ⚔️"
        description="Desafia outro membro: quem registrar a primeira venda depois do aceite, ganha. Sem aposta, só honra."
      />
      <Duels />
    </div>
  );
}
