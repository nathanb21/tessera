import { useEffect, useState } from 'react'
import { Button } from '../components/Button'
import { Modal } from '../components/Modal'
import { useToast } from '../components/Toast'
import { AiProviderPicker } from '../ai/AiProviderPicker'
import { ThinkingIndicator } from '../ai/ThinkingIndicator'
import { pickDefaultProvider, useAvailability } from '../ai/useAi'
import { useTasks } from '../tasks/TaskProvider'
import { CoinImageManager, type PendingImage } from './CoinImageManager'
import { todayIsoDate } from '../lib/format'
import type { AiProvider, AiRunOptions } from '@shared/ai-types'
import type { ResearchInput } from '@shared/types'

interface Props {
  open: boolean
  onClose: () => void
}

/* ------------ Schemas ------------ */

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
    estimated_value_low: { type: ['number', 'null'] },
    estimated_value_high: { type: ['number', 'null'] },
    estimated_value_currency: { type: ['string', 'null'] },
    estimated_value_notes: { type: ['string', 'null'] },
    authenticity_concern: { type: ['boolean', 'null'] },
    authenticity_notes: { type: ['string', 'null'] }
  },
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
  estimated_value_low?: number | null
  estimated_value_high?: number | null
  estimated_value_currency?: string | null
  estimated_value_notes?: string | null
  authenticity_concern?: boolean | null
  authenticity_notes?: string | null
}

/* ------------ Prompts ------------ */

function stage1Prompt(context: string): string {
  const trimmed = context.trim()
  if (trimmed) {
    return `You are identifying a coin for a numismatic research note.

==== USER-PROVIDED CONTEXT (AUTHORITATIVE) ====
"${trimmed}"

This text comes from the seller's listing or the user's own knowledge of the coin in hand. Treat it as authoritative identification info — extract year, ruler / issue, denomination, country, and any variety markers (e.g. "Secundo" = edge inscription variant) from it. Use the attached photos to confirm visual details (mint marks, edge text, condition) and to disambiguate between candidates the text alone leaves ambiguous.

If the text plus photos identify exactly one coin (typical when the seller spelled out year + ruler + denomination), return a single candidate confidently. Don't second-guess unambiguous text. If the text or photos genuinely leave physical-size ambiguity (e.g. design shared between Crown and Half Crown), return 2–3 candidates with distinguishing notes so the user can pick.

Return ONLY a JSON object:
- "candidates": array of 1–3 coin candidates.
  - "title": clean coin description (e.g. "1821 George IV UK Crown").
  - "year": mint year as integer if known (from text or photos), else null.
  - "country": ISO 3166-1 short English name (e.g. "United Kingdom" not "GB"). For historical issuers (e.g. "British India"), use the historical name verbatim.
  - "denomination": e.g. "Crown", "Half Crown", "Penny", or null if genuinely unsure.
  - "distinguishing_note": one sentence describing the distinguishing physical attribute, OR (if the text already nails it down) a confirmation sentence summarising what the text says.

Don't search the web. Don't grade. Don't appraise. Identify only.`
  }
  return `You are identifying a coin from photos for a numismatic research note.

If the design clearly matches one specific coin, return a single candidate.

If the design could match multiple coins that look alike but differ in physical properties you can't determine from photos (typical example: crown vs half crown — same design, different sizes; or different denominations sharing one obverse), return up to 3 candidates ranked by likelihood, with a "distinguishing_note" explaining how the user can tell them apart (size in mm, weight in grams, edge inscription, material).

Return ONLY a JSON object:
- "candidates": array of 1–3 coin candidates.
  - "title": clean coin description (e.g. "1902 Edward VII UK Half Crown").
  - "year": mint year as integer if visible, else null.
  - "country": ISO 3166-1 short English name (e.g. "United Kingdom" not "GB"). For historical issuers (e.g. "British India"), use the historical name verbatim. Or null.
  - "denomination": e.g. "Half Crown", or null.
  - "distinguishing_note": one sentence describing the physical attribute that distinguishes this candidate from the others.

Don't search the web. Don't appraise. Don't grade. Just identify quickly.`
}

