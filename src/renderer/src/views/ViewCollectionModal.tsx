import { useEffect, useState } from 'react'
import { Button } from '../components/Button'
import { Modal } from '../components/Modal'
import { Markdown } from '../components/Markdown'
import { Thumbnail } from '../components/Thumbnail'
import { formatDate, formatMoney, formatRange } from '../lib/format'
import type { CoinAppraisal, CoinImage, CollectionItem } from '@shared/types'

interface Props {
  item: CollectionItem
  onClose: () => void
  onEdit: () => void
  onAppraise: () => void
}

export function ViewCollectionModal({ item, onClose, onEdit, onAppraise }: Props): JSX.Element {
  const [images, setImages] = useState<CoinImage[]>([])
  const [latestAppraisal, setLatestAppraisal] = useState<CoinAppraisal | null>(null)
  const [historyCount, setHistoryCount] = useState(0)
  const [activeIndex, setActiveIndex] = useState(0)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      window.tessera.collection.listImages(item.id),
      window.tessera.collection.listAppraisals(item.id)
    ]).then(([imgs, appraisals]) => {
      if (cancelled) return
      setImages(imgs)
      setHistoryCount(appraisals.length)
      setLatestAppraisal(appraisals[0] ?? null)
    })
    return () => {
      cancelled = true
    }
  }, [item.id])

  useEffect(() => {
    if (activeIndex >= images.length) setActiveIndex(0)
  }, [images.length, activeIndex])

  useEffect(() => {
    if (images.length < 2) return
    function onKey(e: KeyboardEvent): void {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setActiveIndex((i) => (i - 1 + images.length) % images.length)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        setActiveIndex((i) => (i + 1) % images.length)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [images.length])

  const valuationCurrency = item.estimated_value_currency || 'GBP'

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={item.title}
      width="max-w-4xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button variant="secondary" onClick={onEdit}>
            Edit
          </Button>
          <Button variant="primary" onClick={onAppraise}>
            {latestAppraisal ? 'Re-appraise' : 'Appraise'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-[260px_1fr] gap-5">
        <div className="flex flex-col gap-3">
          {images.length > 0 ? (
            <>
              <Thumbnail
                src={imageSrc(images[Math.min(activeIndex, images.length - 1)])}
                className="aspect-square w-full"
              />
              {images.length > 1 && (
                <div className="grid grid-cols-4 gap-2">
                  {images.map((img, idx) => {
                    const isActive = idx === activeIndex
                    return (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        aria-pressed={isActive}
                        aria-label={`View image ${idx + 1} of ${images.length}`}
                        className={`block w-full overflow-hidden rounded-sm transition-all ${
                          isActive
                            ? 'shadow-[0_0_0_2px_var(--color-navy)]'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        <Thumbnail src={imageSrc(img)} className="aspect-square w-full" />
                      </button>
                    )
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="flex aspect-square w-full items-center justify-center rounded-sm border border-dashed border-hairline bg-paper-deep font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
              no images
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          {(item.estimated_value_low != null || item.estimated_value_high != null) && (
            <div className="rounded-sm border border-hairline bg-paper-deep p-3">
              <div className="label">Valuation</div>
              <div className="nums display mt-1 text-2xl text-navy">
                {formatRange(
                  item.estimated_value_low,
                  item.estimated_value_high,
                  valuationCurrency
                )}
              </div>
              {item.purchase_price != null &&
                item.estimated_value_low != null &&
                item.estimated_value_high != null && (
                  <div className="nums mt-1 text-xs text-muted">
                    paid {formatMoney(item.purchase_price)}
                  </div>
                )}
            </div>
          )}

          <Section title="Coin">
            <Row label="Year" value={item.year != null ? String(item.year) : null} mono />
            <Row label="Country" value={item.country} />
            <Row label="Denomination" value={item.denomination} />
            <Row label="Mint mark" value={item.mint_mark} />
            <Row label="Composition" value={item.composition} />
            <Row label="Grade" value={item.grade} />
          </Section>

          <Section title="Acquisition">
            <Row
              label="Paid"
              value={item.purchase_price != null ? formatMoney(item.purchase_price) : null}
              mono
            />
            <Row label="Date" value={formatDate(item.purchase_date)} mono />
            <Row label="Source" value={item.purchase_source} />
            {item.research_id != null && (
              <Row label="From research" value={`Listing #${item.research_id}`} />
            )}
          </Section>

          {item.notes && (
            <Section title="Notes">
              <div className="col-span-2 whitespace-pre-line text-sm text-navy/85">
                {item.notes}
              </div>
            </Section>
          )}
        </div>
      </div>

      {latestAppraisal && (
        <div className="mt-5 rounded-sm border border-hairline bg-paper p-4">
          <div className="label mb-2 flex flex-wrap items-center justify-between gap-2">
            <span>
              Latest appraisal · {latestAppraisal.provider}
              {latestAppraisal.model && ` · ${latestAppraisal.model}`}
              {historyCount > 1 && ` · ${historyCount} on file`}
            </span>
            <span className="nums">{formatDate(latestAppraisal.created_at)}</span>
          </div>
          <Markdown>{latestAppraisal.markdown}</Markdown>
        </div>
      )}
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

function imageSrc(img: CoinImage): string {
  if (img.kind === 'data') return `tessera-image://coin/${img.id}`
  if (img.kind === 'url' && img.url) return img.url
  return ''
}
