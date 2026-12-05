import { useId, type InputHTMLAttributes } from 'react';

/** Interruptor (checkbox com papel de switch) com rótulo e descrição. */
export function Toggle({ label, description, className = '', ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type' | 'role'> & { label: string; description?: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className={`flex cursor-pointer items-start gap-3 rounded-md border border-line bg-surface p-3.5 transition-colors hover:border-brand-300 ${className}`}>
      <span className="relative mt-0.5 inline-flex h-6 w-11 shrink-0">
        <input id={id} type="checkbox" role="switch" className="peer absolute inset-0 size-full cursor-pointer appearance-none rounded-full bg-ops-line-strong transition-colors checked:bg-ops-cyan focus-visible:outline-3 focus-visible:outline-offset-2" {...props} />
        <span aria-hidden className="pointer-events-none absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ops-ink">{label}</span>
        {description && <span className="block text-sm text-muted">{description}</span>}
      </span>
    </label>
  );
}
