/**
 * Server-side listing-page scraper. Pulls image URLs and a fallback title
 * out of <meta>, <link>, and JSON-LD blocks so the renderer doesn't have
 * to ask the model to guess them — important for SPA-heavy sites like
 * Vinted whose static HTML is otherwise sparse.
 *
 * Uses Electron's `net.fetch` rather than the global `fetch` so requests
 * go through Chromium's network stack: same TLS fingerprint, HTTP/2/3
 * negotiation, and ALPN as a real Chrome browser. This is what gets us
 * past eBay's TLS-fingerprint-based bot detection (which 403s plain Node
 * undici fetches regardless of UA).
 */
import { net } from 'electron'
import type { BrowserWindow as ElectronBrowserWindow } from 'electron'

// User-Agent strings tried in order. eBay specifically 403s desktop Chrome but
// happily serves the full HTML to mobile Safari, so we keep mobile as a fallback
// rather than a primary (Vinted etc are happy with the desktop UA).
const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
]

const ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  '#x27': "'",
  nbsp: ' '
}

function decodeHtml(s: string): string {
  return s
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code: string) => {
      if (code in ENTITY_MAP) return ENTITY_MAP[code]
      if (code.startsWith('#x')) {
        const n = parseInt(code.slice(2), 16)
        return Number.isFinite(n) ? String.fromCodePoint(n) : m
      }
      if (code.startsWith('#')) {
        const n = parseInt(code.slice(1), 10)
        return Number.isFinite(n) ? String.fromCodePoint(n) : m
      }
      return m
    })
}

function resolveUrl(base: string, ref: string): string | null {
  try {
    return new URL(decodeHtml(ref), base).toString()
  } catch {
    return null
  }
}

function pushImage(images: string[], base: string, raw: string | null | undefined): void {
  if (!raw || typeof raw !== 'string') return
  const trimmed = raw.trim()
  if (!trimmed) return
  if (trimmed.startsWith('data:')) return
  const resolved = resolveUrl(base, trimmed)
  if (!resolved) return
  if (!/^https?:\/\//i.test(resolved)) return
  if (!images.includes(resolved)) images.push(resolved)
}

function collectJsonLdImages(node: unknown, base: string, images: string[]): void {
  if (Array.isArray(node)) {
    node.forEach((child) => collectJsonLdImages(child, base, images))
    return
  }
  if (!node || typeof node !== 'object') return
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    const k = key.toLowerCase()
    if ((k === 'image' || k === 'thumbnailurl' || k === 'thumbnail' || k === 'contenturl') && value) {
      if (typeof value === 'string') {
        pushImage(images, base, value)
      } else if (Array.isArray(value)) {
        for (const item of value) {
          if (typeof item === 'string') pushImage(images, base, item)
          else if (item && typeof item === 'object') {
            const url = (item as Record<string, unknown>).url ?? (item as Record<string, unknown>).contentUrl
            if (typeof url === 'string') pushImage(images, base, url)
          }
        }
      } else if (typeof value === 'object') {
        const url = (value as Record<string, unknown>).url ?? (value as Record<string, unknown>).contentUrl
        if (typeof url === 'string') pushImage(images, base, url)
      }
    } else if (typeof value === 'object' && value !== null) {
      collectJsonLdImages(value, base, images)
    }
  }
}

export interface ListingMeta {
  ok: boolean
  reason?: string
  url: string
  finalUrl?: string
  title?: string | null
  images: string[]
}

