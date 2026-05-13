import { useEffect, useMemo, useState } from 'react'
import { Button } from '../components/Button'
import { Modal } from '../components/Modal'
import { Markdown } from '../components/Markdown'
import { useToast } from '../components/Toast'
import { AiProviderPicker } from '../ai/AiProviderPicker'
import { ThinkingIndicator } from '../ai/ThinkingIndicator'
import { pickDefaultProvider, useAvailability } from '../ai/useAi'
import { useTasks, type Task } from '../tasks/TaskProvider'
import { formatMoney, formatRange } from '../lib/format'
import type { AiProvider, AiResult } from '@shared/ai-types'
import type { CoinAppraisal, CoinImage, CollectionItem } from '@shared/types'

interface Props {
  item: CollectionItem
  onClose: () => void
}

const APPRAISAL_SCHEMA = {
  type: 'object',
  properties: {
    markdown_response: {
      type: 'string',
      description:
        'Full appraisal as markdown. Should include: a short summary paragraph; the value range as a bold line; bullet list of supporting reasoning; a "Comparable sold listings" section if applicable.'
    },
    estimated_value_low: { type: ['number', 'null'] },
    estimated_value_high: { type: ['number', 'null'] },
    estimated_value_currency: { type: ['string', 'null'] },
    confidence: { type: ['string', 'null'], enum: ['low', 'medium', 'high', null] }
  },
  required: ['markdown_response'],
  additionalProperties: false
}

interface AppraisalResponseShape {
  markdown_response: string
  estimated_value_low?: number | null
  estimated_value_high?: number | null
  estimated_value_currency?: string | null
  confidence?: 'low' | 'medium' | 'high' | null
}

const DEFAULT_PROMPT = `Appraise this coin and report a current fair-market value range. Cite 2–3 recent sold listings if you can find them, and call out any condition or rarity factors that affect the price. Aim for a confident range, not a single number.

Within "markdown_response": short summary paragraph, then the value range as a bold line, then a bullet list of supporting reasoning, then a "Comparable sold listings" section when applicable. Keep currency consistent throughout.`

