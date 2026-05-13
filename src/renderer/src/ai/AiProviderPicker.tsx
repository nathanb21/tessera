import type { AiAvailability, AiProvider } from '@shared/ai-types'
import { savePreferredProvider } from './useAi'

interface Props {
  availability: AiAvailability
  selected: AiProvider | null
  onChange: (provider: AiProvider) => void
}

const labels: Record<AiProvider, string> = {
  claude: 'Claude',
  codex: 'Codex'
}

export function AiProviderPicker({ availability, selected, onChange }: Props): JSX.Element {
  const providers: AiProvider[] = ['claude', 'codex']
  return (
    <div className="inline-flex rounded-sm border border-hairline bg-paper p-0.5 text-xs font-medium">
      {providers.map((p) => {
        const status = availability[p]
        const enabled = status.available
        const isSelected = selected === p
        const title = enabled
          ? `${labels[p]}${status.account ? ` · ${status.account}` : ''}`
          : `${status.reason}${status.fix ? ` ${status.fix}` : ''}`
        return (
          <button
            key={p}
            type="button"
            disabled={!enabled}
            title={title}
            onClick={() => {
              if (!enabled) return
              onChange(p)
              savePreferredProvider(p)
            }}
            className={`rounded-sm px-3 py-1.5 transition-colors ${
              isSelected
                ? 'bg-navy text-cream'
                : enabled
                  ? 'text-navy/80 hover:bg-paper-deep'
                  : 'cursor-not-allowed text-muted/50'
            }`}
          >
            {labels[p]}
            {!enabled && <span className="ml-1 opacity-60">·off</span>}
          </button>
        )
      })}
    </div>
  )
}
