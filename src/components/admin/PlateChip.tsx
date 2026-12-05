/** Placa do veículo, no formato de uma placa (faixa azul + caracteres em destaque). */
export function PlateChip({ plate }: { plate: string }) {
  return (
    <span className="inline-flex items-stretch overflow-hidden rounded-sm border border-ops-line-strong bg-white font-mono text-xs font-bold tracking-widest text-ops-ink shadow-sm">
      <span aria-hidden className="w-1.5 bg-ops-800" />
      <span className="px-2 py-0.5">{plate}</span>
    </span>
  );
}
