import { ButtonHTMLAttributes, forwardRef } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
}

const variants: Record<Variant, string> = {
  primary:
    'bg-navy text-cream hover:bg-brand-600 active:bg-brand-700 disabled:bg-paper-deep disabled:text-muted',
  secondary:
    'bg-paper text-navy border border-hairline hover:bg-paper-deep active:bg-brand-100 disabled:bg-paper-deep disabled:text-muted',
  ghost:
    'bg-transparent text-navy/80 hover:bg-paper-deep active:bg-brand-100 disabled:text-muted',
  danger:
    'bg-red-700 text-cream hover:bg-red-800 active:bg-red-900 disabled:bg-paper-deep disabled:text-muted'
}

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-sm rounded-sm',
  md: 'h-9 px-4 text-sm rounded-sm'
}

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = 'secondary', size = 'md', className = '', ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      className={`inline-flex items-center justify-center gap-1.5 font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-navy/30 focus-visible:ring-offset-1 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    />
  )
})
