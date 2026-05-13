import { ReactNode, useEffect, useState } from 'react'
import type { AiProvider, AiRunOptions } from '@shared/ai-types'
import { Button } from '../components/Button'
import { AiProviderPicker } from './AiProviderPicker'
import { ThinkingIndicator } from './ThinkingIndicator'
import { pickDefaultProvider, useAiCall, useAvailability } from './useAi'

interface Props {
  initialPrompt?: string
  context?: string
  allowWeb?: boolean
  jsonSchema?: Record<string, unknown>
  model?: string
  runLabel?: string
  children?: (state: ReturnType<typeof useAiCall>) => ReactNode
  hint?: string
  /** If set, the main process attaches this coin's images to the AI call. */
  attachCollectionImages?: number
  /** Soft timeout per call. */
  timeoutMs?: number
}

export function AiPromptInput({
  initialPrompt = '',
  context,
  allowWeb = true,
  jsonSchema,
  model,
  runLabel = 'Run',
  children,
  hint,
  attachCollectionImages,
  timeoutMs
}: Props): JSX.Element {
  const { availability } = useAvailability()
  const [provider, setProvider] = useState<AiProvider | null>(null)
  const [prompt, setPrompt] = useState(initialPrompt)
  const call = useAiCall()

  useEffect(() => {
    if (availability && !provider) {
      setProvider(pickDefaultProvider(availability))
    }
  }, [availability, provider])

  const noProvider = availability && !availability.any
  const disabled = !provider || call.loading || !prompt.trim()

  async function go(): Promise<void> {
    if (!provider) return
    const opts: AiRunOptions = {
      provider,
      prompt: prompt.trim(),
      context,
      allowWeb,
      jsonSchema,
      model,
      attachCollectionImages,
      timeoutMs
    }
    await call.run(opts)
  }

  return (
    <div className="flex flex-col gap-3">
      {hint && <p className="text-sm text-muted">{hint}</p>}

      {noProvider && (
        <div className="rounded-sm border border-hairline bg-paper-deep px-3 py-2 text-sm text-navy/85">
          No AI provider detected. Install Claude Code (
          <code className="font-mono text-xs">claude login</code>) or Codex (
          <code className="font-mono text-xs">codex login</code>) to enable AI features.
        </div>
      )}

      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        disabled={!availability?.any}
        placeholder={
          availability?.any ? 'What do you want to ask?' : 'AI providers not available'
        }
        className="min-h-[6rem] w-full rounded-sm border border-hairline bg-paper px-3 py-2 text-sm leading-snug text-navy placeholder-muted/70 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15 disabled:bg-paper-deep disabled:text-muted"
        rows={4}
      />

      <div className="flex items-center justify-between gap-3">
        {availability && availability.any ? (
          <AiProviderPicker
            availability={availability}
            selected={provider}
            onChange={setProvider}
          />
        ) : (
          <span />
        )}
        <Button variant="primary" onClick={go} disabled={disabled}>
          {call.loading ? 'Thinking…' : runLabel}
        </Button>
      </div>

      <ThinkingIndicator running={call.loading} />

      {call.error && (
        <div className="rounded-sm border border-red-300/60 bg-red-50 px-3 py-2 text-sm text-red-800">
          {call.error}
        </div>
      )}

      {children?.(call)}
    </div>
  )
}
