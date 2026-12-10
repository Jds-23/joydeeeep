import type { RemixAuthor } from './store'

export interface SharedRemix {
    id: string
    css: string
    slots: Record<string, string>
    by: RemixAuthor
    created: number
}

/** The Worker inlines the remix into /s/:id pages; Vite dev falls back to the API. */
export async function fetchShared(id: string): Promise<SharedRemix | null> {
    const inline = document.getElementById('shared-remix')
    if (inline?.textContent) {
        try {
            const data = JSON.parse(inline.textContent) as SharedRemix
            if (data.id === id) return data
        } catch {
            // Fall through to the API.
        }
    }
    const response = await fetch(`/api/remix/${encodeURIComponent(id)}`)
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`Could not load this remix (${response.status})`)
    return (await response.json()) as SharedRemix
}

export async function shareRemix(remix: { css: string; slots: Record<string, string> }): Promise<{ id: string; url: string }> {
    const response = await fetch('/api/remix', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(remix),
    })
    const body = (await response.json().catch(() => ({}))) as { id?: string; url?: string; error?: string }
    if (!response.ok || !body.id || !body.url) throw new Error(body.error ?? `Sharing failed (${response.status})`)
    return { id: body.id, url: body.url }
}

export function postOnXHref(url: string): string {
    const text = "I remixed @0xJoydeeeep's site with an AI agent"
    return `https://x.com/intent/post?${new URLSearchParams({ text, url })}`
}
