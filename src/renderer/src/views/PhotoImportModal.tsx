import { useEffect, useState } from 'react'
import { Button } from '../components/Button'
import { Modal } from '../components/Modal'
import { useToast } from '../components/Toast'
import { AiProviderPicker } from '../ai/AiProviderPicker'
import { ThinkingIndicator } from '../ai/ThinkingIndicator'
import { pickDefaultProvider, useAvailability } from '../ai/useAi'
import { useTasks } from '../tasks/TaskProvider'
import { CoinImageManager, type PendingImage } from './CoinImageManager'
import type { AiProvider, AiRunOptions } from '@shared/ai-types'
import type { CollectionInput } from '@shared/types'

interface Props {
  open: boolean
  onClose: () => void
}

/* ------------ AI schemas ------------ */

const STAGE1_SCHEMA = {
  type: 'object',
  properties: {
    candidates: {
      type: 'array',
      maxItems: 5,
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          year: { type: ['integer', 'null'] },
          country: { type: ['string', 'null'] },
          denomination: { type: ['string', 'null'] },
          distinguishing_note: { type: 'string' }
        },
        required: ['title', 'distinguishing_note'],
        additionalProperties: false
      }
    }
  },
  required: ['candidates'],
  additionalProperties: false
}

const STAGE2_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: ['string', 'null'] },
    year: { type: ['integer', 'null'] },
    country: { type: ['string', 'null'] },
    denomination: { type: ['string', 'null'] },
    mint_mark: { type: ['string', 'null'] },
    composition: { type: ['string', 'null'] },
    grade: { type: ['string', 'null'] },
    notes: { type: ['string', 'null'] },
    markdown_response: { type: 'string' },
    estimated_value_low: { type: ['number', 'null'] },
    estimated_value_high: { type: ['number', 'null'] },
    estimated_value_currency: { type: ['string', 'null'] },
    confidence: { type: ['string', 'null'], enum: ['low', 'medium', 'high', null] }
  },
  required: ['markdown_response'],
  additionalProperties: false
}

interface Stage1Candidate {
  title: string
  year: number | null
  country: string | null
  denomination: string | null
  distinguishing_note: string
}

interface Stage1Data {
  candidates?: Stage1Candidate[]
}

interface Stage2Data {
  title?: string | null
  year?: number | null
  country?: string | null
  denomination?: string | null
  mint_mark?: string | null
  composition?: string | null
  grade?: string | null
  notes?: string | null
  markdown_response: string
  estimated_value_low?: number | null
  estimated_value_high?: number | null
  estimated_value_currency?: string | null
  confidence?: 'low' | 'medium' | 'high' | null
}

/* ------------ Prompts ------------ */

function stage1Prompt(): string {
  return `You are looking at photos of a coin. Identify it.

Many coins share a single design across multiple denominations or eras and you cannot reliably tell them apart from a photo — for example a UK Crown and Half Crown share the same obverse/reverse design but the Crown is ~38mm and the Half Crown is ~32mm; you can't measure from a photo. In those cases, return MULTIPLE candidates so the user (who has the physical coin in hand) can disambiguate.

Return ONLY a JSON object:
- "candidates": array of 1–3 candidate identifications, ranked by likelihood.
  Each candidate has:
  - "title": clean coin description (e.g. "1902 Edward VII UK Half Crown").
  - "year": mint year as integer if clearly visible, or null.
  - "country": issuing country if you can tell, or null. Use the ISO 3166-1 short English name (e.g. "United Kingdom" not "Great Britain"/"GB", "United States" not "USA", "Germany" not "Deutschland"). For historical or colonial issuers (e.g. "British India", "USSR", "German Empire"), use the historical name verbatim.
  - "denomination": e.g. "Half Crown", "50 pence", or null.
  - "distinguishing_note": one sentence explaining the physical attribute that distinguishes this candidate from the others — diameter in mm, weight in grams, edge inscription, material, era. The user has the coin in hand and will use this to pick.

If you're confident there's only one possibility, return one candidate. Otherwise, list realistic alternatives ordered most-likely-first.

Don't search the web. Don't appraise. Don't grade. Just identify the candidate set.`
}

