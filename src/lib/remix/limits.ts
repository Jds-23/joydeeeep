/** Shared by the page and the Worker (worker/share.ts), so no DOM here. */

export const SLOTS = {
    'header': 'Below the top navigation bar, on every page.',
    'home-intro': 'Under the "Hello there" intro on the home page, in the left column.',
    'home-experiments': 'Above the experiment cards on the home page, in the right column.',
    'footer': 'At the bottom of every page.',
} as const

export type SlotName = keyof typeof SLOTS

export const MAX_CSS_BYTES = 50_000
export const MAX_SLOT_BYTES = 20_000

export function isSlot(name: string): name is SlotName {
    return Object.prototype.hasOwnProperty.call(SLOTS, name)
}
