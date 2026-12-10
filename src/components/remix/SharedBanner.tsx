import { useSyncExternalStore } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { remix } from '../../lib/remix/store'
import { shotMode } from '../../lib/remix/shot'

/** Shown while a visitor previews someone else's shared remix. */
export function SharedBanner() {
    const preview = useSyncExternalStore(remix.subscribe, remix.preview)
    const navigate = useNavigate()
    if (!preview || shotMode) return null

    const leave = (keep: boolean) => {
        if (keep) remix.keepPreview()
        else remix.endPreview()
        if (location.pathname.startsWith('/s/')) void navigate({ to: '/' })
    }

    return (
        <div data-remix-panel className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b-2 border-neutral-900 bg-yellow-100 px-3 py-1.5 text-sm text-neutral-900">
            {preview.by.avatar && <img src={preview.by.avatar} alt="" className="size-5 rounded-full border border-neutral-900" referrerPolicy="no-referrer" />}
            <span>
                Viewing{' '}
                <a href={`https://x.com/${preview.by.username}`} target="_blank" rel="noopener noreferrer" className="font-bold underline">
                    @{preview.by.username}
                </a>
                's remix of this site
            </span>
            <span className="ml-auto flex gap-2">
                <button type="button" onClick={() => leave(true)} className="rounded border-2 border-neutral-900 bg-white px-2 py-0.5 hover:bg-neutral-100">
                    Keep it
                </button>
                <button type="button" onClick={() => leave(false)} className="rounded px-2 py-0.5 underline hover:bg-yellow-200">
                    Back to original
                </button>
            </span>
        </div>
    )
}
