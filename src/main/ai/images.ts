import { app } from 'electron'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { coinImagesRepo } from '../db'

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif'
}

export interface PreparedImages {
  dir: string
  files: Array<{ path: string; source: 'db' | 'url' | 'inline'; originalUrl?: string }>
  cleanup: () => Promise<void>
}

type ImageInput =
  | { kind: 'data'; data: Buffer | ArrayBuffer | Uint8Array; mime: string; source: 'db' | 'inline' }
  | { kind: 'url'; url: string }

async function materialise(inputs: ImageInput[]): Promise<PreparedImages | null> {
  if (inputs.length === 0) return null

  const dir = join(app.getPath('userData'), 'ai-temp', randomUUID())
  await mkdir(dir, { recursive: true })

  // Fan out image writes / URL fetches in parallel so a slow CDN image
  // doesn't serialise the whole batch.
  const settled = await Promise.all(
    inputs.map(async (input, i): Promise<PreparedImages['files'][number] | null> => {
      const idx = String(i + 1).padStart(2, '0')
      try {
        if (input.kind === 'data') {
          const ext = MIME_TO_EXT[input.mime] ?? 'bin'
          const tag = input.source === 'db' ? 'stored' : 'inline'
          const path = join(dir, `coin-${idx}-${tag}.${ext}`)
          await writeFile(path, toBuffer(input.data))
          return { path, source: input.source }
        }

        const res = await fetch(input.url, {
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
            Accept: 'image/avif,image/webp,image/png,image/*;q=0.8,*/*;q=0.5',
            'Accept-Language': 'en-GB,en;q=0.9'
          },
          signal: AbortSignal.timeout(20000)
        })
        if (!res.ok) return null
        const mime = res.headers.get('content-type')?.split(';')[0]?.trim() ?? 'image/jpeg'
        if (!mime.startsWith('image/')) return null
        const buf = Buffer.from(await res.arrayBuffer())
        const ext = MIME_TO_EXT[mime] ?? 'jpg'
        const path = join(dir, `coin-${idx}-url.${ext}`)
        await writeFile(path, buf)
        return { path, source: 'url', originalUrl: input.url }
      } catch {
        return null
      }
    })
  )

  const files = settled.filter((f): f is PreparedImages['files'][number] => f != null)

  if (files.length === 0) {
    await rm(dir, { recursive: true, force: true })
    return null
  }

  return {
    dir,
    files,
    cleanup: async () => {
      await rm(dir, { recursive: true, force: true }).catch(() => {})
    }
  }
}

function toBuffer(data: Buffer | ArrayBuffer | Uint8Array): Buffer {
  if (Buffer.isBuffer(data)) return data
  if (data instanceof ArrayBuffer) return Buffer.from(data)
  return Buffer.from(data)
}

/**
 * Materialise a coin's images (DB blobs + remote URLs) into a fresh temp
 * directory so an AI call with scoped Read access can load them as image
 * content. Returns paths + a cleanup callback to call after the run.
 */
export async function prepareCoinImages(collectionId: number): Promise<PreparedImages | null> {
  const rows = coinImagesRepo.list(collectionId)
  if (rows.length === 0) return null

  const inputs: ImageInput[] = []
  for (const r of rows) {
    if (r.kind === 'data') {
      const blob = coinImagesRepo.getData(r.id)
      if (!blob) continue
      inputs.push({ kind: 'data', data: blob.data, mime: blob.mime_type, source: 'db' })
    } else if (r.kind === 'url' && r.url) {
      inputs.push({ kind: 'url', url: r.url })
    }
  }
  return materialise(inputs)
}

/**
 * Materialise a renderer-supplied list of images (raw bytes + URLs) into
 * a temp dir, for AI calls where the coin doesn't exist in the DB yet.
 */
export async function prepareInlineImages(
  images: Array<
    | { kind: 'data'; data: Buffer | ArrayBuffer | Uint8Array; mime: string }
    | { kind: 'url'; url: string }
  >
): Promise<PreparedImages | null> {
  const inputs: ImageInput[] = images.map((i) =>
    i.kind === 'data'
      ? { kind: 'data', data: i.data, mime: i.mime, source: 'inline' }
      : { kind: 'url', url: i.url }
  )
  return materialise(inputs)
}

export function imagesPromptBlock(prep: PreparedImages): string {
  const lines = ['', '--- ATTACHED COIN IMAGES ---']
  lines.push(
    `${prep.files.length} image${prep.files.length === 1 ? '' : 's'} are attached for this coin. Please load each one with the Read tool to inspect them visually before answering.`
  )
  for (const f of prep.files) {
    lines.push(`- ${f.path}${f.source === 'url' && f.originalUrl ? `  (originally ${f.originalUrl})` : ''}`)
  }
  return lines.join('\n')
}
