import { useEffect, useState } from 'react'
import { Button } from '../components/Button'
import { Modal } from '../components/Modal'
import { Thumbnail } from '../components/Thumbnail'
import { formatDate, formatMoney } from '../lib/format'
import { researchImageRowSrc, researchImageSrc } from '../lib/images'
import type { ResearchImage, ResearchItem, ResearchStatus } from '@shared/types'

interface Props {
  item: ResearchItem
  onClose: () => void
  onEdit: () => void
  onPurchase: () => void
}

const statusBadge: Record<ResearchStatus, string> = {
  watching: 'border border-navy/40 text-navy',
  purchased: 'bg-navy text-cream',
  sold: 'bg-paper-deep text-navy/70',
  expired: 'bg-paper-deep text-muted',
  archived: 'bg-paper-deep text-muted'
}

export function ViewResearchModal({ item, onClose, onEdit, onPurchase }: Props): JSX.Element {
  const cur = item.estimated_value_currency || item.currency || 'GBP'
  const [images, setImages] = useState<ResearchImage[]>([])
  const [activeIndex, setActiveIndex] = useState(0)
  const legacyThumb = researchImageSrc(item)

  useEffect(() => {
    let cancelled = false
    void window.tessera.research.listImages(item.id).then((rows) => {
      if (!cancelled) setImages(rows)
    })
    return () => {
      cancelled = true
    }
  }, [item.id])

  const gallery: { key: string; src: string }[] =
    images.length > 0
      ? images.map((img) => ({ key: `img-${img.id}`, src: researchImageRowSrc(img) }))
      : legacyThumb
        ? [{ key: 'legacy', src: legacyThumb }]
        : []

  // Clamp active index when the gallery resolves so opening doesn't flash an
  // out-of-bounds index, and so reopening for a different item resets cleanly.
  useEffect(() => {
    if (activeIndex >= gallery.length) setActiveIndex(0)
  }, [gallery.length, activeIndex])

  // Left/right arrow keys step through the gallery.
  useEffect(() => {
    if (gallery.length < 2) return
    function onKey(e: KeyboardEvent): void {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setActiveIndex((i) => (i - 1 + gallery.length) % gallery.length)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        setActiveIndex((i) => (i + 1) % gallery.length)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [gallery.length])

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={item.title}
      width="max-w-3xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button variant="secondary" onClick={onEdit}>
            Edit
          </Button>
          <Button
            variant="primary"
            onClick={onPurchase}
            disabled={item.status === 'purchased'}
          >
            Mark as purchased
          </Button>
        </>
      }
    >
      {item.authenticity_concern === 1 && (
        <div className="mb-4 flex items-start gap-3 rounded-sm border border-amber-400 bg-amber-50 px-3 py-2.5">
          <span
            className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500 font-mono text-xs font-bold text-white"
            aria-hidden
          >
            !
          </span>
          <div className="min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-amber-900">
              Possible replica
            </div>
            {item.authenticity_notes && (
              <div className="mt-0.5 text-sm text-amber-900">{item.authenticity_notes}</div>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-[260px_1fr] gap-5">
        <div className="flex flex-col gap-3">
          {gallery.length > 0 ? (
            <>
              <Thumbnail
                src={gallery[Math.min(activeIndex, gallery.length - 1)].src}
                className="aspect-square w-full"
              />
              {gallery.length > 1 && (
                <div className="grid grid-cols-4 gap-2">
                  {gallery.map((g, idx) => {
                    const isActive = idx === activeIndex
                    return (
                      <button
                        key={g.key}
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        aria-pressed={isActive}
                        aria-label={`View image ${idx + 1} of ${gallery.length}`}
                        className={`block w-full overflow-hidden rounded-sm transition-all ${
                          isActive
                            ? 'shadow-[0_0_0_2px_var(--color-navy)]'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        <Thumbnail src={g.src} className="aspect-square w-full" />
                      </button>
                    )
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="flex aspect-square w-full items-center justify-center rounded-sm border border-dashed border-hairline bg-paper-deep font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
              no image
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            {item.status !== 'watching' && (
              <span
                className={`self-start rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] ${statusBadge[item.status]}`}
              >
                {item.status}
              </span>
            )}
            {item.listing_url && (
              <a
                href={item.listing_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-navy underline-offset-2 hover:underline"
              >
                Open listing ↗
              </a>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <Section title="Coin">
            <Row label="Year" value={item.year != null ? String(item.year) : null} mono />
            <Row label="Country" value={item.country} />
            <Row label="Denomination" value={item.denomination} />
            <Row label="Mint mark" value={item.mint_mark} />
            <Row label="Composition" value={item.composition} />
            <Row label="Grade" value={item.grade} />
          </Section>

          <Section title="Listing">
            <Row
              label="Asking price"
              value={
                item.listing_price != null
                  ? formatMoney(item.listing_price, item.currency || 'GBP')
                  : null
              }
              mono
            />
            <Row label="Source" value={item.source} />
            <Row label="Seller" value={item.seller} />
            <Row label="Observed" value={formatDate(item.observed_at ?? item.created_at)} mono />
          </Section>

          {(item.estimated_value_low != null ||
            item.estimated_value_high != null ||
            item.estimated_value_notes) && (
            <Section title="AI appraisal">
              <Row
                label="Est. value"
                value={
                  item.estimated_value_low != null || item.estimated_value_high != null
                    ? formatRange(item.estimated_value_low, item.estimated_value_high, cur)
                    : null
                }
                mono
              />
              {item.estimated_value_notes && (
                <div className="col-span-2 mt-1 whitespace-pre-line text-sm text-navy/85">
                  {item.estimated_value_notes}
                </div>
              )}
            </Section>
          )}

          {item.notes && (
            <Section title="Notes">
              <div className="col-span-2 whitespace-pre-line text-sm text-navy/85">
                {item.notes}
              </div>
            </Section>
          )}
        </div>
      </div>
    </Modal>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }): JSX.Element {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="label">{title}</div>
      <div className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-1 rounded-sm border border-hairline bg-paper p-3">
        {children}
      </div>
    </div>
  )
}

function Row({
  label,
  value,
  mono = false
}: {
  label: string
  value: string | null | undefined
  mono?: boolean
}): JSX.Element {
  return (
    <>
      <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">{label}</div>
      <div className={`text-sm text-navy ${mono ? 'nums' : ''}`}>
        {value ? value : <span className="text-muted">—</span>}
      </div>
    </>
  )
}

function formatRange(low: number | null, high: number | null, currency: string): string {
  if (low != null && high != null && low !== high) {
    return `${formatMoney(low, currency)} – ${formatMoney(high, currency)}`
  }
  if (low != null) return formatMoney(low, currency)
  if (high != null) return formatMoney(high, currency)
  return '—'
}
