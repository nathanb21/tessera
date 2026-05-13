/**
 * Country-name normalisation.
 *
 * Canonical form is the ISO 3166-1 short English name (e.g. "United Kingdom",
 * "United States", "Germany"). This module maps common variants — including
 * informal abbreviations, country codes, and native-language spellings — to
 * that canonical form so the DB doesn't accumulate "Great Britain" vs "United
 * Kingdom" vs "GB" variants of the same issuer.
 *
 * Historical / colonial issuers (e.g. "British India", "USSR", "German
 * Empire", "Straits Settlements") aren't in ISO 3166-1 and pass through
 * unchanged so coin provenance stays accurate.
 */

const CANONICAL: Record<string, string> = {
  // ── United Kingdom ──────────────────────────────────────────
  'great britain': 'United Kingdom',
  'great britain and northern ireland': 'United Kingdom',
  'great britain & northern ireland': 'United Kingdom',
  britain: 'United Kingdom',
  england: 'United Kingdom',
  gb: 'United Kingdom',
  uk: 'United Kingdom',
  'u.k.': 'United Kingdom',
  'u. k.': 'United Kingdom',
  // ── United States ───────────────────────────────────────────
  usa: 'United States',
  'u.s.a.': 'United States',
  'u.s.': 'United States',
  us: 'United States',
  america: 'United States',
  'united states of america': 'United States',
  // ── Germany ─────────────────────────────────────────────────
  deutschland: 'Germany',
  'bundesrepublik deutschland': 'Germany',
  // ── Spain ───────────────────────────────────────────────────
  españa: 'Spain',
  espana: 'Spain',
  // ── Netherlands ─────────────────────────────────────────────
  holland: 'Netherlands',
  nederland: 'Netherlands',
  'the netherlands': 'Netherlands',
  // ── Italy ───────────────────────────────────────────────────
  italia: 'Italy',
  'repubblica italiana': 'Italy',
  // ── France ──────────────────────────────────────────────────
  'république française': 'France',
  'republique francaise': 'France',
  // ── Russia ──────────────────────────────────────────────────
  'russian federation': 'Russia',
  // ── China ───────────────────────────────────────────────────
  prc: 'China',
  "people's republic of china": 'China',
  // ── Japan ───────────────────────────────────────────────────
  nippon: 'Japan',
  nihon: 'Japan',
  // ── Switzerland ─────────────────────────────────────────────
  schweiz: 'Switzerland',
  suisse: 'Switzerland',
  svizzera: 'Switzerland',
  helvetia: 'Switzerland',
  'confoederatio helvetica': 'Switzerland',
  // ── Ireland ─────────────────────────────────────────────────
  éire: 'Ireland',
  eire: 'Ireland',
  // ── South Africa ────────────────────────────────────────────
  rsa: 'South Africa',
  // ── New Zealand ─────────────────────────────────────────────
  nz: 'New Zealand',
  aotearoa: 'New Zealand',
  // ── Australia ───────────────────────────────────────────────
  au: 'Australia',
  aus: 'Australia',
  // ── Canada ──────────────────────────────────────────────────
  // (no common variants needed)
  // ── Mexico ──────────────────────────────────────────────────
  méxico: 'Mexico',
  // ── Brazil ──────────────────────────────────────────────────
  brasil: 'Brazil',
  // ── Türkiye ─────────────────────────────────────────────────
  turkey: 'Türkiye',
  // ── South Korea ─────────────────────────────────────────────
  'republic of korea': 'South Korea',
  korea: 'South Korea',
  rok: 'South Korea',
  // ── North Korea ─────────────────────────────────────────────
  "democratic people's republic of korea": 'North Korea',
  dprk: 'North Korea',
  // ── Czechia ─────────────────────────────────────────────────
  'czech republic': 'Czechia'
}

/**
 * Returns the canonical country name for an input string. If the input
 * isn't recognised, it's returned trimmed but otherwise unchanged so
 * historical issuers (e.g. "British India", "USSR", "German Empire")
 * survive the round trip.
 */
export function normalizeCountry(input: string | null | undefined): string | null {
  if (input == null) return null
  const trimmed = input.trim()
  if (!trimmed) return null
  const key = trimmed.toLowerCase()
  return CANONICAL[key] ?? trimmed
}
