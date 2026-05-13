import { app } from 'electron'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { normalizeCountry } from './country'
import type {
  CollectionInput,
  CollectionItem,
  ResearchInput,
  ResearchItem,
  ResearchStatus
} from '@shared/types'

let db: Database.Database

export function initDb(): Database.Database {
  const dbPath = join(app.getPath('userData'), 'tessera.db')
  db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  migrate(db)
  return db
}

function migrate(d: Database.Database): void {
  d.exec(`
    CREATE TABLE IF NOT EXISTS research (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      country TEXT,
      year INTEGER,
      denomination TEXT,
      mint_mark TEXT,
      composition TEXT,
      grade TEXT,
      notes TEXT,
      image_path TEXT,
      listing_price REAL,
      currency TEXT,
      source TEXT NOT NULL DEFAULT 'other',
      listing_url TEXT,
      seller TEXT,
      status TEXT NOT NULL DEFAULT 'watching',
      observed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS collection (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      country TEXT,
      year INTEGER,
      denomination TEXT,
      mint_mark TEXT,
      composition TEXT,
      grade TEXT,
      notes TEXT,
      image_path TEXT,
      purchase_price REAL,
      purchase_date TEXT,
      purchase_source TEXT,
      research_id INTEGER REFERENCES research(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_research_status ON research(status);
    CREATE INDEX IF NOT EXISTS idx_collection_research ON collection(research_id);

    CREATE TABLE IF NOT EXISTS coin_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      collection_id INTEGER NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
      position INTEGER NOT NULL DEFAULT 0,
      kind TEXT NOT NULL CHECK (kind IN ('data', 'url')),
      data BLOB,
      mime_type TEXT,
      url TEXT,
      caption TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (
        (kind = 'data' AND data IS NOT NULL AND mime_type IS NOT NULL)
        OR (kind = 'url' AND url IS NOT NULL)
      )
    );
    CREATE INDEX IF NOT EXISTS idx_coin_images_collection ON coin_images(collection_id, position);

    CREATE TABLE IF NOT EXISTS coin_appraisals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      collection_id INTEGER NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      model TEXT,
      markdown TEXT NOT NULL,
      estimated_value_low REAL,
      estimated_value_high REAL,
      estimated_value_currency TEXT,
      confidence TEXT,
      cost_usd REAL,
      duration_ms INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_coin_appraisals_collection ON coin_appraisals(collection_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS research_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      research_id INTEGER NOT NULL REFERENCES research(id) ON DELETE CASCADE,
      position INTEGER NOT NULL DEFAULT 0,
      kind TEXT NOT NULL CHECK (kind IN ('data', 'url')),
      data BLOB,
      mime_type TEXT,
      url TEXT,
      caption TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (
        (kind = 'data' AND data IS NOT NULL AND mime_type IS NOT NULL)
        OR (kind = 'url' AND url IS NOT NULL)
      )
    );
    CREATE INDEX IF NOT EXISTS idx_research_images_research ON research_images(research_id, position);
  `)

  // Additive column migrations for the research table — safe to re-run.
  ensureColumn(d, 'research', 'estimated_value_low', 'REAL')
  ensureColumn(d, 'research', 'estimated_value_high', 'REAL')
  ensureColumn(d, 'research', 'estimated_value_currency', 'TEXT')
  ensureColumn(d, 'research', 'estimated_value_notes', 'TEXT')
  ensureColumn(d, 'research', 'authenticity_concern', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn(d, 'research', 'authenticity_notes', 'TEXT')
  ensureColumn(d, 'research', 'image_data', 'BLOB')
  ensureColumn(d, 'research', 'image_mime', 'TEXT')

  // Latest-appraisal denormalised onto the collection row so list queries
  // can render a "Est. value" column without joining the appraisals table.
  ensureColumn(d, 'collection', 'estimated_value_low', 'REAL')
  ensureColumn(d, 'collection', 'estimated_value_high', 'REAL')
  ensureColumn(d, 'collection', 'estimated_value_currency', 'TEXT')
}

function ensureColumn(d: Database.Database, table: string, name: string, type: string): void {
  const cols = d.pragma(`table_info(${table})`) as Array<{ name: string }>
  if (!cols.some((c) => c.name === name)) {
    d.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`)
  }
}

export const MAX_IMAGES_PER_COIN = 8

const collectionCols = [
  'title',
  'country',
  'year',
  'denomination',
  'mint_mark',
  'composition',
  'grade',
  'notes',
  'image_path',
  'purchase_price',
  'purchase_date',
  'purchase_source',
  'research_id'
] as const

const researchCols = [
  'title',
  'country',
  'year',
  'denomination',
  'mint_mark',
  'composition',
  'grade',
  'notes',
  'image_path',
  'listing_price',
  'currency',
  'source',
  'listing_url',
  'seller',
  'status',
  'observed_at',
  'estimated_value_low',
  'estimated_value_high',
  'estimated_value_currency',
  'estimated_value_notes',
  'authenticity_concern',
  'authenticity_notes'
] as const

function nowIso(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19)
}

const COLLECTION_LIST_SQL = `
  SELECT
    c.*,
    pi.id   AS primary_image_id,
    pi.kind AS primary_image_kind,
    pi.url  AS primary_image_url
  FROM collection c
  LEFT JOIN coin_images pi
    ON pi.collection_id = c.id
   AND pi.position = (
     SELECT MIN(position) FROM coin_images WHERE collection_id = c.id
   )
  ORDER BY c.created_at DESC
`.trim()

export const collectionRepo = {
  list(): CollectionItem[] {
    return db.prepare(COLLECTION_LIST_SQL).all() as CollectionItem[]
  },
  get(id: number): CollectionItem | null {
    return (db.prepare('SELECT * FROM collection WHERE id = ?').get(id) as CollectionItem) ?? null
  },
  create(input: CollectionInput): CollectionItem {
    const placeholders = collectionCols.map((c) => `@${c}`).join(', ')
    const stmt = db.prepare(
      `INSERT INTO collection (${collectionCols.join(', ')}) VALUES (${placeholders})`
    )
    const result = stmt.run(normalize(canonicaliseCoinFields(input), collectionCols))
    return collectionRepo.get(Number(result.lastInsertRowid))!
  },
  update(id: number, input: Partial<CollectionInput>): CollectionItem {
    const fields = Object.keys(input).filter((k) =>
      (collectionCols as readonly string[]).includes(k)
    )
    if (fields.length === 0) return collectionRepo.get(id)!
    const setClause = fields.map((f) => `${f} = @${f}`).join(', ')
    const stmt = db.prepare(
      `UPDATE collection SET ${setClause}, updated_at = @updated_at WHERE id = @id`
    )
    stmt.run({
      ...normalize(canonicaliseCoinFields(input as Partial<CollectionInput>), fields),
      id,
      updated_at: nowIso()
    })
    return collectionRepo.get(id)!
  },
  remove(id: number): void {
    const tx = db.transaction(() => {
      const row = db
        .prepare('SELECT research_id FROM collection WHERE id = ?')
        .get(id) as { research_id: number | null } | undefined
      if (row?.research_id != null) {
        // The research listing was marked as purchased and copied here.
        // Deleting the collection coin reverts the research item to 'watching'
        // so it shows up in the Research view again.
        db.prepare(
          "UPDATE research SET status = 'watching', updated_at = ? WHERE id = ? AND status = 'purchased'"
        ).run(nowIso(), row.research_id)
      }
      db.prepare('DELETE FROM collection WHERE id = ?').run(id)
    })
    tx()
  }
}

/** The columns the renderer sees. `primary_image_*` come from a LEFT JOIN
 *  to research_images so the list view can render a thumbnail without
 *  paying for a per-row image fetch. */
const RESEARCH_LIST_SQL = `
  SELECT
    r.id, r.title, r.country, r.year, r.denomination, r.mint_mark, r.composition, r.grade,
    r.notes, r.image_path, r.listing_price, r.currency, r.source, r.listing_url, r.seller,
    r.status, r.observed_at,
    r.estimated_value_low, r.estimated_value_high, r.estimated_value_currency,
    r.estimated_value_notes, r.authenticity_concern, r.authenticity_notes,
    r.created_at, r.updated_at,
    CASE WHEN r.image_data IS NOT NULL THEN 1 ELSE 0 END AS has_image,
    pi.id   AS primary_image_id,
    pi.kind AS primary_image_kind,
    pi.url  AS primary_image_url
  FROM research r
  LEFT JOIN research_images pi
    ON pi.research_id = r.id
   AND pi.position = (
     SELECT MIN(position) FROM research_images WHERE research_id = r.id
   )
`.trim()

export const researchRepo = {
  list(): ResearchItem[] {
    return db
      .prepare(`${RESEARCH_LIST_SQL} ORDER BY r.created_at DESC`)
      .all() as ResearchItem[]
  },
  get(id: number): ResearchItem | null {
    return (db
      .prepare(`${RESEARCH_LIST_SQL} WHERE r.id = ?`)
      .get(id) as ResearchItem | undefined) ?? null
  },
  getImageData(id: number): { data: Buffer; mime_type: string } | null {
    const row = db
      .prepare('SELECT image_data AS data, image_mime AS mime_type FROM research WHERE id = ?')
      .get(id) as { data: Buffer | null; mime_type: string | null } | undefined
    if (!row || !row.data || !row.mime_type) return null
    return { data: row.data, mime_type: row.mime_type }
  },
  setImageData(id: number, data: Buffer, mime: string): void {
    db.prepare(
      'UPDATE research SET image_data = ?, image_mime = ?, updated_at = ? WHERE id = ?'
    ).run(data, mime, nowIso(), id)
  },
  clearImage(id: number): void {
    db.prepare(
      'UPDATE research SET image_data = NULL, image_mime = NULL, updated_at = ? WHERE id = ?'
    ).run(nowIso(), id)
  },
  create(input: ResearchInput): ResearchItem {
    const placeholders = researchCols.map((c) => `@${c}`).join(', ')
    const stmt = db.prepare(
      `INSERT INTO research (${researchCols.join(', ')}) VALUES (${placeholders})`
    )
    const result = stmt.run(normalize(canonicaliseCoinFields(input), researchCols))
    return researchRepo.get(Number(result.lastInsertRowid))!
  },
  update(id: number, input: Partial<ResearchInput>): ResearchItem {
    const fields = Object.keys(input).filter((k) => (researchCols as readonly string[]).includes(k))
    if (fields.length === 0) return researchRepo.get(id)!
    const setClause = fields.map((f) => `${f} = @${f}`).join(', ')
    const stmt = db.prepare(
      `UPDATE research SET ${setClause}, updated_at = @updated_at WHERE id = @id`
    )
    stmt.run({
      ...normalize(canonicaliseCoinFields(input as Partial<ResearchInput>), fields),
      id,
      updated_at: nowIso()
    })
    return researchRepo.get(id)!
  },
  remove(id: number): void {
    db.prepare('DELETE FROM research WHERE id = ?').run(id)
  },
  setStatus(id: number, status: ResearchStatus): void {
    db.prepare('UPDATE research SET status = ?, updated_at = ? WHERE id = ?').run(
      status,
      nowIso(),
      id
    )
  }
}

export function markAsPurchased(
  researchId: number,
  purchase: { purchase_price: number | null; purchase_date: string | null; purchase_source: string | null }
): { research: ResearchItem; collection: CollectionItem } {
  const tx = db.transaction(() => {
    const r = researchRepo.get(researchId)
    if (!r) throw new Error(`Research item ${researchId} not found`)

    const created = collectionRepo.create({
      title: r.title,
      country: r.country,
      year: r.year,
      denomination: r.denomination,
      mint_mark: r.mint_mark,
      composition: r.composition,
      grade: r.grade,
      notes: composeNotes(r),
      image_path: r.image_path,
      purchase_price: purchase.purchase_price ?? r.listing_price,
      purchase_date: purchase.purchase_date,
      purchase_source: purchase.purchase_source ?? r.source,
      research_id: r.id
    })

    // Carry ALL the research item's images across to the new coin (cap of 8
    // is enforced per-side, so transitively safe). Preserve order.
    const researchImages = researchImagesRepo.list(researchId)
    if (researchImages.length > 0) {
      for (const img of researchImages) {
        try {
          if (img.kind === 'data') {
            const blob = researchImagesRepo.getData(img.id)
            if (blob) coinImagesRepo.addData(created.id, blob.data, blob.mime_type)
          } else if (img.kind === 'url' && img.url) {
            coinImagesRepo.addUrl(created.id, img.url)
          }
        } catch {
          // Skip any individual image that can't be copied (eg cap reached).
        }
      }
    } else {
      // Legacy fallback for research rows imported before the multi-image
      // table existed: copy the single BLOB or URL field.
      const stored = researchRepo.getImageData(researchId)
      if (stored) {
        coinImagesRepo.addData(created.id, stored.data, stored.mime_type)
      } else if (r.image_path) {
        try {
          coinImagesRepo.addUrl(created.id, r.image_path)
        } catch {
          /* ignore */
        }
      }
    }

    researchRepo.setStatus(researchId, 'purchased')
    return { research: researchRepo.get(researchId)!, collection: created }
  })
  return tx()
}

function composeNotes(r: ResearchItem): string {
  const parts: string[] = []
  if (r.notes) parts.push(r.notes)
  if (r.listing_url) parts.push(`Source listing: ${r.listing_url}`)
  if (r.seller) parts.push(`Seller: ${r.seller}`)
  return parts.join('\n\n')
}

export interface CoinImageRow {
  id: number
  collection_id: number
  position: number
  kind: 'data' | 'url'
  mime_type: string | null
  url: string | null
  caption: string | null
  created_at: string
}

export const coinImagesRepo = {
  list(collectionId: number): CoinImageRow[] {
    return db
      .prepare(
        'SELECT id, collection_id, position, kind, mime_type, url, caption, created_at FROM coin_images WHERE collection_id = ? ORDER BY position ASC, id ASC'
      )
      .all(collectionId) as CoinImageRow[]
  },
  count(collectionId: number): number {
    const row = db
      .prepare('SELECT COUNT(*) AS n FROM coin_images WHERE collection_id = ?')
      .get(collectionId) as { n: number }
    return row.n
  },
  getData(id: number): { data: Buffer; mime_type: string } | null {
    const row = db
      .prepare("SELECT data, mime_type FROM coin_images WHERE id = ? AND kind = 'data'")
      .get(id) as { data: Buffer; mime_type: string } | undefined
    return row ?? null
  },
  addData(
    collectionId: number,
    data: Buffer,
    mimeType: string,
    caption: string | null = null
  ): CoinImageRow {
    if (coinImagesRepo.count(collectionId) >= MAX_IMAGES_PER_COIN) {
      throw new Error(`A coin can have at most ${MAX_IMAGES_PER_COIN} images.`)
    }
    const nextPos = nextPosition(collectionId)
    const result = db
      .prepare(
        "INSERT INTO coin_images (collection_id, position, kind, data, mime_type, caption) VALUES (?, ?, 'data', ?, ?, ?)"
      )
      .run(collectionId, nextPos, data, mimeType, caption)
    return coinImagesRepo.get(Number(result.lastInsertRowid))!
  },
  addUrl(collectionId: number, url: string, caption: string | null = null): CoinImageRow {
    if (coinImagesRepo.count(collectionId) >= MAX_IMAGES_PER_COIN) {
      throw new Error(`A coin can have at most ${MAX_IMAGES_PER_COIN} images.`)
    }
    const nextPos = nextPosition(collectionId)
    const result = db
      .prepare(
        "INSERT INTO coin_images (collection_id, position, kind, url, caption) VALUES (?, ?, 'url', ?, ?)"
      )
      .run(collectionId, nextPos, url, caption)
    return coinImagesRepo.get(Number(result.lastInsertRowid))!
  },
  get(id: number): CoinImageRow | null {
    return (db
      .prepare(
        'SELECT id, collection_id, position, kind, mime_type, url, caption, created_at FROM coin_images WHERE id = ?'
      )
      .get(id) as CoinImageRow | undefined) ?? null
  },
  remove(id: number): void {
    db.prepare('DELETE FROM coin_images WHERE id = ?').run(id)
  },
  reorder(collectionId: number, orderedIds: number[]): void {
    const update = db.prepare(
      'UPDATE coin_images SET position = ? WHERE id = ? AND collection_id = ?'
    )
    const tx = db.transaction((ids: number[]) => {
      ids.forEach((id, idx) => update.run(idx, id, collectionId))
    })
    tx(orderedIds)
  }
}

function nextPosition(collectionId: number): number {
  const row = db
    .prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM coin_images WHERE collection_id = ?')
    .get(collectionId) as { p: number }
  return row.p
}

export interface ResearchImageRow {
  id: number
  research_id: number
  position: number
  kind: 'data' | 'url'
  mime_type: string | null
  url: string | null
  caption: string | null
  created_at: string
}

export const MAX_IMAGES_PER_RESEARCH = 8

function nextResearchImagePosition(researchId: number): number {
  const row = db
    .prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM research_images WHERE research_id = ?')
    .get(researchId) as { p: number }
  return row.p
}

export const researchImagesRepo = {
  list(researchId: number): ResearchImageRow[] {
    return db
      .prepare(
        'SELECT id, research_id, position, kind, mime_type, url, caption, created_at FROM research_images WHERE research_id = ? ORDER BY position ASC, id ASC'
      )
      .all(researchId) as ResearchImageRow[]
  },
  count(researchId: number): number {
    const row = db
      .prepare('SELECT COUNT(*) AS n FROM research_images WHERE research_id = ?')
      .get(researchId) as { n: number }
    return row.n
  },
  getData(id: number): { data: Buffer; mime_type: string } | null {
    const row = db
      .prepare("SELECT data, mime_type FROM research_images WHERE id = ? AND kind = 'data'")
      .get(id) as { data: Buffer; mime_type: string } | undefined
    return row ?? null
  },
  addData(
    researchId: number,
    data: Buffer,
    mimeType: string,
    caption: string | null = null
  ): ResearchImageRow {
    if (researchImagesRepo.count(researchId) >= MAX_IMAGES_PER_RESEARCH) {
      throw new Error(`A research item can have at most ${MAX_IMAGES_PER_RESEARCH} images.`)
    }
    const nextPos = nextResearchImagePosition(researchId)
    const result = db
      .prepare(
        "INSERT INTO research_images (research_id, position, kind, data, mime_type, caption) VALUES (?, ?, 'data', ?, ?, ?)"
      )
      .run(researchId, nextPos, data, mimeType, caption)
    return researchImagesRepo.get(Number(result.lastInsertRowid))!
  },
  addUrl(researchId: number, url: string, caption: string | null = null): ResearchImageRow {
    if (researchImagesRepo.count(researchId) >= MAX_IMAGES_PER_RESEARCH) {
      throw new Error(`A research item can have at most ${MAX_IMAGES_PER_RESEARCH} images.`)
    }
    const nextPos = nextResearchImagePosition(researchId)
    const result = db
      .prepare(
        "INSERT INTO research_images (research_id, position, kind, url, caption) VALUES (?, ?, 'url', ?, ?)"
      )
      .run(researchId, nextPos, url, caption)
    return researchImagesRepo.get(Number(result.lastInsertRowid))!
  },
  get(id: number): ResearchImageRow | null {
    return (db
      .prepare(
        'SELECT id, research_id, position, kind, mime_type, url, caption, created_at FROM research_images WHERE id = ?'
      )
      .get(id) as ResearchImageRow | undefined) ?? null
  },
  remove(id: number): void {
    db.prepare('DELETE FROM research_images WHERE id = ?').run(id)
  }
}

export interface CoinAppraisalRow {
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

export interface CoinAppraisalInput {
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
}

export const coinAppraisalsRepo = {
  list(collectionId: number): CoinAppraisalRow[] {
    return db
      .prepare(
        'SELECT * FROM coin_appraisals WHERE collection_id = ? ORDER BY created_at DESC, id DESC'
      )
      .all(collectionId) as CoinAppraisalRow[]
  },
  latest(collectionId: number): CoinAppraisalRow | null {
    return (db
      .prepare(
        'SELECT * FROM coin_appraisals WHERE collection_id = ? ORDER BY created_at DESC, id DESC LIMIT 1'
      )
      .get(collectionId) as CoinAppraisalRow | undefined) ?? null
  },
  get(id: number): CoinAppraisalRow | null {
    return (db.prepare('SELECT * FROM coin_appraisals WHERE id = ?').get(id) as
      | CoinAppraisalRow
      | undefined) ?? null
  },
  /**
   * Insert a new appraisal AND denormalise the value range onto the
   * collection row, so the table column reflects the most-recent run.
   */
  save(input: CoinAppraisalInput): CoinAppraisalRow {
    const tx = db.transaction(() => {
      const result = db
        .prepare(
          `INSERT INTO coin_appraisals (
            collection_id, provider, model, markdown,
            estimated_value_low, estimated_value_high, estimated_value_currency,
            confidence, cost_usd, duration_ms
          ) VALUES (
            @collection_id, @provider, @model, @markdown,
            @estimated_value_low, @estimated_value_high, @estimated_value_currency,
            @confidence, @cost_usd, @duration_ms
          )`
        )
        .run(input as unknown as Record<string, unknown>)
      db.prepare(
        `UPDATE collection
            SET estimated_value_low = ?,
                estimated_value_high = ?,
                estimated_value_currency = ?,
                updated_at = ?
          WHERE id = ?`
      ).run(
        input.estimated_value_low,
        input.estimated_value_high,
        input.estimated_value_currency,
        nowIso(),
        input.collection_id
      )
      return Number(result.lastInsertRowid)
    })
    const id = tx()
    return coinAppraisalsRepo.get(id)!
  },
  remove(id: number): void {
    db.prepare('DELETE FROM coin_appraisals WHERE id = ?').run(id)
  }
}

/**
 * Apply field-level canonicalisation before INSERT/UPDATE so the DB doesn't
 * accumulate variants (e.g. "Great Britain" / "United Kingdom" / "GB" for the
 * same issuer). Currently this only normalises the `country` field; other
 * fields pass through unchanged.
 */
function canonicaliseCoinFields<T extends { country?: string | null }>(input: T): T {
  if ('country' in input && input.country !== undefined) {
    return { ...input, country: normalizeCountry(input.country) }
  }
  return input
}

function normalize<T extends Record<string, unknown>>(
  input: Partial<T>,
  cols: readonly string[]
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const col of cols) {
    out[col] = input[col as keyof T] ?? null
  }
  return out
}
