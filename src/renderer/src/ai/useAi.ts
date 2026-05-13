import { useCallback, useEffect, useState } from 'react'
import type { AiAvailability, AiProvider, AiResult, AiRunOptions } from '@shared/ai-types'

export function useAvailability(): {
  availability: AiAvailability | null
  refresh: () => Promise<void>
} {
  const [availability, setAvailability] = useState<AiAvailability | null>(null)

  const refresh = useCallback(async () => {
    const a = await window.tessera.ai.detect()
    setAvailability(a)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { availability, refresh }
}

const PREFERRED_KEY = 'tessera.ai.preferredProvider'

export function loadPreferredProvider(): AiProvider | null {
  const v = localStorage.getItem(PREFERRED_KEY)
  return v === 'claude' || v === 'codex' ? v : null
}

export function savePreferredProvider(provider: AiProvider): void {
  localStorage.setItem(PREFERRED_KEY, provider)
}

export function pickDefaultProvider(availability: AiAvailability | null): AiProvider | null {
  if (!availability) return null
  const preferred = loadPreferredProvider()
  if (preferred && availability[preferred].available) return preferred
  if (availability.claude.available) return 'claude'
  if (availability.codex.available) return 'codex'
  return null
}

export interface UseAiCallState {
  loading: boolean
  result: AiResult | null
  error: string | null
}

export function useAiCall(): UseAiCallState & {
  run: (opts: AiRunOptions) => Promise<AiResult | null>
  reset: () => void
} {
  const [state, setState] = useState<UseAiCallState>({
    loading: false,
    result: null,
    error: null
  })

  const run = useCallback(async (opts: AiRunOptions): Promise<AiResult | null> => {
    setState({ loading: true, result: null, error: null })
    try {
      const result = await window.tessera.ai.run(opts)
      setState({ loading: false, result, error: null })
      return result
    } catch (e) {
      setState({ loading: false, result: null, error: (e as Error).message })
      return null
    }
  }, [])

  const reset = useCallback(() => setState({ loading: false, result: null, error: null }), [])

  return { ...state, run, reset }
}
