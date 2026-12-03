import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';

const control =
  'min-h-11 w-full rounded-md border border-line bg-surface px-3 text-base text-ink placeholder:text-muted/70 focus:border-brand-700';

interface FieldShellProps {
  label: string;
  error?: string | null;
  hint?: string;
  children: (ids: { id: string; describedBy?: string; invalid: boolean }) => ReactNode;
}

function FieldShell({ label, error, hint, children }: FieldShellProps) {
  const id = useId();
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-ink">{label}</label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-sm text-danger">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  label: string;
  error?: string | null;
  hint?: string;
  /** Elemento posicionado à direita dentro do campo (ex.: botão de mostrar senha). */
  trailing?: ReactNode;
};

export function Field({ label, error, hint, trailing, className = '', ...props }: InputProps) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {({ id, describedBy, invalid }) => {
        const input = (
          <input id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined}
            className={`${control} ${invalid ? 'border-danger' : ''} ${trailing ? 'pr-12' : ''} ${className}`} {...props} />
        );
        return trailing ? (
          <div className="relative">
            {input}
            <div className="absolute inset-y-0 right-0 flex items-center">{trailing}</div>
          </div>
        ) : input;
      }}
    </FieldShell>
  );
}

type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> & { label: string; error?: string | null; hint?: string };

export function SelectField({ label, error, hint, children, className = '', ...props }: SelectProps) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {({ id, describedBy, invalid }) => (
        <select id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined}
          className={`${control} ${invalid ? 'border-danger' : ''} ${className}`} {...props}>
          {children}
        </select>
      )}
    </FieldShell>
  );
}