function stage2Prompt(picked: PickedCoin, context: string): string {
  const parts: string[] = [picked.title]
  if (picked.year != null) parts.push(`year ${picked.year}`)
  if (picked.country) parts.push(picked.country)
  if (picked.denomination) parts.push(picked.denomination)
  const trimmed = context.trim()
  const ctxBlock = trimmed
    ? `\n\n==== USER-PROVIDED CONTEXT (AUTHORITATIVE) ====
"${trimmed}"

Treat this as ground truth — it's the seller's description or the user's own knowledge of the coin in hand. Extract everything you can from it: ruler/issue, year, denomination, country, grade ("Very Fine" / "VF"), variety markers ("Secundo" = LX edge inscription variant, "Proof", "Matt Proof", "Brass", etc.). Use it to populate fields directly; don't return null for a field the context clearly answers.`
    : ''
  return `The user has the coin in hand and has confirmed this identification: ${parts.join(' · ')}.${ctxBlock}

Your job is to fully fill in the research entry — both identification AND a fair-market appraisal — so the user has everything they need. **Fill in EVERY field you can determine from EITHER the attached photos OR the context above. Only return null for a field when neither source gives you the information.**

Steps:

1. Refine identification — fill in year, country, denomination, mint mark (if visible on photos or named in context), composition (Crown = .925 silver pre-1920, .500 silver 1920–1946, etc.), observational notes (1–2 sentences on condition, variety, notable features). If the context names a variety like "Secundo" or "Tertio" (edge inscription), record that in notes.
2. Grade — return the grade. If the context names a grade ("Strong Very Fine", "VF", "EF", "About UNC") use it. Otherwise estimate from photos. Only return null if NEITHER source is informative.
3. Appraise fair-market value — use WebSearch to look up recent sold prices for this exact coin in this grade. Return a confident value range (low / high) with ISO currency code. 1–3 sentences of supporting reasoning in "estimated_value_notes".
4. Authenticity check — flag only with a clear, specific reason (description says "replica/copy/fantasy", obviously wrong details, suspicious low price). Default to false.

Return ONLY a JSON object matching the schema.

Field guidance:
- "title": clean refined coin description.
- "country": ISO 3166-1 short English name (e.g. "United Kingdom" not "GB"/"Great Britain", "United States" not "USA"). Historical issuers use the historical name.
- "grade": numismatic grade as commonly written ("VF", "Good VF", "About EF", "MS-63"). Echo or refine whatever the context provides.
- "notes": 1–2 sentences. Include any variety markers from context (e.g. "SECUNDO edge — second-year-of-reign variant").
- "estimated_value_low" / "estimated_value_high": numeric range, no currency symbol.
- "estimated_value_currency": 3-letter ISO code (e.g. GBP).
- "estimated_value_notes": 1–3 sentences citing comparable sold prices.`
}

/* ------------ Component ------------ */

type Phase = 'idle' | 'identifying' | 'choosing' | 'saving'

interface PickedCoin {
  title: string
  year: number | null
  country: string | null
  denomination: string | null
}

