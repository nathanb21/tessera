import { ipcMain } from 'electron'
import {
  collectionRepo,
  coinAppraisalsRepo,
  coinImagesRepo,
  researchRepo,
  researchImagesRepo,
  markAsPurchased,
  MAX_IMAGES_PER_RESEARCH,
  type CoinAppraisalInput
} from './db'
import { detectProviders, runAi } from './ai'
import { fetchListingMeta } from './listing-meta'
import type { CollectionInput, ResearchInput } from '@shared/types'
import type { AiRunOptions } from '@shared/ai-types'

export function registerIpc(): void {
  ipcMain.handle('collection:list', () => collectionRepo.list())
  ipcMain.handle('collection:get', (_e, id: number) => collectionRepo.get(id))
  ipcMain.handle('collection:create', (_e, input: CollectionInput) => collectionRepo.create(input))
  ipcMain.handle('collection:update', (_e, id: number, input: Partial<CollectionInput>) =>
    collectionRepo.update(id, input)
  )
  ipcMain.handle('collection:remove', (_e, id: number) => collectionRepo.remove(id))

  ipcMain.handle('collection:listImages', (_e, collectionId: number) =>
    coinImagesRepo.list(collectionId).map(stripBlob)
  )
  ipcMain.handle(
    'collection:addImageData',
    (_e, collectionId: number, data: ArrayBuffer | Uint8Array, mimeType: string, caption?: string | null) => {
      const buf = data instanceof ArrayBuffer ? Buffer.from(data) : Buffer.from(data)
      return stripBlob(coinImagesRepo.addData(collectionId, buf, mimeType, caption ?? null))
    }
  )
  ipcMain.handle(
    'collection:addImageUrl',
    (_e, collectionId: number, url: string, caption?: string | null) =>
      stripBlob(coinImagesRepo.addUrl(collectionId, url, caption ?? null))
  )
  ipcMain.handle('collection:removeImage', (_e, imageId: number) => coinImagesRepo.remove(imageId))

  ipcMain.handle('collection:listAppraisals', (_e, collectionId: number) =>
    coinAppraisalsRepo.list(collectionId)
  )
  ipcMain.handle('collection:latestAppraisal', (_e, collectionId: number) =>
    coinAppraisalsRepo.latest(collectionId)
  )
  ipcMain.handle('collection:saveAppraisal', (_e, input: CoinAppraisalInput) =>
    coinAppraisalsRepo.save(input)
  )
  ipcMain.handle('collection:removeAppraisal', (_e, id: number) =>
    coinAppraisalsRepo.remove(id)
  )
  ipcMain.handle(
    'collection:reorderImages',
    (_e, collectionId: number, orderedIds: number[]) =>
      coinImagesRepo.reorder(collectionId, orderedIds)
  )

  ipcMain.handle('research:list', () => researchRepo.list())
  ipcMain.handle('research:get', (_e, id: number) => researchRepo.get(id))
  ipcMain.handle('research:create', (_e, input: ResearchInput) => researchRepo.create(input))
  ipcMain.handle('research:update', (_e, id: number, input: Partial<ResearchInput>) =>
    researchRepo.update(id, input)
  )
  ipcMain.handle('research:remove', (_e, id: number) => researchRepo.remove(id))
  ipcMain.handle(
    'research:markAsPurchased',
    (
      _e,
      id: number,
      purchase: {
        purchase_price: number | null
        purchase_date: string | null
        purchase_source: string | null
      }
    ) => markAsPurchased(id, purchase)
  )

  ipcMain.handle('research:fetchListingMeta', (_e, url: string) => fetchListingMeta(url))

  ipcMain.handle('research:listImages', (_e, researchId: number) =>
    researchImagesRepo.list(researchId).map(stripBlob)
  )
  ipcMain.handle('research:removeImage', (_e, imageId: number) =>
    researchImagesRepo.remove(imageId)
  )
  ipcMain.handle(
    'research:addImageData',
    (_e, researchId: number, data: ArrayBuffer | Uint8Array, mimeType: string, caption?: string | null) => {
      const buf = data instanceof ArrayBuffer ? Buffer.from(data) : Buffer.from(data)
      return stripBlob(
        researchImagesRepo.addData(researchId, buf, mimeType, caption ?? null)
      )
    }
  )
  ipcMain.handle(
    'research:addImageUrl',
    (_e, researchId: number, url: string, caption?: string | null) =>
      stripBlob(researchImagesRepo.addUrl(researchId, url, caption ?? null))
  )

  /** Download a list of image URLs in parallel server-side and store each as a
   *  research_images row. Falls back to inserting the URL as a 'url' kind if
   *  the byte download fails. Returns the number of images successfully
   *  attached (including those kept as URL references). */
  ipcMain.handle(
    'research:setImagesFromUrls',
    async (_e, researchId: number, urls: string[]): Promise<{ ok: number; failed: number }> => {
      const capped = urls.slice(0, MAX_IMAGES_PER_RESEARCH)
      let ok = 0
      let failed = 0
      const results = await Promise.all(
        capped.map(async (url) => {
          try {
            const res = await fetch(url, {
              redirect: 'follow',
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
                Accept: 'image/avif,image/webp,image/png,image/*;q=0.8,*/*;q=0.5',
                'Accept-Language': 'en-GB,en;q=0.9'
              },
              signal: AbortSignal.timeout(20000)
            })
            if (!res.ok) return { url, ok: false }
            const mime = res.headers.get('content-type')?.split(';')[0]?.trim() ?? 'image/jpeg'
            if (!mime.startsWith('image/')) return { url, ok: false }
            const bytes = Buffer.from(await res.arrayBuffer())
            if (bytes.byteLength > 8 * 1024 * 1024) return { url, ok: false }
            return { url, ok: true, mime, bytes }
          } catch {
            return { url, ok: false }
          }
        })
      )
      // Insert in order so position matches the URL order.
      for (const r of results) {
        try {
          if (r.ok && r.bytes && r.mime) {
            researchImagesRepo.addData(researchId, r.bytes, r.mime)
            ok += 1
          } else {
            // Download failed — keep the URL as a fallback so the renderer
            // can still try to load it through the standard <img> path.
            researchImagesRepo.addUrl(researchId, r.url)
            failed += 1
          }
        } catch {
          failed += 1
        }
      }
      return { ok, failed }
    }
  )

  ipcMain.handle('research:setImageFromUrl', async (_e, id: number, url: string) => {
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        headers: {
          // Browser-like headers: many image CDNs (eg Vinted) reject empty / generic UAs.
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/png,image/*;q=0.8,*/*;q=0.5',
          'Accept-Language': 'en-GB,en;q=0.9'
        }
      })
      if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` }
      const mime = res.headers.get('content-type')?.split(';')[0]?.trim() ?? 'image/jpeg'
      if (!mime.startsWith('image/')) {
        return { ok: false, reason: `Unexpected content-type: ${mime}` }
      }
      const bytes = Buffer.from(await res.arrayBuffer())
      // Soft cap on size so we don't gulp 50MB hero images into SQLite.
      if (bytes.byteLength > 8 * 1024 * 1024) {
        return { ok: false, reason: 'Image larger than 8 MB; skipped.' }
      }
      researchRepo.setImageData(id, bytes, mime)
      return { ok: true }
    } catch (e) {
      return { ok: false, reason: (e as Error).message }
    }
  })

  ipcMain.handle('ai:detect', () => detectProviders())
  ipcMain.handle('ai:run', (_e, opts: AiRunOptions) => runAi(opts))
}

/**
 * Drop the BLOB from rows sent over IPC — image bytes go through the
 * tessera-image:// protocol, not through ipcRenderer.invoke.
 */
function stripBlob<T extends { id: number }>(row: T): T {
  const copy = { ...(row as Record<string, unknown>) }
  delete copy.data
  return copy as T
}