async function fetchHtml(
  url: string
): Promise<{
  ok: boolean
  status?: number
  html?: string
  finalUrl?: string
  reason?: string
  /** Image URLs scraped directly from the rendered DOM when the BrowserWindow path is used. */
  renderedImages?: string[]
}> {
  let lastReason = 'no attempts'
  let lastStatus: number | undefined
  console.log('[listing-meta] fetchHtml ←', url)

  // Pass 1 — Electron's Chromium-stack net.fetch with each candidate UA.
  for (let i = 0; i < USER_AGENTS.length; i++) {
    const ua = USER_AGENTS[i]
    const tag = i === 0 ? 'net.fetch desktop-chrome' : 'net.fetch mobile-safari'
    try {
      const res = await net.fetch(url, {
        redirect: 'follow',
        headers: {
          'User-Agent': ua,
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
          'Accept-Language': 'en-GB,en;q=0.9',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'none',
          'Sec-Fetch-User': '?1',
          'Upgrade-Insecure-Requests': '1'
        }
      })
      lastStatus = res.status
      console.log(`[listing-meta]   try ${tag}: status=${res.status}`)
      if (!res.ok) {
        lastReason = `HTTP ${res.status}`
        continue
      }
      const ct = res.headers.get('content-type') ?? ''
      if (!ct.includes('html')) {
        lastReason = `Unexpected content-type: ${ct}`
        console.log(`[listing-meta]   try ${tag}: bad content-type ${ct}`)
        continue
      }
      const html = await res.text()
      console.log(`[listing-meta]   try ${tag}: html length=${html.length}`)
      if (html.length < 2000) {
        lastReason = `Suspiciously short HTML (${html.length} bytes), likely a bot block`
        continue
      }
      return { ok: true, status: res.status, html, finalUrl: res.url }
    } catch (e) {
      lastReason = `Network error: ${(e as Error).message}`
      console.log(`[listing-meta]   try ${tag}: error ${lastReason}`)
    }
  }

  // Pass 2 — heavy fallback: actually navigate a hidden BrowserWindow.
  // Slower and uses more resources but is indistinguishable from a real
  // browser visit, which is what we need for IP-flagged sites. Also lets
  // us scrape the rendered DOM, which catches gallery photos that SPAs
  // inject after page load.
  console.log('[listing-meta]   net.fetch failed; falling back to hidden BrowserWindow')
  try {
    const browserResult = await fetchViaHiddenWindow(url)
    if (browserResult && browserResult.html.length >= 2000) {
      console.log(
        `[listing-meta]   try BrowserWindow: html length=${browserResult.html.length}, rendered img tags=${browserResult.images.length}`
      )
      return {
        ok: true,
        status: 200,
        html: browserResult.html,
        finalUrl: url,
        renderedImages: browserResult.images
      }
    }
    lastReason = `BrowserWindow returned only ${browserResult?.html.length ?? 0} bytes`
  } catch (e) {
    lastReason = `BrowserWindow error: ${(e as Error).message}`
  }

  console.log('[listing-meta] fetchHtml FAILED:', lastReason)
  return { ok: false, status: lastStatus, reason: lastReason }
}

async function fetchViaHiddenWindow(
  url: string
): Promise<{ html: string; images: string[] } | null> {
  // Lazy require so we don't pay the cost on the happy path.
  const { BrowserWindow } = await import('electron')
  const win: ElectronBrowserWindow = new BrowserWindow({
    show: false,
    width: 1280,
    height: 900,
    webPreferences: {
      offscreen: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: true,
      // Keep image loading on so SPA galleries hydrate properly. Marginal
      // extra bandwidth, but means the rendered DOM has all gallery img tags.
      images: true
    }
  })
  try {
    win.webContents.setUserAgent(USER_AGENTS[0])
    await win.loadURL(url, { userAgent: USER_AGENTS[0] })
    // Settle delay so SPA renders inject the gallery into the DOM.
    await new Promise((r) => setTimeout(r, 1800))
    const result = await win.webContents.executeJavaScript(`
      JSON.stringify({
        html: document.documentElement.outerHTML,
        images: Array.from(document.querySelectorAll('img'))
          .map(function (img) {
            return img.currentSrc || img.src || (img.dataset && (img.dataset.src || img.dataset.zoomSrc)) || ''
          })
          .filter(function (s) { return typeof s === 'string' && /^https?:\\/\\//.test(s) })
      })
    `)
    if (typeof result !== 'string') return null
    const parsed = JSON.parse(result) as { html: string; images: string[] }
    return parsed
  } finally {
    try {
      win.destroy()
    } catch {
      /* ignore */
    }
  }
}

/** Hosts whose img-tag URLs we trust as "this listing's photos". */
function isProductCdn(url: string): boolean {
  try {
    const u = new URL(url)
    if (u.hostname === 'i.ebayimg.com' && u.pathname.includes('/images/g/')) return true
    if (/(^|\.)vinted\.net$/i.test(u.hostname)) return true
    if (/(^|\.)vinted\.com$/i.test(u.hostname)) return true
    return false
  } catch {
    return false
  }
}

/** Extract eBay gallery image IDs from any HTML.
 *
 * Real gallery photos are served at both a navigation-thumbnail size (≤140,
 * typically s-l64) AND a main-display size (≥400, typically s-l400/s-l500/
 * s-l1200). Related-listing recommendation thumbnails are served at one
 * fixed size only — usually s-l140 (thumb-only) or s-l500 (display-only)
 * — so the (has-small ∧ has-large) test discriminates them out, even when
 * eBay's rendered DOM uses `srcset` with multiple density variants.
 *
 * Sort by variant count so the most-detailed (= primary) gallery photo
 * lands first.
 */
function collectEbayGalleryIds(html: string): string[] {
  const variants = new Map<string, Set<number>>()
  for (const m of html.matchAll(
    /i\.ebayimg\.com\/images\/g\/([A-Za-z0-9~%_-]+)\/s-l(\d+)\.[a-z]+/gi
  )) {
    const id = m[1]
    const size = Number(m[2])
    if (!variants.has(id)) variants.set(id, new Set())
    variants.get(id)!.add(size)
  }
  return Array.from(variants.entries())
    .filter(([, sizes]) => {
      const arr = Array.from(sizes)
      const hasThumb = arr.some((s) => s <= 140)
      const hasMain = arr.some((s) => s >= 400)
      return hasThumb && hasMain
    })
    .sort((a, b) => b[1].size - a[1].size)
    .map(([id]) => id)
}

