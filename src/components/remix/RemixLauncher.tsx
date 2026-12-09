import { lazy, Suspense } from 'react'
import { Sparkles } from 'lucide-react'
import { remixPanel, useRemixPanelOpen } from '../../lib/remix/panel'

// The agent and its WebAssembly load only once a visitor opens the panel.
const RemixPanel = lazy(() => import('./RemixPanel'))

export function RemixLauncher() {
    const open = useRemixPanelOpen()
    if (open)
        return (
            <Suspense fallback={null}>
                <RemixPanel />
            </Suspense>
        )
    return (
        <button
            type="button"
            data-remix-panel
            onClick={() => remixPanel.set(true)}
            className="fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 rounded-md border-2 border-neutral-900 bg-white px-3 py-1 text-sm text-neutral-900 shadow-[3px_3px_0_0_#171717] hover:bg-neutral-100"
        >
            <Sparkles className="size-4" aria-hidden /> Remix
        </button>
    )
}
