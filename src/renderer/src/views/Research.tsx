import { useEffect, useMemo, useState } from 'react'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { Modal } from '../components/Modal'
import { Thumbnail } from '../components/Thumbnail'
import { SelectField, TextField, NumberField } from '../components/Field'
import { CoinForm, CoinFormState, blankCoinForm } from '../forms/CoinForm'
import { formatDate, formatMoney, todayIsoDate } from '../lib/format'
import { researchImageSrc } from '../lib/images'
import { AddResearchPhotosModal } from './AddResearchPhotosModal'
import { ImportFromListingModal } from './ImportFromListingModal'
import { ViewResearchModal } from './ViewResearchModal'
import { useAvailability } from '../ai/useAi'
import { useTasks } from '../tasks/TaskProvider'
import type { ResearchInput, ResearchItem, ResearchSource, ResearchStatus } from '@shared/types'

interface ListingFieldsState {
  listing_price: string
  currency: string
  source: ResearchSource
  listing_url: string
  seller: string
  status: ResearchStatus
  observed_at: string
  estimated_value_low: string
  estimated_value_high: string
  estimated_value_currency: string
  estimated_value_notes: string
  authenticity_concern: number
  authenticity_notes: string
}

function formatRange(
  low: number | null,
  high: number | null,
  currency: string
): string {
  if (low != null && high != null && low !== high) {
    return `${formatMoney(low, currency)} – ${formatMoney(high, currency)}`
  }
  if (low != null) return formatMoney(low, currency)
  if (high != null) return formatMoney(high, currency)
  return '—'
}

function compareToEstimate(
  asking: number | null,
  low: number | null,
  high: number | null
): { kind: 'below' | 'within' | 'above'; label: string } | null {
  if (asking == null || (low == null && high == null)) return null
  if (low != null && asking < low) return { kind: 'below', label: 'Below estimate' }
  if (high != null && asking > high) return { kind: 'above', label: 'Above estimate' }
  return { kind: 'within', label: 'Within estimate' }
}

function blankExtra(): ListingFieldsState {
  return {
    listing_price: '',
    currency: 'GBP',
    source: 'ebay',
    listing_url: '',
    seller: '',
    status: 'watching',
    observed_at: todayIsoDate(),
    estimated_value_low: '',
    estimated_value_high: '',
    estimated_value_currency: '',
    estimated_value_notes: '',
    authenticity_concern: 0,
    authenticity_notes: ''
  }
}

const SOURCES: ResearchSource[] = ['ebay', 'vinted', 'other']
const STATUSES: ResearchStatus[] = ['watching', 'purchased', 'sold', 'expired', 'archived']

const statusBadge: Record<ResearchStatus, string> = {
  watching: 'border border-navy/40 text-navy',
  purchased: 'bg-navy text-cream',
  sold: 'bg-paper-deep text-navy/70',
  expired: 'bg-paper-deep text-muted',
  archived: 'bg-paper-deep text-muted'
}

interface Props {
  onNavigateToCollection: () => void
}

