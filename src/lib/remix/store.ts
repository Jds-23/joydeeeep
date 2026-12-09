import DOMPurify from 'dompurify'

/** A visitor's remix of the site, kept only in their own browser. */
export interface RemixState {
    css: string
    slots: Record<string, string>
}

export const SLOTS = {
    'header': 'Below the top navigation bar, on every page.',
    'home-intro': 'Under the "Hello there" intro on the home page, in the left column.',
    'home-experiments': 'Above the experiment cards on the home page, in the right column.',
    'footer': 'At the bottom of every page.',
} as const

export type SlotName = keyof typeof SLOTS

export const MAX_CSS_BYTES = 50_000
export const MAX_SLOT_BYTES = 20_000

const STORAGE_KEY = 'remix:v1'
const STYLE_ID = 'visitor-css'
const empty: RemixState = { css: '', slots: {} }

/** `?noremix` shows the site without the visitor's changes, in case a remix breaks it. */
export const remixDisabled = new URLSearchParams(location.search).has('noremix')

const listeners = new Set<() => void>()

function load(): RemixState {
    try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (!raw) return empty
        const parsed = JSON.parse(raw) as Partial<RemixState>
        const slots: Record<string, string> = {}
        for (const [name, html] of Object.entries(parsed.slots ?? {})) {
            if (isSlot(name) && typeof html === 'string') slots[name] = sanitizeHtml(html)
        }
        return { css: sanitizeCss(String(parsed.css ?? '')), slots }
    } catch {
        return empty
    }
}

function commit(next: RemixState) {
    state = next
    try {
        if (!next.css && Object.keys(next.slots).length === 0) localStorage.removeItem(STORAGE_KEY)
        else localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
        // Storage full or disabled: the remix still applies for this visit.
    }
    applyCss()
    listeners.forEach(listener => listener())
}

export function isSlot(name: string): name is SlotName {
    return Object.prototype.hasOwnProperty.call(SLOTS, name)
}

/**
 * Removes anything in visitor CSS that would load from another origin, so a
 * remix cannot pull in remote stylesheets, fonts or tracking pixels.
 */
export function sanitizeCss(css: string): string {
    return css
        .replace(/<\/?style[^>]*>/gi, '')
        .replace(/@import[^;]*;?/gi, '')
        .replace(/url\(\s*(['"]?)(?!data:|\/(?!\/)|#)[^)]*\)/gi, 'none')
        .replace(/expression\s*\(/gi, '')
}

const FORBID_TAGS = ['script', 'style', 'iframe', 'frame', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'link', 'meta', 'base', 'svg', 'math']

DOMPurify.addHook('afterSanitizeAttributes', node => {
    // Images only from data: URLs or this site, so nothing phones home.
    for (const attribute of ['src', 'srcset', 'poster']) {
        const value = node.getAttribute(attribute)
        if (value && !/^(data:image\/|\/(?!\/))/i.test(value.trim())) node.removeAttribute(attribute)
    }
    if (node.tagName === 'A') {
        node.setAttribute('target', '_blank')
        node.setAttribute('rel', 'noopener noreferrer nofollow')
    }
})

export function sanitizeHtml(html: string): string {
    return DOMPurify.sanitize(html, {
        FORBID_TAGS,
        FORBID_ATTR: ['style', 'srcdoc', 'formaction'],
        ALLOW_DATA_ATTR: false,
    })
}

// After the sanitizers above exist, since loading runs them.
let state: RemixState = load()

function applyCss() {
    let style = document.getElementById(STYLE_ID)
    if (!style) {
        style = document.createElement('style')
        style.id = STYLE_ID
        // Last in <head>, so it wins ties against the site's own CSS.
        document.head.appendChild(style)
    }
    style.textContent = remixDisabled ? '' : state.css
}

export const remix = {
    get: () => state,
    subscribe(listener: () => void) {
        listeners.add(listener)
        return () => void listeners.delete(listener)
    },
    /** Applies the saved CSS. Call once at boot, before the first render. */
    boot: applyCss,
    setCss(css: string) {
        const clean = sanitizeCss(css)
        if (new Blob([clean]).size > MAX_CSS_BYTES) throw new Error(`CSS is over ${MAX_CSS_BYTES} bytes`)
        commit({ ...state, css: clean })
        return clean
    },
    setSlot(name: SlotName, html: string) {
        const clean = sanitizeHtml(html)
        if (new Blob([clean]).size > MAX_SLOT_BYTES) throw new Error(`HTML is over ${MAX_SLOT_BYTES} bytes`)
        const slots = { ...state.slots }
        if (clean.trim()) slots[name] = clean
        else delete slots[name]
        commit({ ...state, slots })
        return clean
    },
    reset() {
        commit(empty)
    },
}
