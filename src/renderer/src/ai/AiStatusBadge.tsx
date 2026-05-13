import { useState } from 'react'
import { useAvailability } from './useAi'
import type { AiProvider, ProviderStatus } from '@shared/ai-types'

const labels: Record<AiProvider, string> = {
  claude: 'Claude',
  codex: 'Codex'
}

export function AiStatusBadge(): JSX.Element {
  const { availability, refresh } = useAvailability()
  const [open, setOpen] = useState(false)

  if (!availability) {
    return <span className="text-xs text-muted">Checking AI…</span>
  }

  const providers: AiProvider[] = ['claude', 'codex']
  const anyAvailable = availability.any

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o)
          if (!open) void refresh()
        }}
        className="flex items-center gap-2 rounded-sm border border-hairline bg-paper px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-navy/85 hover:bg-paper-deep"
      >
        <span
          className={`inline-block h-1.5 w-1.5 rounded-full ${
            anyAvailable ? 'bg-navy' : 'bg-muted/60'
          }`}
        />
        AI {anyAvailable ? 'ready' : 'off'}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-80 rounded-md border border-hairline bg-cream p-3 text-sm shadow-2">
          <div className="mb-2 flex items-center justify-between">
            <span className="label">
              AI providers
            </span>
            <button
              onClick={() => void refresh()}
              className="text-xs text-muted hover:text-navy"
            >
              Refresh
            </button>
          </div>
          <ul className="flex flex-col gap-2">
            {providers.map((p) => (
              <ProviderRow key={p} name={labels[p]} status={availability[p]} />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function ProviderRow({ name, status }: { name: string; status: ProviderStatus }): JSX.Element {
  return (
    <li className="rounded-sm border border-hairline p-2">
      <div className="flex items-center justify-between">
        <span className="font-medium text-navy">{name}</span>
        <span
          className={`rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] ${
            status.available ? 'bg-navy text-cream' : 'bg-paper-deep text-muted'
          }`}
        >
          {status.available ? 'Connected' : 'Off'}
        </span>
      </div>
      {status.available
        ? status.account && (
            <div className="mt-1 text-xs text-muted">{status.account}</div>
          )
        : (
          <div className="mt-1 text-xs text-navy/85">
            <div>{status.reason}</div>
            {status.fix && <div className="mt-0.5 text-muted">{status.fix}</div>}
          </div>
        )}
    </li>
  )
}