export function ResearchView({ onNavigateToCollection }: Props): JSX.Element {
  const [items, setItems] = useState<ResearchItem[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<ResearchItem | null>(null)
  const [viewing, setViewing] = useState<ResearchItem | null>(null)
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [photoImporting, setPhotoImporting] = useState(false)
  const [purchasing, setPurchasing] = useState<ResearchItem | null>(null)
  const [showPurchased, setShowPurchased] = useState(false)
  const { availability } = useAvailability()
  const { dataVersion, tasks } = useTasks()
  const enrichingIds = useMemo(
    () =>
      new Set(
        tasks
          .filter((t) => t.kind === 'listing-enrich' && t.status === 'running')
          .map((t) => Number(t.meta?.researchId))
          .filter((n) => Number.isFinite(n))
      ),
    [tasks]
  )

  async function refresh(): Promise<void> {
    setLoading(true)
    setItems(await window.tessera.research.list())
    setLoading(false)
  }

  useEffect(() => {
    refresh()
  }, [dataVersion])

  const filtered = useMemo(
    () => (showPurchased ? items : items.filter((i) => i.status !== 'purchased')),
    [items, showPurchased]
  )
  const purchasedCount = useMemo(
    () => items.filter((i) => i.status === 'purchased').length,
    [items]
  )

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h1 className="display text-2xl text-navy">Research</h1>
          <p className="text-sm text-muted">
            Listings to watch from eBay, Vinted, and elsewhere.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {purchasedCount > 0 && (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-navy/80">
              <input
                type="checkbox"
                checked={showPurchased}
                onChange={(e) => setShowPurchased(e.target.checked)}
                className="h-4 w-4 accent-navy"
              />
              Show purchased{' '}
              <span className="nums font-mono text-[10px] text-muted">({purchasedCount})</span>
            </label>
          )}
          <Button variant="secondary" onClick={() => setCreating(true)}>
            Add manually
          </Button>
          {availability?.any && (
            <>
              <Button variant="secondary" onClick={() => setPhotoImporting(true)}>
                Add from photos
              </Button>
              <Button variant="primary" onClick={() => setImporting(true)}>
                Add from listing
              </Button>
            </>
          )}
        </div>
      </div>

      {loading ? (
        <div className="text-sm text-muted">Loading…</div>
      ) : filtered.length === 0 ? (
        items.length === 0 ? (
          <EmptyState
            title="Add a listing to watch."
            description={
              availability?.any
                ? 'Paste an eBay/Vinted URL, drop in some photos, or add one manually.'
                : 'Add one manually, or set up Claude/Codex to auto-import from a URL or photos.'
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="secondary" onClick={() => setCreating(true)}>
                  Add manually
                </Button>
                {availability?.any && (
                  <Button variant="secondary" onClick={() => setPhotoImporting(true)}>
                    Add from photos
                  </Button>
                )}
                {availability?.any && (
                  <Button variant="primary" onClick={() => setImporting(true)}>
                    Add from listing
                  </Button>
                )}
              </div>
            }
          />
        ) : (
          <EmptyState
            title="Nothing to watch right now."
            description={
              purchasedCount > 0
                ? `${purchasedCount} purchased ${purchasedCount === 1 ? 'listing is' : 'listings are'} hidden — tick "Show purchased" to see them.`
                : undefined
            }
          />
        )
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((r) => (
            <ResearchCard
              key={r.id}
              item={r}
              enriching={enrichingIds.has(r.id)}
              onEdit={() => setEditing(r)}
              onPurchase={() => setPurchasing(r)}
              onView={() => setViewing(r)}
            />
          ))}
        </div>
      )}

      <CreateResearchModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={async () => {
          setCreating(false)
          await refresh()
        }}
      />

      <ImportFromListingModal open={importing} onClose={() => setImporting(false)} />

      <AddResearchPhotosModal
        open={photoImporting}
        onClose={() => setPhotoImporting(false)}
      />

      {viewing && (
        <ViewResearchModal
          item={viewing}
          onClose={() => setViewing(null)}
          onEdit={() => {
            setEditing(viewing)
            setViewing(null)
          }}
          onPurchase={() => {
            setPurchasing(viewing)
            setViewing(null)
          }}
        />
      )}

      {editing && (
        <EditResearchModal
          item={editing}
          onClose={() => setEditing(null)}
          onChanged={async () => {
            setEditing(null)
            await refresh()
          }}
        />
      )}

      {purchasing && (
        <MarkAsPurchasedModal
          item={purchasing}
          onClose={() => setPurchasing(null)}
          onDone={async () => {
            setPurchasing(null)
            await refresh()
            onNavigateToCollection()
          }}
        />
      )}
    </div>
  )
}

