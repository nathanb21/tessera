import { useEffect, useState } from 'react'

interface Props {
  src: string
  alt?: string
  className?: string
}

/**
 * Square thumbnail with hairline border, object-cover fit, and a
 * graceful "no image" fallback when the source 404s or fails to load.
 */
export function Thumbnail({ src, alt = '', className = '' }: Props): JSX.Element {
  const [failed, setFailed] = useState(false)

  // Reset the error flag if the src changes (e.g. after refresh/enrichment).
  useEffect(() => {
    setFailed(false)
  }, [src])

  if (failed) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-sm border border-dashed border-hairline bg-paper-deep font-mono text-[10px] uppercase tracking-[0.12em] text-muted ${className}`}
      >
        no image
      </div>
    )
  }
  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      draggable={false}
      className={`shrink-0 rounded-sm border border-hairline bg-paper object-cover ${className}`}
    />
  )
}
