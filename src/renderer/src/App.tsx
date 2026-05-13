import { useState } from 'react'
import { CollectionView } from './views/Collection'
import { ResearchView } from './views/Research'
import { AiStatusBadge } from './ai/AiStatusBadge'
import tesseraMark from './assets/tessera-mark.svg'

type Tab = 'collection' | 'research'

export default function App(): JSX.Element {
  const [tab, setTab] = useState<Tab>('collection')
  const [refreshKey, setRefreshKey] = useState(0)

  function handleNavigateCollection(): void {
    setTab('collection')
    setRefreshKey((k) => k + 1)
  }

  return (
    <div className="flex h-full flex-col bg-cream">
      <header className="flex items-center justify-between border-b border-hairline bg-cream px-6 py-3">
        <div className="flex items-center gap-3">
          <img src={tesseraMark} alt="" className="h-8 w-8" />
          <div className="leading-tight">
            <div className="wordmark text-base text-navy">Tessera</div>
            <div className="text-[11px] uppercase tracking-[0.12em] text-muted">
              Your coin collection &amp; research assistant
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <AiStatusBadge />
          <nav className="flex gap-1 rounded-md border border-hairline bg-paper p-1">
            <TabButton active={tab === 'collection'} onClick={() => setTab('collection')}>
              Collection
            </TabButton>
            <TabButton active={tab === 'research'} onClick={() => setTab('research')}>
              Research
            </TabButton>
          </nav>
        </div>
      </header>
      <main className="flex-1 overflow-auto bg-cream p-6">
        {tab === 'collection' ? (
          <CollectionView key={`collection-${refreshKey}`} />
        ) : (
          <ResearchView onNavigateToCollection={handleNavigateCollection} />
        )}
      </main>
    </div>
  )
}

function TabButton({
  active,
  onClick,
  children
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}): JSX.Element {
  return (
    <button
      onClick={onClick}
      className={`rounded-sm px-4 py-1.5 text-sm font-medium transition-colors ${
        active ? 'bg-navy text-cream' : 'text-navy/70 hover:text-navy'
      }`}
    >
      {children}
    </button>
  )
}
