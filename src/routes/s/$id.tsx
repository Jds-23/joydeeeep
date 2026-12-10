import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { useEffect } from 'react'
import { HomePage } from '../../components/HomePage'
import { fetchShared } from '../../lib/remix/share'
import { remix } from '../../lib/remix/store'

const SITE_TITLE = 'Joydeeeep'

export const Route = createFileRoute('/s/$id')({
    // Applying in the loader means the first paint already shows the remix.
    loader: async ({ params }) => {
        const shared = await fetchShared(params.id)
        if (!shared) throw notFound()
        remix.startPreview(shared.id, shared.by, shared)
        return { shared }
    },
    component: SharedRemixPage,
    notFoundComponent: () => (
        <div className="p-8 space-y-2">
            <h2 className="text-xl font-bold">Remix not found</h2>
            <p className="text-sm">
                This link may be mistyped or the remix was taken down. <Link to="/" className="text-blue-500">Go to the original site</Link>.
            </p>
        </div>
    ),
})

function SharedRemixPage() {
    useEffect(() => {
        // Tells the card renderer the page is ready to photograph.
        let cancelled = false
        void document.fonts.ready.then(() =>
            requestAnimationFrame(() => {
                if (!cancelled) document.documentElement.dataset.remixReady = ''
            }),
        )
        return () => {
            cancelled = true
            delete document.documentElement.dataset.remixReady
            // The Worker set a "remixed by" title for this page only.
            document.title = SITE_TITLE
        }
    }, [])
    return <HomePage />
}
