import { useEffect, useRef, useState } from 'react'
import { Button } from '../components/Button'
import { MAX_IMAGES_PER_COIN, type CoinImage } from '@shared/types'

/** Listen for clipboard paste events containing images. While this component
 *  is mounted, any system-wide paste with image data is intercepted and
 *  handed to `onFiles`. Text-only pastes (eg into form fields) pass through
 *  untouched. */
function useImagePaste(onFiles: (files: File[]) => void | Promise<void>): void {
  const cbRef = useRef(onFiles)
  useEffect(() => {
    cbRef.current = onFiles
  })
  useEffect(() => {
    function onPaste(e: ClipboardEvent): void {
      const items = e.clipboardData?.items
      if (!items || items.length === 0) return
      const files: File[] = []
      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile()
          if (f) files.push(f)
        }
      }
      if (files.length === 0) return
      e.preventDefault()
      void cbRef.current(files)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [])
}

export type PendingImage =
  | { kind: 'data'; mime: string; data: ArrayBuffer; previewUrl: string; caption?: string | null }
  | { kind: 'url'; url: string; caption?: string | null }

interface CommonProps {
  /** Optional title above the grid. */
  hint?: string
}

interface BoundProps extends CommonProps {
  mode: 'bound'
  collectionId: number
}

interface BufferedProps extends CommonProps {
  mode: 'buffered'
  pending: PendingImage[]
  onPendingChange: (next: PendingImage[]) => void
}

type Props = BoundProps | BufferedProps

const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif'

export function CoinImageManager(props: Props): JSX.Element {
  if (props.mode === 'bound') return <BoundManager {...props} />
  return <BufferedManager {...props} />
}

