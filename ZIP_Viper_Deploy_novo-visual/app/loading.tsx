// Carregamento de rota em PT-BR (F-14): skeleton no padrão Aurora
// enquanto a página monta, sem tela branca nem texto em inglês.
export default function Loading() {
  return (
    <div className="page-enter space-y-4 py-2" role="status" aria-label="Carregando página">
      <div className="space-y-2">
        <div className="skeleton h-4 w-32" aria-hidden="true" />
        <div className="skeleton h-8 w-64 max-w-full" aria-hidden="true" />
        <div className="skeleton h-4 w-96 max-w-full" aria-hidden="true" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-32 w-full" aria-hidden="true" />
        ))}
      </div>
      <div className="skeleton h-48 w-full" aria-hidden="true" />
      <span className="sr-only">Carregando…</span>
    </div>
  );
}
