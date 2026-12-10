import { lazy, Suspense } from 'react'
import { Sparkles, X } from 'lucide-react'
import { remixPanel, useRemixPanelOpen } from '../../lib/remix/panel'
import { signInHref, useSession } from '../../lib/auth/session'

// The agent and its WebAssembly load only once a signed-in visitor opens the panel.
const RemixPanel = lazy(() => import('./RemixPanel'))

const frame =
    'fixed bottom-4 right-4 z-50 rounded-md border-2 border-neutral-900 bg-white text-neutral-900 shadow-[4px_4px_0_0_#171717]'

function SignInPrompt() {
    return (
        <div data-remix-panel className={`${frame} w-[min(20rem,calc(100vw-2rem))] p-3 text-sm space-y-2`}>
            <div className="flex items-center gap-2">
                <Sparkles className="size-4" aria-hidden />
                <span className="font-bold">Remix this site</span>
                <button type="button" onClick={() => remixPanel.set(false)} className="ml-auto rounded p-0.5 hover:bg-neutral-100" aria-label="Close remix panel">
                    <X className="size-4" aria-hidden />
                </button>
            </div>
            <p>An agent restyles this page just for you. Sign in with X to start; it only reads your public profile.</p>
            <a href={signInHref()} className="block rounded bg-neutral-900 px-3 py-1.5 text-center text-white">
                Sign in with X
            </a>
        </div>
    )
}

export function RemixLauncher() {
    const open = useRemixPanelOpen()
    const { data: user, isPending } = useSession()
    if (open && !isPending)
        return user ? (
            <Suspense fallback={null}>
                <RemixPanel />
            </Suspense>
        ) : (
            <SignInPrompt />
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
