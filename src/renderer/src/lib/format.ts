export function formatMoney(value: number | null | undefined, currency = 'GBP'): string {
  if (value == null) return '—'
  try {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(value)
  } catch {
    return `${value.toFixed(2)} ${currency}`
  }
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const d = new Date(value.includes('T') ? value : value.replace(' ', 'T') + 'Z')
  if (isNaN(d.getTime())) return value
  return d.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' })
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

export function formatRange(
  low: number | null | undefined,
  high: number | null | undefined,
  currency = 'GBP'
): string {
  const hasLow = low != null
  const hasHigh = high != null
  if (hasLow && hasHigh && low !== high) {
    return `${formatMoney(low, currency)} – ${formatMoney(high, currency)}`
  }
  if (hasLow) return formatMoney(low, currency)
  if (hasHigh) return formatMoney(high, currency)
  return '—'
}
