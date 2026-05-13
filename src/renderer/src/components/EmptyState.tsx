import { ReactNode } from 'react'

interface Props {
  title: string
  description?: string
  action?: ReactNode
  icon?: ReactNode
}

export function EmptyState({ title, description, action, icon }: Props): JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-hairline bg-paper px-6 py-16 text-center">
      {icon && <div className="mb-3 text-4xl text-navy/30">{icon}</div>}
      <h3 className="display text-base text-navy">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
