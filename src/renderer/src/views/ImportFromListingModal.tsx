import { useEffect, useState } from 'react'
import { Button } from '../components/Button'
import { Modal } from '../components/Modal'
import { useToast } from '../components/Toast'
import { AiProviderPicker } from '../ai/AiProviderPicker'
import { ThinkingIndicator } from '../ai/ThinkingIndicator'
import { pickDefaultProvider, useAvailability } from '../ai/useAi'
import { useTasks } from '../tasks/TaskProvider'
import { todayIsoDate } from '../lib/format'
import type { AiProvider, AiRunOptions } from '@shared/ai-types'
import type { ResearchInput, ResearchSource } from '@shared/types'

interface Props {
  open: boolean
  onClose: () => void
}

const STAGE2_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: ['string', 'null'] },
    country: { type: ['string', 'null'] },
    year: { type: ['integer', 'null'] },
    denomination: { type: ['string', 'null'] },
    mint_mark: { type: ['string', 'null'] },
    composition: { type: ['string', 'null'] },
    grade: { type: ['string', 'null'] },
    notes: { type: ['string', 'null'] },
    listing_price: { type: ['number', 'null'] },
    currency: { type: ['string', 'null'] },
    source: { type: ['string', 'null'], enum: ['ebay', 'vinted', 'other', null] },
    seller: { type: ['string', 'null'] },
    estimated_value_low: { type: ['number', 'null'] },
    estimated_value_high: { type: ['number', 'null'] },
    estimated_value_currency: { type: ['string', 'null'] },
    estimated_value_notes: { type: ['string', 'null'] },
    authenticity_concern: { type: ['boolean', 'null'] },
    authenticity_notes: { type: ['string', 'null'] }
  },
  additionalProperties: false
}

interface Stage2Data {
  title?: string | null
  country?: string | null
  year?: number | null
  denomination?: string | null
  mint_mark?: string | null
  composition?: string | null
  grade?: string | null
  notes?: string | null
  listing_price?: number | null
  currency?: string | null
  source?: ResearchSource | null
  seller?: string | null
  estimated_value_low?: number | null
  estimated_value_high?: number | null
  estimated_value_currency?: string | null
  estimated_value_notes?: string | null
  authenticity_concern?: boolean | null
  authenticity_notes?: string | null
}

function stage2Prompt(url: string, hasImages: boolean): string {
  const imgClause = hasImages
    ? "The listing's photos are attached — load each one with the Read tool to inspect them visually before grading or judging authenticity. They're the primary visual signal."
    : "No photos were extractable server-side, so do your best with WebFetched text only."
  return `You are extracting structured details from a coin listing AND providing an independent appraisal. ${imgClause} Use WebFetch to load the URL for textual content (price, seller, description). Return ONLY a JSON object matching the schema. If a field cannot be confidently determined, return null — do not invent values.

URL: ${url}

Stage 1 — Listing data:
1. Prefer Schema.org JSON-LD blocks and OpenGraph meta tags for price, currency, seller.
2. Fall back to visible page text only if those are missing.

Stage 2 — Identify the coin (use the attached photos):
- year, country, denomination, mint mark, composition.
- "grade": numismatic grade (Fine / VF / EF / About UNC / MS-XX) judged from the visible wear and lustre in the photos. Return null only if the photos genuinely don't support a confident call.

Stage 3 — Appraise fair-market value:
- Use WebSearch to look up recent sold prices for this coin in this grade.
- Return a value range (low / high) — confident estimate, NOT the asking price.
- "estimated_value_currency": 3-letter ISO code; default to listing currency.
- "estimated_value_notes": 1–3 sentences citing what informed the estimate.

Stage 4 — Authenticity:
- Look at the photos for replica red flags (wrong colour/weight/details, modern surfaces, mass-produced look) AND the description text for words like "replica/copy/fantasy/novelty/souvenir".
- Set "authenticity_concern": true ONLY when there's a clear, specific reason to doubt the coin.
- "authenticity_notes": if concerned, explain why (1–2 sentences). Otherwise null.

Field guidance:
- "source": "ebay" for ebay.* domains, "vinted" for vinted.* domains, otherwise "other".
- "listing_price": numeric current asking price as a number, no currency symbol.
- "currency": 3-letter ISO code (e.g. GBP, USD, EUR).
- "title": clean coin description (e.g. "1967 UK Half Crown"), NOT the raw listing headline.
- "country": use the ISO 3166-1 short English name. Examples: "United Kingdom" (not "Great Britain", "Britain", "GB", or "UK"), "United States" (not "USA" or "America"), "Germany" (not "Deutschland"). For historical or colonial issuers (e.g. British India, USSR, German Empire), use the historical name verbatim.`
}