function BoundManager({ collectionId, hint }: BoundProps): JSX.Element {
  const [images, setImages] = useState<CoinImage[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function refresh(): Promise<void> {
    const list = await window.tessera.collection.listImages(collectionId)
    setImages(list)
  }

  useEffect(() => {
    void refresh()
  }, [collectionId])

  async function handleFiles(files: ArrayLike<File>): Promise<void> {
    setError(null)
    setBusy(true)
    try {
      const remaining = MAX_IMAGES_PER_COIN - images.length
      if (remaining <= 0) {
        setError(`A coin can have at most ${MAX_IMAGES_PER_COIN} images.`)
        return
      }
      const accepted = Array.from(files).slice(0, remaining)
      for (const file of accepted) {
        const buf = await file.arrayBuffer()
        await window.tessera.collection.addImageData(collectionId, buf, file.type || 'image/png')
      }
      await refresh()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  useImagePaste(handleFiles)

  async function addUrl(url: string): Promise<void> {
    setError(null)
    setBusy(true)
    try {
      await window.tessera.collection.addImageUrl(collectionId, url)
      await refresh()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number): Promise<void> {
    await window.tessera.collection.removeImage(id)
    await refresh()
  }

  const slots: ImageSlot[] = images.map((img) => ({
    key: `db-${img.id}`,
    src: img.kind === 'data' ? `tessera-image://${img.id}` : (img.url ?? ''),
    label: img.kind === 'data' ? 'File' : 'URL',
    onRemove: () => remove(img.id)
  }))

  return (
    <Shell
      hint={hint}
      slots={slots}
      busy={busy}
      error={error}
      onFiles={handleFiles}
      onAddUrl={addUrl}
    />
  )
}

function BufferedManager({ pending, onPendingChange, hint }: BufferedProps): JSX.Element {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleFiles(files: ArrayLike<File>): Promise<void> {
    setError(null)
    setBusy(true)
    try {
      const remaining = MAX_IMAGES_PER_COIN - pending.length
      if (remaining <= 0) {
        setError(`A coin can have at most ${MAX_IMAGES_PER_COIN} images.`)
        return
      }
      const accepted = Array.from(files).slice(0, remaining)
      const next: PendingImage[] = [...pending]
      for (const file of accepted) {
        const data = await file.arrayBuffer()
        const blobUrl = URL.createObjectURL(file)
        next.push({ kind: 'data', mime: file.type || 'image/png', data, previewUrl: blobUrl })
      }
      onPendingChange(next)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  useImagePaste(handleFiles)

  function addUrl(url: string): void {
    if (pending.length >= MAX_IMAGES_PER_COIN) {
      setError(`A coin can have at most ${MAX_IMAGES_PER_COIN} images.`)
      return
    }
    setError(null)
    onPendingChange([...pending, { kind: 'url', url }])
  }

  function remove(idx: number): void {
    const item = pending[idx]
    if (item.kind === 'data') URL.revokeObjectURL(item.previewUrl)
    onPendingChange(pending.filter((_, i) => i !== idx))
  }

  const slots: ImageSlot[] = pending.map((p, idx) => ({
    key: `pending-${idx}`,
    src: p.kind === 'data' ? p.previewUrl : p.url,
    label: p.kind === 'data' ? 'File' : 'URL',
    onRemove: () => remove(idx)
  }))

  return (
    <Shell
      hint={hint}
      slots={slots}
      busy={busy}
      error={error}
      onFiles={handleFiles}
      onAddUrl={addUrl}
    />
  )
}

interface ImageSlot {
  key: string
  src: string
  label: string
  onRemove: () => void
}

function Shell({
  hint,
  slots,
  busy,
  error,
  onFiles,
  onAddUrl
}: {
  hint?: string
  slots: ImageSlot[]
  busy: boolean
  error: string | null
  onFiles: (files: ArrayLike<File>) => void
  onAddUrl: (url: string) => void
}): JSX.Element {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [urlOpen, setUrlOpen] = useState(false)
  const [urlValue, setUrlValue] = useState('')

  const remaining = MAX_IMAGES_PER_COIN - slots.length
  const full = remaining <= 0

  function commitUrl(): void {
    const trimmed = urlValue.trim()
    if (!trimmed) return
    onAddUrl(trimmed)
    setUrlValue('')
    setUrlOpen(false)
  }

  return (
    <div className="col-span-2 mt-2 rounded-sm border border-hairline bg-paper-deep p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="label">
          Images <span className="ml-1 text-muted">{slots.length} / {MAX_IMAGES_PER_COIN}</span>
        </span>
        <span className="text-xs text-muted">
          {hint ?? (full ? '' : 'or paste an image (Ctrl+V)')}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {slots.map((slot) => (
          <Thumb key={slot.key} slot={slot} />
        ))}

        {!full && (
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="flex aspect-square items-center justify-center rounded-sm border border-dashed border-navy/30 bg-paper text-xs text-navy/70 hover:bg-paper-deep hover:text-navy disabled:opacity-50"
          >
            {busy ? 'Loading…' : '+ Add file'}
          </button>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onFiles(e.target.files)
            e.target.value = ''
          }
        }}
      />

      <div className="mt-3 flex items-center gap-2">
        {!urlOpen ? (
          <Button
            size="sm"
            variant="ghost"
            type="button"
            disabled={full}
            onClick={() => setUrlOpen(true)}
          >
            + Add URL
          </Button>
        ) : (
          <>
            <input
              autoFocus
              value={urlValue}
              onChange={(e) => setUrlValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  commitUrl()
                } else if (e.key === 'Escape') {
                  setUrlValue('')
                  setUrlOpen(false)
                }
              }}
              placeholder="https://..."
              className="h-8 flex-1 rounded-sm border border-hairline bg-paper px-2 text-xs text-navy placeholder-muted/70 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
            />
            <Button size="sm" variant="primary" type="button" onClick={commitUrl}>
              Add
            </Button>
            <Button
              size="sm"
              variant="ghost"
              type="button"
              onClick={() => {
                setUrlValue('')
                setUrlOpen(false)
              }}
            >
              Cancel
            </Button>
          </>
        )}
      </div>

      {error && <div className="mt-2 text-xs text-red-800">{error}</div>}
    </div>
  )
}

function Thumb({ slot }: { slot: ImageSlot }): JSX.Element {
  const [failed, setFailed] = useState(false)
  return (
    <div className="group relative aspect-square overflow-hidden rounded-sm border border-hairline bg-paper">
      {!failed ? (
        <img
          src={slot.src}
          alt=""
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
          draggable={false}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center px-2 text-center font-mono text-[10px] text-muted">
          Image failed to load
        </div>
      )}
      <span className="absolute left-1 top-1 rounded-sm bg-navy/70 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-cream">
        {slot.label}
      </span>
      <button
        type="button"
        onClick={slot.onRemove}
        className="absolute right-1 top-1 hidden h-6 w-6 items-center justify-center rounded-sm bg-navy/85 text-cream hover:bg-navy group-hover:flex"
        aria-label="Remove image"
      >
        ×
      </button>
    </div>
  )
}
