/** Bloco de carregamento com brilho suave. Decorativo: o estado de carregamento é anunciado por quem o usa. */
export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden className={`animate-shimmer rounded-md bg-[linear-gradient(90deg,#e8edf4_25%,#f4f7fb_50%,#e8edf4_75%)] bg-[length:200%_100%] ${className}`} />
  );
}

/** Esqueleto de uma fileira de indicadores. */
export function StatCardsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className={`grid gap-px overflow-hidden rounded-lg border border-line bg-line shadow-card ${count === 3 ? 'grid-cols-3' : 'grid-cols-2 xl:grid-cols-4'}`}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="bg-surface px-5 py-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="mt-3 h-8 w-16" />
        </div>
      ))}
    </div>
  );
}

/** Esqueleto de lista/tabela. */
export function RowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-3 w-1/2" /></div>
          <Skeleton className="hidden h-6 w-20 sm:block" />
        </div>
      ))}
    </div>
  );
}

/** Mensagem de carregamento acessível (leitores de tela) acompanhada do esqueleto. */
export function LoadingRegion({ label, children }: { label: string; children: React.ReactNode }) {
  return <div role="status" aria-live="polite" aria-busy="true"><span className="sr-only">{label}</span>{children}</div>;
}
