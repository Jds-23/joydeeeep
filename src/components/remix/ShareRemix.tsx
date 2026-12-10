import { useState, useSyncExternalStore } from 'react'
import { Check, Copy, Share2 } from 'lucide-react'
import { remix } from '../../lib/remix/store'
import { postOnXHref, shareRemix } from '../../lib/remix/share'
import { useClipboard } from '../../lib/hooks/useClipboard'

type ShareState = { status: 'idle' } | { status: 'sharing' } | { status: 'shared'; url: string } | { status: 'failed'; message: string }

/** Header button plus the strip that shows the link once shared. */
export function useShareRemix() {
    const own = useSyncExternalStore(remix.subscribe, remix.own)
    const [state, setState] = useState<ShareState>({ status: 'idle' })
    const [copy, copied] = useClipboard()
    const empty = !own.css.trim() && Object.keys(own.slots).length === 0

    async function share() {
        setState({ status: 'sharing' })
        try {
            const { url } = await shareRemix(own)
            setState({ status: 'shared', url })
            void copy(url)
        } catch (failure) {
            setState({ status: 'failed', message: failure instanceof Error ? failure.message : String(failure) })
        }
    }

    const button = (
        <button
            type="button"
            onClick={() => void share()}
            disabled={empty || state.status === 'sharing'}
            className="ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs hover:bg-neutral-100 disabled:opacity-40"
            title={empty ? 'Remix the page first' : 'Get a link to your remix'}
        >
            <Share2 className="size-3" aria-hidden /> {state.status === 'sharing' ? 'Sharing…' : 'Share'}
        </button>
    )

    const strip =
        state.status === 'shared' ? (
            <div className="flex items-center gap-2 border-b-2 border-neutral-900 bg-neutral-50 px-3 py-1.5 text-xs">
                <a href={state.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate font-mono underline">
                    {state.url.replace(/^https?:\/\//, '')}
                </a>
                <button type="button" onClick={() => void copy(state.url)} className="inline-flex items-center gap-1 rounded px-1 hover:bg-neutral-200">
                    {copied ? <Check className="size-3" aria-hidden /> : <Copy className="size-3" aria-hidden />} {copied ? 'Copied' : 'Copy'}
                </button>
                <a
                    href={postOnXHref(state.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded bg-neutral-900 px-2 py-0.5 text-white"
                >
                    Post on X
                </a>
            </div>
        ) : state.status === 'failed' ? (
            <p className="border-b-2 border-neutral-900 px-3 py-1.5 text-xs text-red-600">{state.message}</p>
        ) : null

    return { button, strip }
}