export function AppraiseModal({ item, onClose }: Props): JSX.Element {
  const { availability } = useAvailability()
  const { startTask, findTask, clearTask } = useTasks()
  const toast = useToast()

  const existingTask = findTask(
    (t) => t.kind === 'appraisal' && t.meta?.coinId === item.id
  ) as Task<AiResult> | undefined

  const [provider, setProvider] = useState<AiProvider | null>(null)
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT)
  const [imageCount, setImageCount] = useState<number | null>(null)
  const [latestSaved, setLatestSaved] = useState<CoinAppraisal | null>(null)
  const [historyCount, setHistoryCount] = useState(0)

  useEffect(() => {
    if (availability && !provider) {
      setProvider(pickDefaultProvider(availability))
    }
  }, [availability, provider])

  useEffect(() => {
    let cancelled = false
    void window.tessera.collection.listImages(item.id).then((imgs: CoinImage[]) => {
      if (!cancelled) setImageCount(imgs.length)
    })
    return () => {
      cancelled = true
    }
  }, [item.id])

  // Load any persisted appraisals so the modal shows the most-recent result
  // when reopened, not just the in-memory task result.
  useEffect(() => {
    let cancelled = false
    void window.tessera.collection.listAppraisals(item.id).then((rows) => {
      if (cancelled) return
      setHistoryCount(rows.length)
      setLatestSaved(rows[0] ?? null)
    })
  }, [item.id, existingTask?.status])

  const coinSummary = useMemo(() => buildCoinSummary(item), [item])

  function run(): void {
    if (!provider) return
    if (existingTask?.status === 'running') return
    if (existingTask) clearTask(existingTask.id)

    const chosenProvider = provider
    const promptToSend = prompt.trim() || DEFAULT_PROMPT
    const willAttachImages = imageCount != null && imageCount > 0
    const coinId = item.id
    const coinTitle = item.title

    startTask<AiResult>({
      kind: 'appraisal',
      label: `Appraising ${coinTitle}`,
      meta: { coinId, coinTitle },
      run: async () => {
        const result = await window.tessera.ai.run({
          provider: chosenProvider,
          prompt: promptToSend,
          context: coinSummary,
          allowWeb: true,
          attachCollectionImages: willAttachImages ? coinId : undefined,
          jsonSchema: APPRAISAL_SCHEMA,
          timeoutMs: 600000,
          // Heavy appraisal work (vision + web search + numismatic reasoning)
          // — use Opus for Claude.
          model: chosenProvider === 'claude' ? 'claude-opus-4-7' : undefined
        })

        // Persist the appraisal alongside the AI run, so it survives modal
        // close, app restart, and shows up as a column on the Collection list.
        const parsed = (result.json as AppraisalResponseShape | undefined) ?? null
        const markdown = parsed?.markdown_response?.trim() || result.text.trim()
        if (markdown) {
          await window.tessera.collection.saveAppraisal({
            collection_id: coinId,
            provider: result.provider,
            model: result.model ?? null,
            markdown,
            estimated_value_low: parsed?.estimated_value_low ?? null,
            estimated_value_high: parsed?.estimated_value_high ?? null,
            estimated_value_currency:
              parsed?.estimated_value_currency?.toUpperCase() ?? null,
            confidence: parsed?.confidence ?? null,
            cost_usd: result.usage?.costUsd ?? null,
            duration_ms: result.durationMs
          })
        }
        return result
      },
      onComplete: () => {
        toast.show({
          kind: 'success',
          message: `Appraisal ready for ${coinTitle}.`
        })
      },
      onError: (err) => {
        toast.show({
          kind: 'error',
          message: `Appraisal failed for ${coinTitle}: ${err}`,
          duration: 10000
        })
      }
    })
  }

  const isRunning = existingTask?.status === 'running'
  const isError = existingTask?.status === 'error'

  // Prefer the freshly-completed task result while the modal is open; fall
  // back to the most-recent saved appraisal if the user just reopened.
  const displayMarkdown =
    (existingTask?.status === 'done' &&
      ((existingTask.result?.json as AppraisalResponseShape | undefined)?.markdown_response ||
        existingTask.result?.text)) ||
    latestSaved?.markdown ||
    null
  const displayMeta = existingTask?.status === 'done' && existingTask.result
    ? {
        provider: existingTask.result.provider as string,
        model: existingTask.result.model,
        durationMs: existingTask.result.durationMs,
        costUsd: existingTask.result.usage?.costUsd ?? null
      }
    : latestSaved
      ? {
          provider: latestSaved.provider,
          model: latestSaved.model,
          durationMs: latestSaved.duration_ms ?? 0,
          costUsd: latestSaved.cost_usd
        }
      : null
  const displayValuation =
    (existingTask?.status === 'done' &&
      (existingTask.result?.json as AppraisalResponseShape | undefined)) ||
    (latestSaved
      ? {
          estimated_value_low: latestSaved.estimated_value_low,
          estimated_value_high: latestSaved.estimated_value_high,
          estimated_value_currency: latestSaved.estimated_value_currency
        }
      : null)

  const hintParts: string[] = []
  if (imageCount != null) {
    hintParts.push(
      imageCount === 0
        ? 'No images attached to this coin yet — appraisal is from text only.'
        : `${imageCount} ${imageCount === 1 ? 'image' : 'images'} attached and shared with the model.`
    )
  }
  hintParts.push("You can close this modal while it runs — a toast will tell you when it's ready.")
  if (historyCount > 0) {
    hintParts.push(
      `${historyCount} prior appraisal${historyCount === 1 ? '' : 's'} on file — re-running adds a new one.`
    )
  }

  return (
    <Modal open={true} onClose={onClose} title={`Appraise: ${item.title}`} width="max-w-3xl">
      <div className="mb-4 rounded-sm border border-hairline bg-paper-deep p-3 text-sm">
        <div className="label mb-1">Coin details sent to AI</div>
        <pre className="whitespace-pre-wrap font-mono text-xs text-navy/85">{coinSummary}</pre>
      </div>

      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">{hintParts.join(' ')}</p>

        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          disabled={isRunning}
          rows={5}
          className="min-h-[7rem] w-full rounded-sm border border-hairline bg-paper px-3 py-2 text-sm leading-snug text-navy placeholder-muted/70 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15 disabled:bg-paper-deep disabled:text-muted"
        />

        <div className="flex items-center justify-between gap-3">
          {availability?.any ? (
            <AiProviderPicker
              availability={availability}
              selected={provider}
              onChange={setProvider}
            />
          ) : (
            <span className="text-xs text-muted">No AI provider detected.</span>
          )}
          <Button variant="primary" onClick={run} disabled={!provider || isRunning}>
            {isRunning ? 'Running…' : displayMarkdown ? 'Re-run appraisal' : 'Run appraisal'}
          </Button>
        </div>

        <ThinkingIndicator running={!!isRunning} />

        {isError && existingTask && (
          <div className="rounded-sm border border-red-300/60 bg-red-50 px-3 py-2 text-sm text-red-800">
            {existingTask.error}
          </div>
        )}

        {displayMarkdown && (
          <div className="rounded-sm border border-hairline bg-paper p-4">
            <div className="label mb-2 flex flex-wrap items-center justify-between gap-2">
              <span>
                {displayMeta?.provider}
                {displayMeta?.model && ` · ${displayMeta.model}`}
                {!!latestSaved && existingTask?.status !== 'done' && ' · saved appraisal'}
              </span>
              <span className="nums">
                {displayMeta && displayMeta.durationMs > 0 && (
                  <>{(displayMeta.durationMs / 1000).toFixed(1)}s</>
                )}
                {displayMeta?.costUsd != null && (
                  <> · {formatMoney(displayMeta.costUsd, 'USD')}</>
                )}
              </span>
            </div>
            {displayValuation &&
              (displayValuation.estimated_value_low != null ||
                displayValuation.estimated_value_high != null) && (
                <div className="mb-3 rounded-sm border border-hairline bg-paper-deep px-3 py-2">
                  <div className="label">Recorded valuation</div>
                  <div className="nums display text-lg text-navy">
                    {formatRange(
                      displayValuation.estimated_value_low,
                      displayValuation.estimated_value_high,
                      displayValuation.estimated_value_currency || 'GBP'
                    )}
                  </div>
                </div>
              )}
            <Markdown>{displayMarkdown}</Markdown>
          </div>
        )}
      </div>

      <div className="mt-5 flex justify-end">
        <Button variant="ghost" onClick={onClose}>
          {isRunning ? 'Close (keep running)' : 'Close'}
        </Button>
      </div>
    </Modal>
  )
}

function buildCoinSummary(item: CollectionItem): string {
  const lines: string[] = [`Title: ${item.title}`]
  if (item.country) lines.push(`Country: ${item.country}`)
  if (item.year != null) lines.push(`Year: ${item.year}`)
  if (item.denomination) lines.push(`Denomination: ${item.denomination}`)
  if (item.mint_mark) lines.push(`Mint mark: ${item.mint_mark}`)
  if (item.composition) lines.push(`Composition: ${item.composition}`)
  if (item.grade) lines.push(`Grade: ${item.grade}`)
  if (item.purchase_price != null)
    lines.push(`Owner paid: ${formatMoney(item.purchase_price)} on ${item.purchase_date ?? '?'}`)
  if (item.notes) lines.push(`Notes: ${item.notes}`)
  return lines.join('\n')
}
