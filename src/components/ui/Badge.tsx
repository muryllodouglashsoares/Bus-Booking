const tones = {
  neutral: 'bg-brand-50 text-brand-800',
  success: 'bg-success-bg text-success',
  warning: 'bg-accent-100 text-brand-900',
  danger: 'bg-danger-bg text-danger',
  info: 'bg-info-bg text-info',
} as const;

const dots = {
  neutral: 'bg-brand-300',
  success: 'bg-success',
  warning: 'bg-accent-600',
  danger: 'bg-danger',
  info: 'bg-info',
} as const;

/** `dot` acrescenta um indicador de cor antes do texto (usado nas tabelas administrativas); o texto continua sendo o sinal principal. */
export function Badge({ tone = 'neutral', dot = false, children }: { tone?: keyof typeof tones; dot?: boolean; children: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>
      {dot && <span aria-hidden className={`size-1.5 rounded-full ${dots[tone]}`} />}
      {children}
    </span>
  );
}
