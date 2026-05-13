import type { CollectionItem, ResearchImage, ResearchItem } from '@shared/types'

/** Resolve the best available primary-image URL for a research item.
 *
 * Priority:
 *  1. The first row of the new multi-image research_images table (joined via
 *     primary_image_* on the list query) — fresh imports always have this.
 *  2. The legacy single-image research.image_data BLOB (older rows).
 *  3. The legacy research.image_path remote URL fallback.
 *  4. nothing (renderer shows a placeholder).
 */
export function researchImageSrc(item: ResearchItem): string | null {
  if (item.primary_image_id != null) {
    if (item.primary_image_kind === 'data') {
      return `tessera-image://research-image/${item.primary_image_id}`
    }
    if (item.primary_image_kind === 'url' && item.primary_image_url) {
      return item.primary_image_url
    }
  }
  if (item.has_image === 1) return `tessera-image://research/${item.id}`
  if (item.image_path) return item.image_path
  return null
}

/** Resolve the renderable URL for any individual ResearchImage row. */
export function researchImageRowSrc(img: ResearchImage): string {
  if (img.kind === 'data') return `tessera-image://research-image/${img.id}`
  if (img.kind === 'url' && img.url) return img.url
  return ''
}

/** Resolve the best available image URL for a collection item (uses the joined primary image fields). */
export function collectionImageSrc(item: CollectionItem): string | null {
  if (item.primary_image_id != null) {
    if (item.primary_image_kind === 'data') return `tessera-image://coin/${item.primary_image_id}`
    if (item.primary_image_kind === 'url' && item.primary_image_url) return item.primary_image_url
  }
  if (item.image_path) return item.image_path
  return null
}
