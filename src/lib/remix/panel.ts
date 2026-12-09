import { useSyncExternalStore } from 'react'

let open = false
const listeners = new Set<() => void>()

/** Open state of the remix panel, so the command palette can open it. */
export const remixPanel = {
    set(next: boolean) {
        open = next
        listeners.forEach(listener => listener())
    },
    toggle: () => remixPanel.set(!open),
    subscribe(listener: () => void) {
        listeners.add(listener)
        return () => void listeners.delete(listener)
    },
}

export function useRemixPanelOpen() {
    return useSyncExternalStore(remixPanel.subscribe, () => open)
}
