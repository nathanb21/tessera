import { useEffect, useMemo, useState } from 'react'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { Modal } from '../components/Modal'
import { Thumbnail } from '../components/Thumbnail'
import { CoinForm, CoinFormState, blankCoinForm } from '../forms/CoinForm'
import { formatDate, formatMoney, formatRange, todayIsoDate } from '../lib/format'
import { collectionImageSrc } from '../lib/images'
import { AppraiseModal } from './AppraiseModal'
import { CoinImageManager, type PendingImage } from './CoinImageManager'
import { PhotoImportModal } from './PhotoImportModal'
import { ViewCollectionModal } from './ViewCollectionModal'
import { useAvailability } from '../ai/useAi'
import { useTasks } from '../tasks/TaskProvider'
import type { CollectionInput, CollectionItem } from '@shared/types'

export function CollectionView(): JSX.Element {
  const [items, setItems] = useState<CollectionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<CollectionItem | null>(null)
  const [creating, setCreating] = useState(false)
  const [appraising, setAppraising] = useState<CollectionItem | null>(null)
  const [viewing, setViewing] = useState<CollectionItem | null>(null)
  const [importingPhoto, setImportingPhoto] = useState(false)
  const [query, setQuery] = useState('')
  const { tasks, dataVersion } = useTasks()
  const { availability } = useAvailability()

  const appraisingIds = useMemo(
    () =>
      new Set(
        tasks
          .filter((t) => t.kind === 'appraisal' && t.status === 'running')
          .map((t) => Number(t.meta?.coinId))
          .filter((n) => Number.isFinite(n))
      ),
    [tasks]
  )

  const enrichingCoinIds = useMemo(
    () =>
      new Set(
        tasks
          .filter((t) => t.kind === 'photo-enrich' && t.status === 'running')
          .map((t) => Number(t.meta?.coinId))
          .filter((n) => Number.isFinite(n))
      ),
    [tasks]
  )

  async function refresh(): Promise<void> {
    setLoading(true)
    const list = await window.tessera.collection.list()
    setItems(list)
    setLoading(false)
  }

  useEffect(() => {
    refresh()
  }, [dataVersion])

  const filtered = items.filter((c) => {
    if (!query.trim()) return true
    const q = query.toLowerCase()
    return (
      c.title.toLowerCase().includes(q) ||
      (c.country ?? '').toLowerCase().includes(q) ||
      (c.denomination ?? '').toLowerCase().includes(q) ||
      String(c.year ?? '').includes(q)
    )
  })

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h1 className="display text-2xl text-navy">Collection</h1>
          <p className="text-sm text-muted">
            <span className="nums">{items.length}</span> {items.length === 1 ? 'coin' : 'coins'}
            {items.length > 0 && (
              <>
                {' '}· total{' '}
                <span className="nums">
                  {formatMoney(items.reduce((sum, c) => sum + (c.purchase_price ?? 0), 0))}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => setCreating(true)}>
            Add manually
          </Button>
          {availability?.any && (
            <Button variant="primary" onClick={() => setImportingPhoto(true)}>
              Add from photo
            </Button>
          )}
        </div>
      </div>

      <div className="mb-4">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search…"
          className="h-9 w-72 rounded-sm border border-hairline bg-paper px-3 text-sm text-navy placeholder-muted/70 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
        />
      </div>

      {loading ? (
        <div className="text-sm text-muted">Loading…</div>
      ) : filtered.length === 0 ? (
        items.length === 0 ? (
          <EmptyState
            title="Add your first coin."
            description={
              availability?.any
                ? 'Catalogue manually, snap photos and let AI identify it, or mark a researched listing as purchased.'
                : 'Catalogue something you own, or mark a researched listing as purchased.'
            }
            action={
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setCreating(true)}>
                  Add manually
                </Button>
                {availability?.any && (
                  <Button variant="primary" onClick={() => setImportingPhoto(true)}>
                    Add from photo
                  </Button>
                )}
              </div>
            }
          />
        ) : (
          <EmptyState title="No matches." description="Try a different search term." />
        )
      ) : (
        <div className="overflow-hidden rounded-md border border-hairline bg-paper">
          <table className="w-full text-sm">
            <thead className="border-b border-hairline bg-paper-deep font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
              <tr>
                <th className="w-14 px-4 py-2.5"></th>
                <th className="px-4 py-2.5 text-left font-medium">Coin</th>
                <th className="px-4 py-2.5 text-left font-medium">Year</th>
                <th className="px-4 py-2.5 text-left font-medium">Country</th>
                <th className="px-4 py-2.5 text-left font-medium">Grade</th>
                <th className="px-4 py-2.5 text-right font-medium">Paid</th>
                <th className="px-4 py-2.5 text-right font-medium">Est. value</th>
                <th className="px-4 py-2.5 text-left font-medium">Acquired</th>
                <th className="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {filtered.map((c) => {
                const thumbSrc = collectionImageSrc(c)
                const hasValuation =
                  c.estimated_value_low != null || c.estimated_value_high != null
                return (
                  <tr
                    key={c.id}
                    onClick={() => setViewing(c)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setViewing(c)
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    className="cursor-pointer hover:bg-paper-deep/50"
                  >
                    <td className="px-4 py-2">
                      {thumbSrc ? (
                        <Thumbnail src={thumbSrc} className="h-10 w-10" />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-sm border border-dashed border-hairline bg-paper font-mono text-[8px] uppercase tracking-[0.12em] text-muted">
                          —
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="font-medium text-navy">{c.title}</div>
                        {enrichingCoinIds.has(c.id) && (
                          <span className="inline-flex items-center gap-1.5 rounded-sm border border-hairline bg-paper-deep px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-navy">
                            <span
                              className="inline-block h-1 w-1 animate-pulse rounded-full bg-navy"
                              aria-hidden
                            />
                            Enriching
                          </span>
                        )}
                      </div>
                      {c.denomination && (
                        <div className="text-xs text-muted">{c.denomination}</div>
                      )}
                    </td>
                    <td className="nums px-4 py-3 text-navy/85">{c.year ?? '—'}</td>
                    <td className="px-4 py-3 text-navy/85">{c.country ?? '—'}</td>
                    <td className="px-4 py-3 text-navy/85">{c.grade ?? '—'}</td>
                    <td className="nums px-4 py-3 text-right text-navy/85">
                      {formatMoney(c.purchase_price)}
                    </td>
                    <td className="nums px-4 py-3 text-right text-navy/85">
                      {hasValuation ? (
                        formatRange(
                          c.estimated_value_low,
                          c.estimated_value_high,
                          c.estimated_value_currency || 'GBP'
                        )
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="nums px-4 py-3 text-navy/85">{formatDate(c.purchase_date)}</td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={(e) => {
                          e.stopPropagation()
                          setAppraising(c)
                        }}
                      >
                        {appraisingIds.has(c.id) ? 'Appraising…' : 'Appraise'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={(e) => {
                          e.stopPropagation()
                          setEditing(c)
                        }}
                      >
                        Edit
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <CreateCollectionModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={async () => {
          setCreating(false)
          await refresh()
        }}
      />

      {editing && (
        <EditCollectionModal
          item={editing}
          onClose={() => setEditing(null)}
          onChanged={async () => {
            setEditing(null)
            await refresh()
          }}
        />
      )}

      {appraising && <AppraiseModal item={appraising} onClose={() => setAppraising(null)} />}

      {viewing && (
        <ViewCollectionModal
          item={viewing}
          onClose={() => setViewing(null)}
          onEdit={() => {
            setEditing(viewing)
            setViewing(null)
          }}
          onAppraise={() => {
            setAppraising(viewing)
            setViewing(null)
          }}
        />
      )}

      <PhotoImportModal open={importingPhoto} onClose={() => setImportingPhoto(false)} />
    </div>
  )
}

function CreateCollectionModal({
  open,
  onClose,
  onCreated
}: {
  open: boolean
  onClose: () => void
  onCreated: () => void
}): JSX.Element {
  const [form, setForm] = useState<CoinFormState>(blankCoinForm())
  const [price, setPrice] = useState<string>('')
  const [date, setDate] = useState<string>(todayIsoDate())
  const [source, setSource] = useState('')
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setForm(blankCoinForm())
      setPrice('')
      setDate(todayIsoDate())
      setSource('')
      setPendingImages((prev) => {
        prev.forEach((p) => p.kind === 'data' && URL.revokeObjectURL(p.previewUrl))
        return []
      })
    }
  }, [open])

  async function save(): Promise<void> {
    if (!form.title.trim()) return
    setSaving(true)
    try {
      const input: CollectionInput = {
        title: form.title.trim(),
        country: form.country || null,
        year: form.year ? Number(form.year) : null,
        denomination: form.denomination || null,
        mint_mark: form.mint_mark || null,
        composition: form.composition || null,
        grade: form.grade || null,
        notes: form.notes || null,
        image_path: form.image_path || null,
        purchase_price: price ? Number(price) : null,
        purchase_date: date || null,
        purchase_source: source || null,
        research_id: null
      }
      const created = await window.tessera.collection.create(input)
      for (const img of pendingImages) {
        if (img.kind === 'data') {
          await window.tessera.collection.addImageData(created.id, img.data, img.mime)
        } else {
          await window.tessera.collection.addImageUrl(created.id, img.url)
        }
      }
      pendingImages.forEach((p) => p.kind === 'data' && URL.revokeObjectURL(p.previewUrl))
    } finally {
      setSaving(false)
    }
    onCreated()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add coin to collection"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={saving || !form.title.trim()}>
            {saving ? 'Saving…' : 'Save coin'}
          </Button>
        </>
      }
    >
      <CoinForm value={form} onChange={setForm}>
        <PurchaseFields
          price={price}
          onPrice={setPrice}
          date={date}
          onDate={setDate}
          source={source}
          onSource={setSource}
        />
        <CoinImageManager
          mode="buffered"
          pending={pendingImages}
          onPendingChange={setPendingImages}
        />
      </CoinForm>
    </Modal>
  )
}

function EditCollectionModal({
  item,
  onClose,
  onChanged
}: {
  item: CollectionItem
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
  const [price, setPrice] = useState(item.purchase_price != null ? String(item.purchase_price) : '')
  const [date, setDate] = useState(item.purchase_date ?? '')
  const [source, setSource] = useState(item.purchase_source ?? '')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const { bumpDataVersion } = useTasks()

  async function save(): Promise<void> {
    setSaving(true)
    await window.tessera.collection.update(item.id, {
      title: form.title.trim(),
      country: form.country || null,
      year: form.year ? Number(form.year) : null,
      denomination: form.denomination || null,
      mint_mark: form.mint_mark || null,
      composition: form.composition || null,
      grade: form.grade || null,
      notes: form.notes || null,
      image_path: form.image_path || null,
      purchase_price: price ? Number(price) : null,
      purchase_date: date || null,
      purchase_source: source || null
    })
    setSaving(false)
    bumpDataVersion()
    onChanged()
  }

  async function remove(): Promise<void> {
    await window.tessera.collection.remove(item.id)
    bumpDataVersion()
    onChanged()
  }

  return (
    <Modal
      open={true}
      onClose={onClose}
      title="Edit coin"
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
        <PurchaseFields
          price={price}
          onPrice={setPrice}
          date={date}
          onDate={setDate}
          source={source}
          onSource={setSource}
        />
        <CoinImageManager mode="bound" collectionId={item.id} />
        {item.research_id && (
          <p className="col-span-2 text-xs text-muted">
            Linked to research item #{item.research_id}
          </p>
        )}
      </CoinForm>
    </Modal>
  )
}

function PurchaseFields(props: {
  price: string
  onPrice: (v: string) => void
  date: string
  onDate: (v: string) => void
  source: string
  onSource: (v: string) => void
}): JSX.Element {
  return (
    <div className="col-span-2 mt-2 grid grid-cols-3 gap-3 rounded-sm border border-hairline bg-paper-deep p-3">
      <label className="flex flex-col gap-1">
        <span className="label">
          Purchase price
        </span>
        <input
          type="number"
          step="0.01"
          value={props.price}
          onChange={(e) => props.onPrice(e.target.value)}
          className="h-9 rounded-sm border border-hairline bg-paper px-3 text-sm font-mono text-navy focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="label">
          Purchase date
        </span>
        <input
          type="date"
          value={props.date}
          onChange={(e) => props.onDate(e.target.value)}
          className="h-9 rounded-sm border border-hairline bg-paper px-3 text-sm text-navy focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="label">Source</span>
        <input
          value={props.source}
          onChange={(e) => props.onSource(e.target.value)}
          placeholder="eBay, dealer…"
          className="h-9 rounded-sm border border-hairline bg-paper px-3 text-sm text-navy placeholder-muted/70 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
        />
      </label>
    </div>
  )
}
