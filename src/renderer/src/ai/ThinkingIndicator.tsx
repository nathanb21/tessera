import { useEffect, useRef, useState } from 'react'

const PHRASES: string[] = [
  'Polishing',
  'Tilting the loupe',
  'Reading the legend',
  'Spotting the mintmark',
  'Weighing the planchet',
  'Studying the obverse',
  'Studying the reverse',
  'Inspecting the rim',
  'Sifting through trays',
  'Comparing finishes',
  'Pondering provenance',
  'Squinting at the date',
  'Brushing off patina',
  'Measuring the diameter',
  'Watching for tooling marks',
  'Looking for hairlines',
  'Spotting bag marks',
  'Examining the strike',
  'Holding to the light',
  'Hunting comparables',
  'Checking auction archives',
  'Counting the milling',
  'Eyeing the toning',
  'Loading the loupe',
  'Catching the lustre',
  'Cross-referencing',
  'Cataloguing',
  'Sleuthing the seller',
  'Parsing the listing',
  'Considering condition',
  'Dusting the slab',
  'Consulting the references'
]

interface Props {
  running: boolean
  /** Optional extra hint shown beneath the rotating phrase. */
  hint?: string
}

export function ThinkingIndicator({ running, hint }: Props): JSX.Element | null {
  const [phraseIdx, setPhraseIdx] = useState(() => Math.floor(Math.random() * PHRASES.length))
  const [elapsed, setElapsed] = useState(0)
  const startedAt = useRef<number | null>(null)

  useEffect(() => {
    if (!running) {
      startedAt.current = null
      setElapsed(0)
      return
    }

    startedAt.current = Date.now()
    setPhraseIdx(Math.floor(Math.random() * PHRASES.length))
    setElapsed(0)

    const tick = setInterval(() => {
      if (startedAt.current != null) {
        setElapsed(Math.floor((Date.now() - startedAt.current) / 1000))
      }
    }, 250)

    const cycle = setInterval(() => {
      setPhraseIdx((prev) => {
        if (PHRASES.length <= 1) return prev
        let next = Math.floor(Math.random() * PHRASES.length)
        while (next === prev) next = Math.floor(Math.random() * PHRASES.length)
        return next
      })
    }, 2400)

    return () => {
      clearInterval(tick)
      clearInterval(cycle)
    }
  }, [running])

  if (!running) return null

  return (
    <div className="flex items-center gap-3 rounded-sm border border-hairline bg-paper-deep px-3 py-2">
      <span
        className="inline-block h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-navy"
        aria-hidden
      />
      <span
        key={phraseIdx}
        className="thinking-phrase font-mono text-xs text-navy"
        aria-live="polite"
      >
        {PHRASES[phraseIdx]}
      </span>
      <span className="text-xs text-muted">·</span>
      <span className="nums font-mono text-xs text-muted">{elapsed}s</span>
      {hint && (
        <>
          <span className="text-xs text-muted">·</span>
          <span className="text-xs text-muted">{hint}</span>
        </>
      )}
    </div>
  )
}
