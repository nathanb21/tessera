export type ResearchSource = 'ebay' | 'vinted' | 'other'
export type ResearchStatus = 'watching' | 'purchased' | 'sold' | 'expired' | 'archived'

export interface CoinFields {
  title: string
  country: string | null
  year: number | null
  denomination: string | null
  mint_mark: string | null
  composition: string | null
  grade: string | null
  notes: string | null
  image_path: string | null
}

export interface CollectionItem extends CoinFields {
  id: number
  purchase_price: number | null
  purchase_date: string | null
  purchase_source: string | null
  research_id: number | null
  created_at: string
  updated_at: string
  /** Populated by collection.list — the first image attached to this coin, if any. */
  primary_image_id: number | null
  primary_image_kind: 'data' | 'url' | null
  primary_image_url: string | null
  /** Denormalised from the most-recent coin_appraisals row. */
  estimated_value_low: number | null
  estimated_value_high: number | null
  estimated_value_currency: string | null
}

export interface CoinAppraisal {
  id: number
  collection_id: number
  provider: string
  model: string | null
  markdown: string
  estimated_value_low: number | null
  estimated_value_high: number | null
  estimated_value_currency: string | null
  confidence: string | null
  cost_usd: number | null
  duration_ms: number | null
  created_at: string
}

export type CoinAppraisalInput = Omit<CoinAppraisal, 'id' | 'created_at'>

export type CollectionInput = Omit<
  CollectionItem,
  | 'id'
  | 'created_at'
  | 'updated_at'
  | 'primary_image_id'
  | 'primary_image_kind'
  | 'primary_image_url'
  | 'estimated_value_low'
  | 'estimated_value_high'
  | 'estimated_value_currency'
>

export interface ResearchItem extends CoinFields {
  id: number
  listing_price: number | null
  currency: string | null
  source: ResearchSource
  listing_url: string | null
  seller: string | null
  status: ResearchStatus
  observed_at: string | null
  estimated_value_low: number | null
  estimated_value_high: number | null
  estimated_value_currency: string | null
  estimated_value_notes: string | null
  /** 0 = no concern, 1 = AI flagged possible replica/fake. Stored as INTEGER in SQLite. */
  authenticity_concern: number
  authenticity_notes: string | null
  created_at: string
  updated_at: string
  /** 1 if a primary image BLOB is stored on the row, 0 otherwise. The bytes
   *  themselves are served via `tessera-image://research/{id}`. Legacy field
   *  preserved for back-compat with rows imported before research_images existed. */
  has_image: number
  /** Populated by research.list — the first image attached via the
   *  multi-image research_images table, if any. */
  primary_image_id: number | null
  primary_image_kind: 'data' | 'url' | null
  primary_image_url: string | null
}

export type ResearchInput = Omit<
  ResearchItem,
  | 'id'
  | 'created_at'
  | 'updated_at'
  | 'has_image'
  | 'primary_image_id'
  | 'primary_image_kind'
  | 'primary_image_url'
>

import type { AiApi } from './ai-types'

export interface CoinImage {
  id: number
  collection_id: number
  position: number
  kind: 'data' | 'url'
  mime_type: string | null
  url: string | null
  caption: string | null
  created_at: string
}

export interface ResearchImage {
  id: number
  research_id: number
  position: number
  kind: 'data' | 'url'
  mime_type: string | null
  url: string | null
  caption: string | null
  created_at: string
}

export const MAX_IMAGES_PER_COIN = 8
export const MAX_IMAGES_PER_RESEARCH = 8

export interface TesseraApi {
  ai: AiApi
  collection: {
    list: () => Promise<CollectionItem[]>
    get: (id: number) => Promise<CollectionItem | null>
    create: (input: CollectionInput) => Promise<CollectionItem>
    update: (id: number, input: Partial<CollectionInput>) => Promise<CollectionItem>
    remove: (id: number) => Promise<void>
    listImages: (collectionId: number) => Promise<CoinImage[]>
    addImageData: (
      collectionId: number,
      data: ArrayBuffer | Uint8Array,
      mimeType: string,
      caption?: string | null
    ) => Promise<CoinImage>
    addImageUrl: (collectionId: number, url: string, caption?: string | null) => Promise<CoinImage>
    removeImage: (imageId: number) => Promise<void>
    reorderImages: (collectionId: number, orderedIds: number[]) => Promise<void>
    listAppraisals: (collectionId: number) => Promise<CoinAppraisal[]>
    latestAppraisal: (collectionId: number) => Promise<CoinAppraisal | null>
    saveAppraisal: (input: CoinAppraisalInput) => Promise<CoinAppraisal>
    removeAppraisal: (id: number) => Promise<void>
  }
  research: {
    list: () => Promise<ResearchItem[]>
    get: (id: number) => Promise<ResearchItem | null>
    create: (input: ResearchInput) => Promise<ResearchItem>
    update: (id: number, input: Partial<ResearchInput>) => Promise<ResearchItem>
    remove: (id: number) => Promise<void>
    markAsPurchased: (
      id: number,
      purchase: { purchase_price: number | null; purchase_date: string | null; purchase_source: string | null }
    ) => Promise<{ research: ResearchItem; collection: CollectionItem }>
    /** Download a URL on the main process and store it as the research item's primary image BLOB. */
    setImageFromUrl: (id: number, url: string) => Promise<{ ok: boolean; reason?: string }>
    /** List all images attached to a research item (multi-image table). */
    listImages: (researchId: number) => Promise<ResearchImage[]>
    /** Insert a raw-bytes image (eg from file picker, drag-drop, or clipboard paste). */
    addImageData: (
      researchId: number,
      data: ArrayBuffer | Uint8Array,
      mimeType: string,
      caption?: string | null
    ) => Promise<ResearchImage>
    /** Insert a remote URL as an image entry (no download). */
    addImageUrl: (researchId: number, url: string, caption?: string | null) => Promise<ResearchImage>
    /** Remove an attached research image by its row id. */
    removeImage: (imageId: number) => Promise<void>
    /** Download a batch of image URLs in parallel and insert each into the
     *  research_images table. Falls back to URL-kind entries for downloads
     *  that fail so the renderer can still try them via standard <img>. */
    setImagesFromUrls: (
      researchId: number,
      urls: string[]
    ) => Promise<{ ok: number; failed: number }>
    /**
     * Server-side scrape of a listing URL — pulls image URLs and a fallback
     * title from og:image / twitter:image / JSON-LD. Used so Stage 1/2 of
     * the listing import can attach the listing's photos to the AI call,
     * rather than relying on the model to extract image URLs from sparse
     * SPA-rendered HTML.
     */
    fetchListingMeta: (
      url: string
    ) => Promise<{
      ok: boolean
      reason?: string
      url: string
      finalUrl?: string
      title?: string | null
      images: string[]
    }>
  }
}
