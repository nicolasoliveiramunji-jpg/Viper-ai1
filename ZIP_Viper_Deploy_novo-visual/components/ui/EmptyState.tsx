export default function EmptyState({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="state-box anim-slide-up">
      <div className="state-icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5" /></svg></div>
      <h3 className="font-bold text-base">{title}</h3>
      {description && <p className="text-sm text-zinc-400 max-w-sm leading-relaxed">{description}</p>}
      {action}
    </div>
  );
}
export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="state-box state-error anim-slide-up" role="alert">
      <div className="state-icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 9v4M12 17h.01M10.3 3.9L2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg></div>
      <h3 className="font-bold text-base">Não foi possível carregar</h3>
      <p className="text-sm text-zinc-400 max-w-sm leading-relaxed">{message}</p>
      {onRetry && <button type="button" className="btn-ghost" onClick={onRetry}>Tentar de novo</button>}
    </div>
  );
}
export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return <div className="space-y-3" role="status" aria-label="Carregando">{Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton h-20 w-full" />)}</div>;
}
