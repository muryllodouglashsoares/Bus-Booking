export interface FilterOption<T extends string> { value: T; label: string; count?: number }

interface FilterTabsProps<T extends string> {
  label: string;
  options: FilterOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

/** Filtro segmentado: um grupo de botões com estado pressionado (aria-pressed), que quebra de linha em telas estreitas. */
export function FilterTabs<T extends string>({ label, options, value, onChange }: FilterTabsProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5 rounded-lg border border-line bg-surface p-1 shadow-card">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button key={o.value} type="button" aria-pressed={active} onClick={() => onChange(o.value)}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-semibold transition-colors ${
              active ? 'bg-ops-900 text-white shadow-sm' : 'text-muted hover:bg-brand-50 hover:text-ops-ink'
            }`}>
            {o.label}
            {o.count != null && <span className={`rounded-full px-1.5 text-xs tabular-nums ${active ? 'bg-white/15' : 'bg-brand-50'}`}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