function ResearchCard({
  item,
  enriching,
  onEdit,
  onPurchase,
  onView
}: {
  item: ResearchItem
  enriching: boolean
  onEdit: () => void
  onPurchase: () => void
  onView: () => void
}): JSX.Element {
  const cur = item.estimated_value_currency || item.currency || 'GBP'
  const valueComparison = compareToEstimate(
    item.listing_price,
    item.estimated_value_low,
    item.estimated_value_high
  )
  const thumbSrc = researchImageSrc(item)

  return (
    <div
      className="cursor-pointer rounded-md border border-hairline bg-paper p-4 transition-colors hover:bg-paper-deep/60"
      onClick={onView}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onView()
        }
      }}
    >
      {enriching && (
        <div className="mb-3 flex items-center gap-2 rounded-sm border border-hairline bg-paper-deep px-2.5 py-1.5">
          <span
            className="inline-block h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-navy"
            aria-hidden
          />
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-navy">
            Enriching in background…
          </span>
        </div>
      )}
      {item.authenticity_concern === 1 && (
        <div
          className="mb-3 flex items-start gap-2 rounded-sm border border-amber-400 bg-amber-50 px-2.5 py-2"
          title={item.authenticity_notes ?? undefined}
        >
          <span
            className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500 font-mono text-[10px] font-bold text-white"
            aria-hidden
          >
            !
          </span>
          <div className="min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-amber-900">
              Possible replica
            </div>
            {item.authenticity_notes && (
              <div className="mt-0.5 line-clamp-2 text-xs text-amber-900/85">
                {item.authenticity_notes}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex items-start gap-3">
        {thumbSrc ? (
          <Thumbnail src={thumbSrc} className="h-20 w-20" />
        ) : (
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-sm border border-dashed border-hairline bg-paper-deep font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
            no image
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate font-medium text-navy">{item.title}</div>
              <div className="nums mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                {item.year && <span>{item.year}</span>}
                {item.denomination && <span>· {item.denomination}</span>}
                {item.country && <span>· {item.country}</span>}
                {item.grade && <span>· {item.grade}</span>}
              </div>
            </div>
            {item.status !== 'watching' && (
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] ${statusBadge[item.status]}`}
              >
                {item.status}
              </span>
            )}
          </div>

          <div className="mt-3 flex items-end justify-between gap-3 text-sm">
            <div className="min-w-0">
              <div className="display nums text-xl text-navy">
                {formatMoney(item.listing_price, item.currency || 'GBP')}
              </div>
              <div className="nums text-xs text-muted">
                {item.source} · seen {formatDate(item.observed_at ?? item.created_at)}
              </div>
            </div>
            {(item.estimated_value_low != null || item.estimated_value_high != null) && (
              <div className="text-right">
                <div className="label text-muted">Est. value</div>
                <div className="nums text-sm font-medium text-navy">
                  {formatRange(item.estimated_value_low, item.estimated_value_high, cur)}
                </div>
                {valueComparison && (
                  <div
                    className={`mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] ${
                      valueComparison.kind === 'below'
                        ? 'text-emerald-800'
                        : valueComparison.kind === 'above'
                          ? 'text-amber-900'
                          : 'text-muted'
                    }`}
                  >
                    {valueComparison.label}
                  </div>
                )}
              </div>
            )}
            {item.listing_url && (
              <a
                href={item.listing_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="shrink-0 text-xs font-medium text-navy underline-offset-2 hover:underline"
              >
                View listing ↗
              </a>
            )}
          </div>
        </div>
      </div>


      {!enriching && (
        <div className="mt-4 flex items-center justify-end gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation()
              onEdit()
            }}
          >
            Edit
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={(e) => {
              e.stopPropagation()
              onPurchase()
            }}
            disabled={item.status === 'purchased'}
          >
            Mark as purchased
          </Button>
        </div>
      )}
    </div>
  )
}

function CreateResearchModal({
  open,
  onClose,
  onCreated
}: {
  open: boolean
  onClose: () => void
  onCreated: () => void
}): JSX.Element {
  const [form, setForm] = useState<CoinFormState>(blankCoinForm())
  const [extra, setExtra] = useState<ListingFieldsState>(blankExtra())
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setForm(blankCoinForm())
      setExtra(blankExtra())
    }
  }, [open])

  async function save(): Promise<void> {
    if (!form.title.trim()) return
    setSaving(true)
    const input: ResearchInput = {
      title: form.title.trim(),
      country: form.country || null,
      year: form.year ? Number(form.year) : null,
      denomination: form.denomination || null,
      mint_mark: form.mint_mark || null,
      composition: form.composition || null,
      grade: form.grade || null,
      notes: form.notes || null,
      image_path: form.image_path || null,
      listing_price: extra.listing_price ? Number(extra.listing_price) : null,
      currency: extra.currency || null,
      source: extra.source,
      listing_url: extra.listing_url || null,
      seller: extra.seller || null,
      status: extra.status,
      observed_at: extra.observed_at || null,
      estimated_value_low: extra.estimated_value_low ? Number(extra.estimated_value_low) : null,
      estimated_value_high: extra.estimated_value_high ? Number(extra.estimated_value_high) : null,
      estimated_value_currency: extra.estimated_value_currency || null,
      estimated_value_notes: extra.estimated_value_notes || null,
      authenticity_concern: extra.authenticity_concern,
      authenticity_notes: extra.authenticity_notes || null
    }
    await window.tessera.research.create(input)
    setSaving(false)
    onCreated()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add research listing"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={saving || !form.title.trim()}>
            {saving ? 'Saving…' : 'Save listing'}
          </Button>
        </>
      }
    >
      <CoinForm value={form} onChange={setForm}>
        <ListingFields value={extra} onChange={setExtra} />
      </CoinForm>
    </Modal>
  )
}

function EditResearchModal({
  item,
  onClose,
  onChanged
}: {
  item: ResearchItem
  onClose: () => void
  onChanged: () => void
}): JSX.Element {
  const [form, setForm] = useState<CoinFormState>({
    title: item.title,
    country: item.country ?? '',
    year: item.year != null ? String(item.year) : '',
    denomination: item.denomination ?? '',
    mint_mark: item.mint_mark ?? '',
    composition: item.composition ?? '',
    grade: item.grade ?? '',
    notes: item.notes ?? '',
    image_path: item.image_path ?? ''
  })
  const [extra, setExtra] = useState({
    listing_price: item.listing_price != null ? String(item.listing_price) : '',
    currency: item.currency ?? 'GBP',
    source: item.source,
    listing_url: item.listing_url ?? '',
    seller: item.seller ?? '',
    status: item.status,
    observed_at: item.observed_at ?? '',
    estimated_value_low: item.estimated_value_low != null ? String(item.estimated_value_low) : '',
    estimated_value_high:
      item.estimated_value_high != null ? String(item.estimated_value_high) : '',
    estimated_value_currency: item.estimated_value_currency ?? '',
    estimated_value_notes: item.estimated_value_notes ?? '',
    authenticity_concern: item.authenticity_concern,
    authenticity_notes: item.authenticity_notes ?? ''
  })
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save(): Promise<void> {
    setSaving(true)
    await window.tessera.research.update(item.id, {
      title: form.title.trim(),
      country: form.country || null,
      year: form.year ? Number(form.year) : null,
      denomination: form.denomination || null,
      mint_mark: form.mint_mark || null,
      composition: form.composition || null,
      grade: form.grade || null,
      notes: form.notes || null,
      image_path: form.image_path || null,
      listing_price: extra.listing_price ? Number(extra.listing_price) : null,
      currency: extra.currency || null,
      source: extra.source,
      listing_url: extra.listing_url || null,
      seller: extra.seller || null,
      status: extra.status,
      observed_at: extra.observed_at || null,
      estimated_value_low: extra.estimated_value_low ? Number(extra.estimated_value_low) : null,
      estimated_value_high: extra.estimated_value_high ? Number(extra.estimated_value_high) : null,
      estimated_value_currency: extra.estimated_value_currency || null,
      estimated_value_notes: extra.estimated_value_notes || null,
      authenticity_concern: extra.authenticity_concern,
      authenticity_notes: extra.authenticity_notes || null
    })
    setSaving(false)
    onChanged()
  }

  async function remove(): Promise<void> {
    await window.tessera.research.remove(item.id)
    onChanged()
  }

  return (
    <Modal
      open={true}
      onClose={onClose}
      title="Edit listing"
      footer={
        <>
          {confirmDelete ? (
            <>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                Keep
              </Button>
              <Button variant="danger" onClick={remove}>
                Confirm delete
              </Button>
            </>
          ) : (
            <>
              <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                Delete
              </Button>
              <div className="flex-1" />
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button variant="primary" onClick={save} disabled={saving || !form.title.trim()}>
                {saving ? 'Saving…' : 'Save changes'}
              </Button>
            </>
          )}
        </>
      }
    >
      <CoinForm value={form} onChange={setForm}>
        <ListingFields value={extra} onChange={setExtra} />
        <AppraisalFields value={extra} onChange={setExtra} />
      </CoinForm>
    </Modal>
  )
}

function MarkAsPurchasedModal({
  item,
  onClose,
  onDone
}: {
  item: ResearchItem
  onClose: () => void
  onDone: () => void
}): JSX.Element {
  const [price, setPrice] = useState(item.listing_price != null ? String(item.listing_price) : '')
  const [date, setDate] = useState(todayIsoDate())
  const [source, setSource] = useState(item.source === 'other' ? '' : item.source)
  const [saving, setSaving] = useState(false)
  const { bumpDataVersion } = useTasks()

  async function save(): Promise<void> {
    setSaving(true)
    await window.tessera.research.markAsPurchased(item.id, {
      purchase_price: price ? Number(price) : null,
      purchase_date: date || null,
      purchase_source: source || null
    })
    setSaving(false)
    bumpDataVersion()
    onDone()
  }

  return (
    <Modal
      open={true}
      onClose={onClose}
      title="Mark as purchased"
      width="max-w-md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Add to collection'}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-navy/80">
        Copies <strong className="text-navy">{item.title}</strong> into your collection and links
        back to this listing.
      </p>
      <div className="grid grid-cols-1 gap-3">
        <NumberField
          label="Purchase price"
          step="0.01"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder={item.listing_price != null ? String(item.listing_price) : ''}
        />
        <label className="flex flex-col gap-1">
          <span className="label">
            Purchase date
          </span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-9 rounded-sm border border-hairline bg-paper px-3 text-sm text-navy focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
          />
        </label>
        <TextField
          label="Source"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          placeholder="eBay, Vinted, dealer…"
        />
      </div>
    </Modal>
  )
}

function ListingFields({
  value,
  onChange
}: {
  value: ListingFieldsState
  onChange: React.Dispatch<React.SetStateAction<ListingFieldsState>>
}): JSX.Element {
  function set<K extends keyof ListingFieldsState>(key: K, v: ListingFieldsState[K]): void {
    onChange({ ...value, [key]: v })
  }
  return (
    <div className="col-span-2 mt-2 grid grid-cols-3 gap-3 rounded-sm border border-hairline bg-paper-deep p-3">
      <NumberField
        label="Listing price"
        step="0.01"
        value={value.listing_price}
        onChange={(e) => set('listing_price', e.target.value)}
      />
      <TextField
        label="Currency"
        value={value.currency}
        onChange={(e) => set('currency', e.target.value)}
        placeholder="GBP"
      />
      <SelectField
        label="Source"
        value={value.source}
        onChange={(e) => set('source', e.target.value as ResearchSource)}
      >
        {SOURCES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Seller"
        value={value.seller}
        onChange={(e) => set('seller', e.target.value)}
      />
      <SelectField
        label="Status"
        value={value.status}
        onChange={(e) => set('status', e.target.value as ResearchStatus)}
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </SelectField>
      <label className="flex flex-col gap-1">
        <span className="label">
          Observed on
        </span>
        <input
          type="date"
          value={value.observed_at}
          onChange={(e) => set('observed_at', e.target.value)}
          className="h-9 rounded-sm border border-hairline bg-paper px-3 text-sm text-navy focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
        />
      </label>
      <TextField
        label="Listing URL"
        value={value.listing_url}
        onChange={(e) => set('listing_url', e.target.value)}
        placeholder="https://www.ebay.co.uk/itm/…"
        className="col-span-3"
      />
    </div>
  )
}

function AppraisalFields({
  value,
  onChange
}: {
  value: ListingFieldsState
  onChange: React.Dispatch<React.SetStateAction<ListingFieldsState>>
}): JSX.Element {
  function set<K extends keyof ListingFieldsState>(key: K, v: ListingFieldsState[K]): void {
    onChange({ ...value, [key]: v })
  }
  const hasAny =
    value.estimated_value_low ||
    value.estimated_value_high ||
    value.estimated_value_notes ||
    value.authenticity_concern === 1 ||
    value.authenticity_notes
  return (
    <div className="col-span-2 mt-2 rounded-sm border border-hairline bg-paper-deep p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="label">AI appraisal</span>
        {hasAny && (
          <button
            type="button"
            onClick={() => {
              onChange({
                ...value,
                estimated_value_low: '',
                estimated_value_high: '',
                estimated_value_currency: '',
                estimated_value_notes: '',
                authenticity_concern: 0,
                authenticity_notes: ''
              })
            }}
            className="text-xs text-muted hover:text-navy"
          >
            Clear
          </button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <NumberField
          label="Est. value low"
          step="0.01"
          value={value.estimated_value_low}
          onChange={(e) => set('estimated_value_low', e.target.value)}
        />
        <NumberField
          label="Est. value high"
          step="0.01"
          value={value.estimated_value_high}
          onChange={(e) => set('estimated_value_high', e.target.value)}
        />
        <TextField
          label="Currency"
          value={value.estimated_value_currency}
          onChange={(e) => set('estimated_value_currency', e.target.value)}
          placeholder="GBP"
        />
        <label className="col-span-3 flex flex-col gap-1">
          <span className="label">Notes</span>
          <textarea
            value={value.estimated_value_notes}
            onChange={(e) => set('estimated_value_notes', e.target.value)}
            placeholder="Reasoning, comparable sold listings, condition factors…"
            rows={3}
            className="w-full rounded-sm border border-hairline bg-paper px-3 py-2 text-sm leading-snug text-navy placeholder-muted/70 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
          />
        </label>
        <label className="col-span-3 flex items-center gap-2 rounded-sm border border-hairline bg-paper px-3 py-2 text-sm text-navy">
          <input
            type="checkbox"
            checked={value.authenticity_concern === 1}
            onChange={(e) => set('authenticity_concern', e.target.checked ? 1 : 0)}
            className="h-4 w-4 accent-navy"
          />
          Possible replica or fake — flag this listing
        </label>
        {value.authenticity_concern === 1 && (
          <label className="col-span-3 flex flex-col gap-1">
            <span className="label">Reason for concern</span>
            <textarea
              value={value.authenticity_notes}
              onChange={(e) => set('authenticity_notes', e.target.value)}
              placeholder="What makes you (or the AI) suspect a replica?"
              rows={2}
              className="w-full rounded-sm border border-hairline bg-paper px-3 py-2 text-sm leading-snug text-navy placeholder-muted/70 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
            />
          </label>
        )}
      </div>
    </div>
  )
}