/** Pluck the gallery ID from an eBay image URL, or null if it isn't one. */
function getEbayGalleryId(url: string): string | null {
  const m = /i\.ebayimg\.com\/images\/g\/([A-Za-z0-9~%_-]+)\//.exec(url)
  return m ? m[1] : null
}

export async function fetchListingMeta(url: string): Promise<ListingMeta> {
  const fetched = await fetchHtml(url)
  if (!fetched.ok || !fetched.html) {
    return { ok: false, reason: fetched.reason, url, finalUrl: fetched.finalUrl, images: [] }
  }
  const html = fetched.html
  const base = fetched.finalUrl || url
  const images: string[] = []

  // OpenGraph image variants (og:image, og:image:secure_url, og:image:url).
  for (const m of html.matchAll(
    /<meta[^>]+property=["']og:image(?::secure_url|:url)?["'][^>]+content=["']([^"']+)["'][^>]*>/gi
  )) {
    pushImage(images, base, m[1])
  }
  for (const m of html.matchAll(
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url|:url)?["'][^>]*>/gi
  )) {
    pushImage(images, base, m[1])
  }

  // Twitter card images.
  for (const m of html.matchAll(
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["'][^>]*>/gi
  )) {
    pushImage(images, base, m[1])
  }

  // <link rel="image_src">.
  for (const m of html.matchAll(
    /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["'][^>]*>/gi
  )) {
    pushImage(images, base, m[1])
  }

  // JSON-LD blocks.
  for (const m of html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  )) {
    const raw = m[1].trim()
    if (!raw) continue
    try {
      const data = JSON.parse(raw)
      collectJsonLdImages(data, base, images)
    } catch {
      // Some sites embed multiple JSON objects in one block separated by newlines.
      // Try line-by-line as a last-ditch effort.
      for (const line of raw.split('\n')) {
        try {
          const data = JSON.parse(line.trim())
          collectJsonLdImages(data, base, images)
        } catch {
          /* skip */
        }
      }
    }
  }

  // Title fallback — og:title, then <title>.
  let title: string | null = null
  const og = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["'][^>]*>/i.exec(html)
  if (og) title = decodeHtml(og[1]).trim()
  if (!title) {
    const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)
    if (t) title = decodeHtml(t[1]).trim()
  }

  // eBay gallery: synthesise s-l1600 URLs from the gallery image IDs we
  // counted above. The first one usually matches og:image so it dedupes
  // automatically; subsequent ones are reverse / detail / variant photos.
  const trustedEbayIds = new Set(collectEbayGalleryIds(html))
  if (trustedEbayIds.size > 0) {
    console.log(
      `[listing-meta]   eBay gallery filter kept ${trustedEbayIds.size} id(s): ${Array.from(trustedEbayIds).slice(0, 4).join(', ')}${trustedEbayIds.size > 4 ? '…' : ''}`
    )
  }
  for (const id of trustedEbayIds) {
    pushImage(images, base, `https://i.ebayimg.com/images/g/${id}/s-l1600.jpg`)
  }

  // Rendered-DOM images (BrowserWindow path only). Filter to product CDNs so
  // we don't capture site chrome / avatars / sponsored thumbs. eBay URLs get
  // an extra gate: only accept IDs that passed the size-variant count
  // heuristic above, otherwise related-listing recommendations slip in.
  if (fetched.renderedImages && fetched.renderedImages.length > 0) {
    for (const u of fetched.renderedImages) {
      if (!isProductCdn(u)) continue
      const ebayId = getEbayGalleryId(u)
      if (ebayId && !trustedEbayIds.has(ebayId)) continue
      pushImage(images, base, u)
    }
  }

  const out = {
    ok: true,
    url,
    finalUrl: fetched.finalUrl,
    title,
    // Cap at 8 — matches the per-coin photo cap in the collection schema, and
    // keeps AI prep latency bounded.
    images: images.slice(0, 8).map(upgradeImageQuality)
  }
  console.log(
    `[listing-meta] extracted ${out.images.length} image(s) from ${url}` +
      (out.images[0] ? ` → ${out.images[0]}` : '')
  )
  return out
}

/**
 * Per-host quality upgrades. eBay's og:image returns the s-l400 thumbnail by
 * default; rewriting to s-l1600 gives the AI a much better shot at grading
 * and authenticity assessment from photos.
 */
function upgradeImageQuality(url: string): string {
  try {
    const u = new URL(url)
    if (u.hostname.endsWith('ebayimg.com')) {
      u.pathname = u.pathname.replace(/\/s-l\d+\.(jpg|jpeg|png|webp)$/i, '/s-l1600.$1')
      return u.toString()
    }
  } catch {
    // ignore — fall through and return original
  }
  return url
}
