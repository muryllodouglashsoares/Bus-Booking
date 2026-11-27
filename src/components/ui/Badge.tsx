const tones = {
  neutral: 'bg-brand-50 text-brand-800',
  success: 'bg-success-bg text-success',
  warning: 'bg-accent-100 text-brand-900',
  danger: 'bg-danger-bg text-danger',
} as const;

export function Badge({ tone = 'neutral', children }: { tone?: keyof typeof tones; children: string }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
}