export function ImportFromListingModal({ open, onClose }: Props): JSX.Element | null {
  const { availability } = useAvailability()
  const [provider, setProvider] = useState<AiProvider | null>(null)
  const [url, setUrl] = useState('')
  const [stage1Loading, setStage1Loading] = useState(false)
  const [stageHint, setStageHint] = useState<string>('')
  const [error, setError] = useState<string | null>(null)
  const { startTask, bumpDataVersion } = useTasks()
  const toast = useToast()

  useEffect(() => {
    if (open) {
      setUrl('')
      setError(null)
      setStage1Loading(false)
      setStageHint('')
      setProvider(pickDefaultProvider(availability))
    }
  }, [open, availability])

  if (!open) return null

  async function go(): Promise<void> {
    if (!provider || !url.trim()) return
    setStage1Loading(true)
    setError(null)

    const trimmed = url.trim()

    try {
      // Pre-fetch — server-side scrape of OG / JSON-LD image URLs + og:title,
      // so the row appears in the list almost immediately. Stage 2 will
      // rewrite the title and fill in the rest in the background.
      setStageHint('reading listing page')
      const meta = await window.tessera.research.fetchListingMeta(trimmed)
      const imageUrls = meta.ok ? meta.images : []

      const inlineImages: AiRunOptions['attachInlineImages'] =
        imageUrls.length > 0 ? imageUrls.map((u) => ({ kind: 'url' as const, url: u })) : undefined

      // Use the seller's listing title as a placeholder. Often verbose
      // ("1902 Edward VII Silver Crown UK Coin Britannia Britain Rare!!") but
      // recognisable enough to display in the list. Stage 2 produces a clean
      // numismatic title and overwrites it.
      const placeholderTitle = trimListingTitle(meta.title?.trim() || '') || '(unknown coin)'
      const detectedSource = guessSourceFromUrl(trimmed)
      const primaryImage = imageUrls[0] ?? null
      const finalTitle = placeholderTitle

      setStageHint(
        imageUrls.length > 0
          ? `${imageUrls.length} photo${imageUrls.length === 1 ? '' : 's'} found · adding to list`
          : 'no photos extracted · adding to list'
      )

      const minimalInput: ResearchInput = {
        title: finalTitle,
        country: null,
        year: null,
        denomination: null,
        mint_mark: null,
        composition: null,
        grade: null,
        notes: 'AI is finishing the import in the background…',
        image_path: primaryImage,
        listing_price: null,
        currency: null,
        source: detectedSource,
        listing_url: trimmed,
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
      const created = await window.tessera.research.create(minimalInput)

      // Persist ALL extracted images (up to 8) as research_images rows so
      // they survive even if the listing disappears later, AND so they all
      // travel across when the user marks the listing as purchased.
      if (imageUrls.length > 0) {
        await window.tessera.research.setImagesFromUrls(created.id, imageUrls)
      }

      bumpDataVersion()

      const importedUrl = trimmed
      const chosenProvider = provider
      const stage2Images = inlineImages
      onClose()

      toast.show({
        kind: 'info',
        message: `Importing ${finalTitle}… we'll keep working on the details in the background.`
      })

      startTask<{ researchId: number; title: string }>({
        kind: 'listing-enrich',
        label: `Enriching ${finalTitle}`,
        meta: { researchId: created.id, title: finalTitle, url: importedUrl },
        run: async () => {
          const stage2 = await window.tessera.ai.run({
            provider: chosenProvider,
            prompt: stage2Prompt(importedUrl, !!stage2Images),
            attachInlineImages: stage2Images,
            allowWeb: true,
            jsonSchema: STAGE2_SCHEMA,
            timeoutMs: 600000,
            // Heavy reasoning + vision + web search — use Opus for Claude.
            model: chosenProvider === 'claude' ? 'claude-opus-4-7' : undefined
          })
          if (!stage2.json) throw new Error('Enrichment returned no structured data')
          const fields = mapStage2(stage2.json as Stage2Data, finalTitle, detectedSource, primaryImage)
          await window.tessera.research.update(created.id, fields)
          return { researchId: created.id, title: fields.title ?? finalTitle }
        },
        onComplete: (r) => {
          bumpDataVersion()
          toast.show({
            kind: 'success',
            message: `${r.title} fully imported.`
          })
        },
        onError: (err) => {
          toast.show({
            kind: 'error',
            message: `Couldn't enrich ${finalTitle}: ${err}`,
            duration: 10000
          })
        }
      })
    } catch (e) {
      const msg = (e as Error).message
      setError(
        /timed out/i.test(msg)
          ? `${msg} — try again, switch to the other provider, or add the listing manually if it keeps failing.`
          : msg
      )
      setStage1Loading(false)
      setStageHint('')
    }
  }

  return (
    <Modal
      open={open}
      onClose={stage1Loading ? () => {} : onClose}
      title="Import from listing URL"
      width="max-w-md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={stage1Loading}>
            Cancel
          </Button>
          <Button variant="primary" onClick={go} disabled={!provider || !url.trim() || stage1Loading}>
            {stage1Loading ? 'Identifying…' : 'Import'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">
          Paste an eBay or Vinted URL. We'll pull the photos directly from the page, identify the coin
          quickly, then continue enriching the details (grade, value range, authenticity check) in the
          background.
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

        <input
          autoFocus
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !stage1Loading && url.trim() && provider) {
              e.preventDefault()
              void go()
            }
          }}
          disabled={stage1Loading}
          placeholder="https://www.ebay.co.uk/itm/..."
          className="h-9 w-full rounded-sm border border-hairline bg-paper px-3 text-sm text-navy placeholder-muted/70 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15 disabled:bg-paper-deep"
        />

        {stage1Loading && <ThinkingIndicator running hint={stageHint || 'quick first pass'} />}

        {error && (
          <div className="rounded-sm border border-red-300/60 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </div>
        )}
      </div>
    </Modal>
  )
}

