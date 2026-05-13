import { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'

interface FieldShellProps {
  label: string
  hint?: string
  children: ReactNode
  className?: string
}

export function FieldShell({ label, hint, children, className = '' }: FieldShellProps): JSX.Element {
  return (
    <label className={`flex flex-col gap-1 ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  )
}

const inputBase =
  'h-9 w-full rounded-sm border border-hairline bg-paper px-3 text-sm text-navy placeholder-muted/70 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15 disabled:bg-paper-deep disabled:text-muted'

export function TextField({
  label,
  hint,
  className,
  ...props
}: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>): JSX.Element {
  return (
    <FieldShell label={label} hint={hint} className={className}>
      <input className={inputBase} {...props} />
    </FieldShell>
  )
}

export function NumberField({
  label,
  hint,
  className,
  ...props
}: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>): JSX.Element {
  return (
    <FieldShell label={label} hint={hint} className={className}>
      <input type="number" className={`${inputBase} font-mono`} {...props} />
    </FieldShell>
  )
}

export function SelectField({
  label,
  hint,
  className,
  children,
  ...props
}: { label: string; hint?: string } & SelectHTMLAttributes<HTMLSelectElement>): JSX.Element {
  return (
    <FieldShell label={label} hint={hint} className={className}>
      <select className={inputBase} {...props}>
        {children}
      </select>
    </FieldShell>
  )
}

export function TextArea({
  label,
  hint,
  className,
  ...props
}: { label: string; hint?: string } & TextareaHTMLAttributes<HTMLTextAreaElement>): JSX.Element {
  return (
    <FieldShell label={label} hint={hint} className={className}>
      <textarea
        className={`${inputBase} h-auto min-h-[5rem] py-2 leading-snug`}
        rows={4}
        {...props}
      />
    </FieldShell>
  )
}
