import type { ButtonHTMLAttributes } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
type Size = 'md' | 'sm';

const base =
  'inline-flex items-center justify-center gap-2 rounded-md font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50';

const sizes: Record<Size, string> = {
  md: 'min-h-11 px-5 text-base',
  sm: 'min-h-9 px-3.5 text-sm',
};

const variants: Record<Variant, string> = {
  primary: 'bg-accent-500 text-brand-900 hover:bg-accent-400',
  secondary: 'border border-brand-700 bg-surface text-brand-700 hover:bg-brand-50',
  danger: 'bg-danger text-white hover:opacity-90',
  ghost: 'text-brand-700 hover:bg-brand-50',
};

export const buttonClass = (variant: Variant = 'primary', size: Size = 'md') => `${base} ${sizes[size]} ${variants[variant]}`;

/** `data-variant` permite que a área administrativa (`.admin-shell`) refine o visual sem duplicar o componente. */
export function Button({ variant = 'primary', size = 'md', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type="button" data-variant={variant} className={`${buttonClass(variant, size)} ${className}`} {...props} />;
}

export function LinkButton({ variant = 'primary', size = 'md', className = '', ...props }: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link data-variant={variant} className={`${buttonClass(variant, size)} ${className}`} {...props} />;
}