function guessSourceFromUrl(url: string): ResearchSource {
  const lower = url.toLowerCase()
  if (lower.includes('ebay.')) return 'ebay'
  if (lower.includes('vinted.')) return 'vinted'
  return 'other'
}

/** Strip common listing-title noise: site suffixes, ALL-CAPS exclamations,
 *  trailing pipes. We keep the seller's headline largely intact since Stage 2
 *  will overwrite it with a clean version, but cap the length so the list
 *  view doesn't become a wall of text. */
function trimListingTitle(raw: string): string {
  if (!raw) return ''
  let t = raw
  // Drop common site suffix patterns like " | eBay" or " - Vinted".
  t = t.replace(/\s*[|\-–·]\s*(eBay|Vinted)\b.*$/i, '')
  t = t.trim()
  if (t.length > 120) t = t.slice(0, 117) + '…'
  return t
}

function mapStage2(
  data: Stage2Data,
  fallbackTitle: string,
  fallbackSource: ResearchSource,
  primaryImage: string | null
): Partial<ResearchInput> {
  return {
    title: data.title?.trim() || fallbackTitle,
    country: data.country ?? null,
    year: data.year ?? null,
    denomination: data.denomination ?? null,
    mint_mark: data.mint_mark ?? null,
    composition: data.composition ?? null,
    grade: data.grade ?? null,
    notes: data.notes ?? null,
    // Keep the primary image we extracted server-side rather than letting the
    // model substitute its own (often-wrong) URL.
    image_path: primaryImage,
    listing_price: data.listing_price ?? null,
    currency: data.currency ? data.currency.toUpperCase() : null,
    source: data.source ?? fallbackSource,
    seller: data.seller ?? null,
    estimated_value_low: data.estimated_value_low ?? null,
    estimated_value_high: data.estimated_value_high ?? null,
    estimated_value_currency: data.estimated_value_currency
      ? data.estimated_value_currency.toUpperCase()
      : null,
    estimated_value_notes: data.estimated_value_notes ?? null,
    authenticity_concern: data.authenticity_concern === true ? 1 : 0,
    authenticity_notes:
      data.authenticity_concern === true ? (data.authenticity_notes ?? null) : null
  }
}
