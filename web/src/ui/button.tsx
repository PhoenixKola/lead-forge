import clsx from 'clsx';
import type { ComponentProps } from 'react';

const VARIANTS = {
  primary: 'bg-ember text-on-ember hover:bg-ember-hover font-semibold',
  secondary: 'border border-line bg-raised text-ink hover:border-line-strong hover:bg-hover',
  ghost: 'text-ink-2 hover:bg-hover hover:text-ink',
  danger: 'text-red hover:bg-hover',
};
const SIZES = {
  sm: 'h-8 px-2.5 text-sm gap-1.5',
  md: 'h-9 px-3.5 gap-2',
  lg: 'h-11 px-5 text-lg gap-2',
  icon: 'size-9 justify-center',
  'icon-sm': 'size-8 justify-center',
};

export interface ButtonStyle {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
}

export const buttonClass = ({ variant = 'secondary', size = 'md' }: ButtonStyle = {}, className?: string) =>
  clsx(
    'inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md font-medium transition-colors active:translate-y-px disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0',
    VARIANTS[variant],
    SIZES[size],
    className,
  );

export function Button({
  variant,
  size,
  className,
  type = 'button',
  ...props
}: ComponentProps<'button'> & ButtonStyle) {
  return <button type={type} className={buttonClass({ variant, size }, className)} {...props} />;
}

export function LinkButton({
  variant,
  size,
  className,
  external = false,
  ...props
}: ComponentProps<'a'> & ButtonStyle & { external?: boolean }) {
  return (
    <a
      className={buttonClass({ variant, size }, className)}
      {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
      {...props}
    />
  );
}