function stage2Prompt(picked: PickedCoin): string {
  const parts: string[] = [picked.title]
  if (picked.year != null) parts.push(`year ${picked.year}`)
  if (picked.country) parts.push(picked.country)
  if (picked.denomination) parts.push(picked.denomination)
  return `The user has the coin in hand and has confirmed this identification: ${parts.join(' · ')}.

Examine the attached photos and:

1. Refine the identification — fill in any missing fields (year, country, denomination, mint mark, composition) and add observational notes (1–2 sentences on condition, variety, notable features).
2. Estimate a numismatic grade from the photos (e.g. "Fine", "VF", "EF", "About UNC", "MS-63"). Return null only if photos genuinely don't support a confident call.
3. Appraise fair-market value — use WebSearch to look up recent sold prices for this coin in this grade, then return a confident value range (NOT the asking price).

Return ONLY a JSON object matching the schema.

Field guidance:
- "title": clean refined coin description (build on the user-confirmed title above).
- "country": ISO 3166-1 short English name (e.g. "United Kingdom" not "Great Britain"/"GB", "United States" not "USA", "Germany" not "Deutschland"). For historical/colonial issuers, use the historical name verbatim.
- "estimated_value_low" / "estimated_value_high": numeric range, no currency symbol.
- "estimated_value_currency": 3-letter ISO code (e.g. GBP).
- "markdown_response": full appraisal as markdown — short summary, the value range as a bold line, supporting bullets, and a "Comparable sold listings" section when applicable. Keep currency consistent throughout.
- "confidence": "low" / "medium" / "high" — your confidence in the value range, based on photo quality and comparable availability.`
}

/* ------------ Component ------------ */

type Phase = 'idle' | 'identifying' | 'choosing' | 'saving'

interface PickedCoin {
  title: string
  year: number | null
  country: string | null
  denomination: string | null
}