export function AddResearchPhotosModal({ open, onClose }: Props): JSX.Element | null {
  const { availability } = useAvailability()
  const { startTask, bumpDataVersion } = useTasks()
  const toast = useToast()

  const [provider, setProvider] = useState<AiProvider | null>(null)
  const [pending, setPending] = useState<PendingImage[]>([])
  const [context, setContext] = useState('')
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
      setContext('')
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
    setContext('')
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
        prompt: stage1Prompt(context),
        attachInlineImages: inlineImages,
        jsonSchema: STAGE1_SCHEMA,
        timeoutMs: 180000,
        model: provider === 'claude' ? 'claude-haiku-4-5' : undefined
      })

      const stage1Data = (stage1.json ?? {}) as Stage1Data
      const list = (stage1Data.candidates ?? []).filter((c) => c.title?.trim())
      if (list.length === 0) {
        setError(
          "Couldn't identify the coin from the photos. Try a clearer shot, add more context, switch provider, or add manually."
        )
        setPhase('idle')
        return
      }

      setCandidates(list)
      setSelectedIdx(0)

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
          ? `${msg} — try again, switch to the other provider, or add the listing manually if it keeps failing.`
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
      const trimmedContext = context.trim()
      const minimal: ResearchInput = {
        title: picked.title,
        country: picked.country,
        year: picked.year,
        denomination: picked.denomination,
        mint_mark: null,
        composition: null,
        grade: null,
        notes: trimmedContext || 'AI is finishing identification & appraisal in the background…',
        image_path: null,
        listing_price: null,
        currency: null,
        source: 'other',
        listing_url: null,
        seller: null,
        status: 'watching',
        observed_at: todayIsoDate(),
        estimated_value_low: null,
        estimated_value_high: null,
        estimated_value_currency: null,
        estimated_value_notes: null,
        authenticity_concern: 0,
        authenticity_notes: null
      }
      const created = await window.tessera.research.create(minimal)

      // Attach the pending photos to the new research row.
      for (const img of pending) {
        try {
          if (img.kind === 'data') {
            await window.tessera.research.addImageData(created.id, img.data, img.mime)
          } else {
            await window.tessera.research.addImageUrl(created.id, img.url)
          }
        } catch {
          // 8-cap or other attach failures: skip but don't abort.
        }
      }

      bumpDataVersion()

      const chosenProvider = provider
      const researchId = created.id
      const titleSnapshot = picked.title
      const contextSnapshot = trimmedContext

      reset()
      onClose()

      toast.show({
        kind: 'info',
        message: `Added ${titleSnapshot}. Finishing identification & appraisal in the background…`
      })

      const stage2InlineImages = pending.map((p) =>
        p.kind === 'data'
          ? ({ kind: 'data', data: p.data, mime: p.mime } as const)
          : ({ kind: 'url', url: p.url } as const)
      )

      startTask<{ researchId: number; title: string; enrichedFields: number }>({
        kind: 'listing-enrich',
        label: `Enriching ${titleSnapshot}`,
        meta: { researchId, title: titleSnapshot },
        run: async () => {
          const stage2 = await window.tessera.ai.run({
            provider: chosenProvider,
            prompt: stage2Prompt(picked, contextSnapshot),
            attachCollectionImages: undefined,
            // The research row already has the photos persisted; pass them
            // inline so Stage 2 can do vision-based grading + appraisal
            // without re-fetching from the (legacy) image_path URL.
            attachInlineImages: stage2InlineImages,
            allowWeb: true,
            jsonSchema: STAGE2_SCHEMA,
            timeoutMs: 600000,
            model: chosenProvider === 'claude' ? 'claude-opus-4-7' : undefined
          })
          console.log('[research-photo-enrich] stage 2 result:', {
            durationMs: stage2.durationMs,
            usage: stage2.usage,
            hasJson: stage2.json != null,
            json: stage2.json
          })
          if (!stage2.json) throw new Error('Enrichment returned no structured data')
          const data = stage2.json as Stage2Data
          const fields = mapStage2Fields(data, picked, contextSnapshot)
          // Count the fields that came back with real (non-fallback) data so
          // we can warn the user if enrichment ran but barely added anything.
          const enrichedFields = countEnrichedFields(data)
          await window.tessera.research.update(researchId, fields)
          return { researchId, title: fields.title ?? titleSnapshot, enrichedFields }
        },
        onComplete: (r) => {
          bumpDataVersion()
          if (r.enrichedFields < 2) {
            toast.show({
              kind: 'info',
              message: `${r.title} saved, but AI returned very little new data. Edit the row to fill in what's missing.`,
              duration: 10000
            })
          } else {
            toast.show({
              kind: 'success',
              message: `${r.title} identified & appraised.`
            })
          }
        },
        onError: (err) => {
          console.log('[research-photo-enrich] stage 2 error:', err)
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

  const isBusy = phase === 'identifying' || phase === 'saving'

  return (
    <Modal
      open={open}
      onClose={isBusy ? () => {} : onClose}
      title="Add research from photos"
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
            Upload, paste (Ctrl+V), or link to up to 8 photos. Add any context you have about
            the coin or listing — anything the seller said, claimed grade, suspected variety —
            and we'll factor it into identification and the valuation.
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

          <label className="flex flex-col gap-1">
            <span className="label">Context (optional)</span>
            <textarea
              value={context}
              onChange={(e) => setContext(e.target.value)}
              disabled={isBusy}
              placeholder={'e.g. "Seller described as Very Fine, 1902 Edward VII matt proof."'}
              rows={3}
              className="w-full rounded-sm border border-hairline bg-paper px-3 py-2 text-sm leading-snug text-navy placeholder-muted/70 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15 disabled:bg-paper-deep disabled:text-muted"
            />
          </label>

          <div className="rounded-sm border border-hairline bg-paper p-1">
            <CoinImageManager
              mode="buffered"
              pending={pending}
              onPendingChange={setPending}
            />
          </div>

          {phase === 'identifying' && <ThinkingIndicator running hint="quick first pass" />}
          {phase === 'saving' && <ThinkingIndicator running hint="saving listing" />}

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
                name="research-coin-candidate"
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
            name="research-coin-candidate"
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

/** Count Stage-2 response fields that came back with usable info (not null /
 *  not empty). Used to detect "ran successfully but returned almost nothing"
 *  cases so we can warn the user rather than silently leave them with a blank
 *  row. */
function countEnrichedFields(data: Stage2Data): number {
  const keys: (keyof Stage2Data)[] = [
    'year',
    'denomination',
    'mint_mark',
    'composition',
    'grade',
    'notes',
    'estimated_value_low',
    'estimated_value_high',
    'estimated_value_notes'
  ]
  let n = 0
  for (const k of keys) {
    const v = data[k]
    if (v == null) continue
    if (typeof v === 'string' && v.trim() === '') continue
    n += 1
  }
  return n
}

function mapStage2Fields(
  data: Stage2Data,
  picked: PickedCoin,
  context: string
): Partial<ResearchInput> {
  const next: Partial<ResearchInput> = {
    title: data.title?.trim() || picked.title,
    notes: data.notes ?? (context.trim() || null)
  }
  if (data.year != null) next.year = data.year
  else if (picked.year != null) next.year = picked.year
  if (data.country) next.country = data.country
  else if (picked.country) next.country = picked.country
  if (data.denomination) next.denomination = data.denomination
  else if (picked.denomination) next.denomination = picked.denomination
  if (data.mint_mark) next.mint_mark = data.mint_mark
  if (data.composition) next.composition = data.composition
  if (data.grade) next.grade = data.grade

  next.estimated_value_low = data.estimated_value_low ?? null
  next.estimated_value_high = data.estimated_value_high ?? null
  next.estimated_value_currency = data.estimated_value_currency
    ? data.estimated_value_currency.toUpperCase()
    : null
  next.estimated_value_notes = data.estimated_value_notes ?? null
  next.authenticity_concern = data.authenticity_concern === true ? 1 : 0
  next.authenticity_notes =
    data.authenticity_concern === true ? (data.authenticity_notes ?? null) : null
  return next
}
