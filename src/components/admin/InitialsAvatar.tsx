const palette = [
  'bg-ops-cyan-soft text-ops-cyan-dark',
  'bg-info-bg text-info',
  'bg-success-bg text-success',
  'bg-accent-100 text-accent-600',
  'bg-brand-100 text-ops-800',
  'bg-danger-bg text-danger',
] as const;

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** Avatar com as iniciais; a cor é derivada do nome, então o mesmo registro tem sempre a mesma identificação visual. */
export function InitialsAvatar({ name, size = 'md', inactive = false }: { name: string; size?: 'sm' | 'md' | 'lg'; inactive?: boolean }) {
  const sizes = { sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-12 text-base' } as const;
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${sizes[size]} ${inactive ? 'bg-brand-50 text-muted' : palette[hash(name) % palette.length]}`}>
      {initialsOf(name)}
    </span>
  );
}