export function PhotoImportModal({ open, onClose }: Props): JSX.Element | null {
  const { availability } = useAvailability()
  const { startTask, bumpDataVersion } = useTasks()
  const toast = useToast()

  const [provider, setProvider] = useState<AiProvider | null>(null)
  const [pending, setPending] = useState<PendingImage[]>([])
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [candidates, setCandidates] = useState<Stage1Candidate[]>([])
  const [selectedIdx, setSelectedIdx] = useState<number | 'custom'>(0)
  const [customTitle, setCustomTitle] = useState('')

  useEffect(() => {
    if (open) {
      setError(null)
      setPhase('idle')
      setCandidates([])
      setSelectedIdx(0)
      setCustomTitle('')
      setPending((prev) => {
        prev.forEach((p) => p.kind === 'data' && URL.revokeObjectURL(p.previewUrl))
        return []
      })
      setProvider(pickDefaultProvider(availability))
    }
  }, [open, availability])

  if (!open) return null

  function reset(): void {
    pending.forEach((p) => p.kind === 'data' && URL.revokeObjectURL(p.previewUrl))
    setPending([])
    setPhase('idle')
    setError(null)
    setCandidates([])
    setSelectedIdx(0)
    setCustomTitle('')
  }

  async function identify(): Promise<void> {
    if (!provider) return
    if (pending.length === 0) {
      setError('Add at least one photo first.')
      return
    }
    setPhase('identifying')
    setError(null)

    try {
      const inlineImages: NonNullable<AiRunOptions['attachInlineImages']> = pending.map((p) =>
        p.kind === 'data'
          ? { kind: 'data', data: p.data, mime: p.mime }
          : { kind: 'url', url: p.url }
      )

      const stage1 = await window.tessera.ai.run({
        provider,
        prompt: stage1Prompt(),
        attachInlineImages: inlineImages,
        jsonSchema: STAGE1_SCHEMA,
        timeoutMs: 180000,
        model: provider === 'claude' ? 'claude-haiku-4-5' : undefined
      })

      const stage1Data = (stage1.json ?? {}) as Stage1Data
      const list = (stage1Data.candidates ?? []).filter((c) => c.title?.trim())
      if (list.length === 0) {
        setError(
          "Couldn't identify the coin from the photos. Try a clearer shot, switch provider, or add manually."
        )
        setPhase('idle')
        return
      }

      setCandidates(list)
      setSelectedIdx(0)

      // Auto-proceed when there's no ambiguity.
      if (list.length === 1) {
        await proceedToSave({
          title: list[0].title.trim(),
          year: list[0].year ?? null,
          country: list[0].country ?? null,
          denomination: list[0].denomination ?? null
        })
      } else {
        setPhase('choosing')
      }
    } catch (e) {
      const msg = (e as Error).message
      setError(
        /timed out/i.test(msg)
          ? `${msg} — try again, switch to the other provider, or add the coin manually if it keeps failing.`
          : msg
      )
      setPhase('idle')
    }
  }

  async function confirmSelection(): Promise<void> {
    let picked: PickedCoin
    if (selectedIdx === 'custom') {
      const t = customTitle.trim()
      if (!t) {
        setError('Type a coin name or pick one of the candidates.')
        return
      }
      picked = { title: t, year: null, country: null, denomination: null }
    } else {
      const c = candidates[selectedIdx]
      if (!c) return
      picked = {
        title: c.title.trim(),
        year: c.year ?? null,
        country: c.country ?? null,
        denomination: c.denomination ?? null
      }
    }
    await proceedToSave(picked)
  }

  async function proceedToSave(picked: PickedCoin): Promise<void> {
    if (!provider) return
    setPhase('saving')
    setError(null)

    try {
      const minimal: CollectionInput = {
        title: picked.title,
        country: picked.country,
        year: picked.year,
        denomination: picked.denomination,
        mint_mark: null,
        composition: null,
        grade: null,
        notes: 'AI is finishing identification & appraisal in the background…',
        image_path: null,
        purchase_price: null,
        purchase_date: null,
        purchase_source: null,
        research_id: null
      }
      const created = await window.tessera.collection.create(minimal)

      // Attach all the pending photos to the new coin row.
      for (const img of pending) {
        try {
          if (img.kind === 'data') {
            await window.tessera.collection.addImageData(created.id, img.data, img.mime)
          } else {
            await window.tessera.collection.addImageUrl(created.id, img.url)
          }
        } catch {
          // 8-image cap or other attach failures: skip but don't abort.
        }
      }

      bumpDataVersion()

      const chosenProvider = provider
      const coinId = created.id
      const titleSnapshot = picked.title

      reset()
      onClose()

      toast.show({
        kind: 'info',
        message: `Added ${titleSnapshot}. Finishing identification & appraisal in the background…`
      })

      startTask<{ coinId: number; title: string }>({
        kind: 'photo-enrich',
        label: `Enriching ${titleSnapshot}`,
        meta: { coinId, coinTitle: titleSnapshot },
        run: async () => {
          const stage2 = await window.tessera.ai.run({
            provider: chosenProvider,
            prompt: stage2Prompt(picked),
            attachCollectionImages: coinId,
            allowWeb: true,
            jsonSchema: STAGE2_SCHEMA,
            timeoutMs: 600000,
            // Heavy reasoning + vision + appraisal — use Opus for Claude.
            model: chosenProvider === 'claude' ? 'claude-opus-4-7' : undefined
          })
          if (!stage2.json) throw new Error('Enrichment returned no structured data')
          const data = stage2.json as Stage2Data

          // 1) Update collection identification fields.
          const fields = mapStage2Fields(data, picked)
          await window.tessera.collection.update(coinId, fields)

          // 2) Persist the appraisal so it appears in the View modal AND
          //    populates the "Est. value" column on the collection table.
          const markdown = data.markdown_response?.trim()
          if (markdown) {
            await window.tessera.collection.saveAppraisal({
              collection_id: coinId,
              provider: stage2.provider,
              model: stage2.model ?? null,
              markdown,
              estimated_value_low: data.estimated_value_low ?? null,
              estimated_value_high: data.estimated_value_high ?? null,
              estimated_value_currency: data.estimated_value_currency?.toUpperCase() ?? null,
              confidence: data.confidence ?? null,
              cost_usd: stage2.usage?.costUsd ?? null,
              duration_ms: stage2.durationMs
            })
          }

          return { coinId, title: fields.title ?? titleSnapshot }
        },
        onComplete: (r) => {
          bumpDataVersion()
          toast.show({
            kind: 'success',
            message: `${r.title} identified & appraised.`
          })
        },
        onError: (err) => {
          toast.show({
            kind: 'error',
            message: `Couldn't enrich ${titleSnapshot}: ${err}`,
            duration: 10000
          })
        }
      })
    } catch (e) {
      setError((e as Error).message)
      setPhase('idle')
    }
  }

  /* ------------ Render ------------ */

  const isBusy = phase === 'identifying' || phase === 'saving'

  return (
    <Modal
      open={open}
      onClose={isBusy ? () => {} : onClose}
      title="Add coin from photo"
      width="max-w-2xl"
      footer={
        phase === 'choosing' ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setPhase('idle')
                setCandidates([])
              }}
            >
              ← Different photos
            </Button>
            <Button variant="primary" onClick={confirmSelection}>
              Use this one
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={isBusy}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={identify}
              disabled={!provider || pending.length === 0 || isBusy}
            >
              {phase === 'identifying'
                ? 'Identifying…'
                : phase === 'saving'
                  ? 'Saving…'
                  : 'Identify & save'}
            </Button>
          </>
        )
      }
    >
      {phase === 'choosing' ? (
        <CandidatePicker
          candidates={candidates}
          selectedIdx={selectedIdx}
          onSelect={setSelectedIdx}
          customTitle={customTitle}
          onCustomTitleChange={setCustomTitle}
        />
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            Add up to 8 photos of the coin. We'll identify it from the photos — if the design could
            match more than one coin (different denominations, eras), you'll pick which one in a
            second step. Then identification & valuation finish in the background.
          </p>

          {availability?.any && (
            <div className="flex items-center justify-between">
              <span className="label">Provider</span>
              <AiProviderPicker
                availability={availability}
                selected={provider}
                onChange={setProvider}
              />
            </div>
          )}

          <div className="rounded-sm border border-hairline bg-paper p-1">
            <CoinImageManager
              mode="buffered"
              pending={pending}
              onPendingChange={setPending}
              hint={pending.length === 0 ? 'Both phone snaps and remote URLs work.' : undefined}
            />
          </div>

          {phase === 'identifying' && <ThinkingIndicator running hint="quick first pass" />}
          {phase === 'saving' && <ThinkingIndicator running hint="saving coin" />}

          {error && (
            <div className="rounded-sm border border-red-300/60 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}

/* ------------ Candidate picker ------------ */

function CandidatePicker({
  candidates,
  selectedIdx,
  onSelect,
  customTitle,
  onCustomTitleChange
}: {
  candidates: Stage1Candidate[]
  selectedIdx: number | 'custom'
  onSelect: (next: number | 'custom') => void
  customTitle: string
  onCustomTitleChange: (next: string) => void
}): JSX.Element {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        These coins share the design but differ in physical attributes you can't measure from a
        photo. You have the coin in hand — pick the one you have.
      </p>

      <div className="flex flex-col gap-2">
        {candidates.map((c, idx) => {
          const isSelected = selectedIdx === idx
          return (
            <label
              key={idx}
              className={`flex cursor-pointer items-start gap-3 rounded-sm border px-3 py-2.5 transition-colors ${
                isSelected
                  ? 'border-navy bg-paper-deep'
                  : 'border-hairline bg-paper hover:bg-paper-deep/60'
              }`}
            >
              <input
                type="radio"
                name="coin-candidate"
                checked={isSelected}
                onChange={() => onSelect(idx)}
                className="mt-1 h-4 w-4 shrink-0 accent-navy"
              />
              <div className="min-w-0 flex-1">
                <div className="font-medium text-navy">{c.title}</div>
                <div className="mt-0.5 text-xs text-navy/75">{c.distinguishing_note}</div>
                <div className="nums mt-1 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                  {c.year != null && <span>{c.year}</span>}
                  {c.country && <span>· {c.country}</span>}
                  {c.denomination && <span>· {c.denomination}</span>}
                </div>
              </div>
            </label>
          )
        })}

        <label
          className={`flex cursor-pointer items-start gap-3 rounded-sm border px-3 py-2.5 transition-colors ${
            selectedIdx === 'custom'
              ? 'border-navy bg-paper-deep'
              : 'border-hairline bg-paper hover:bg-paper-deep/60'
          }`}
        >
          <input
            type="radio"
            name="coin-candidate"
            checked={selectedIdx === 'custom'}
            onChange={() => onSelect('custom')}
            className="mt-1 h-4 w-4 shrink-0 accent-navy"
          />
          <div className="min-w-0 flex-1">
            <div className="font-medium text-navy">None of these — I'll type the name</div>
            <input
              value={customTitle}
              onChange={(e) => {
                onCustomTitleChange(e.target.value)
                if (selectedIdx !== 'custom') onSelect('custom')
              }}
              placeholder="e.g. 1902 Edward VII Half Crown"
              className="mt-2 h-9 w-full rounded-sm border border-hairline bg-paper px-3 text-sm text-navy placeholder-muted/70 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
            />
          </div>
        </label>
      </div>
    </div>
  )
}

/* ------------ Helpers ------------ */

function mapStage2Fields(data: Stage2Data, picked: PickedCoin): Partial<CollectionInput> {
  const next: Partial<CollectionInput> = {
    title: data.title?.trim() || picked.title,
    notes: data.notes ?? null
  }
  // Prefer the model's refined values but fall back to the user-confirmed ones
  // so we never go backwards from what the user already told us.
  if (data.year != null) next.year = data.year
  else if (picked.year != null) next.year = picked.year
  if (data.country) next.country = data.country
  else if (picked.country) next.country = picked.country
  if (data.denomination) next.denomination = data.denomination
  else if (picked.denomination) next.denomination = picked.denomination
  if (data.mint_mark) next.mint_mark = data.mint_mark
  if (data.composition) next.composition = data.composition
  if (data.grade) next.grade = data.grade
  return next
}
