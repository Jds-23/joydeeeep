import { useSyncExternalStore } from 'react'
import { remix, remixDisabled, type SlotName } from '../../lib/remix/store'

/** Renders the visitor's sanitized HTML for one slot, or nothing. */
export function RemixSlot({ name }: { name: SlotName }) {
    const html = useSyncExternalStore(remix.subscribe, () => remix.get().slots[name])
    if (!html || remixDisabled) return null
    // Sanitized with DOMPurify in the store, both on write and on load.
    return <div data-remix-slot={name} dangerouslySetInnerHTML={{ __html: html }} />
}
