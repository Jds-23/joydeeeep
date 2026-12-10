import DOMPurify from 'dompurify'
import { MAX_CSS_BYTES, MAX_SLOT_BYTES, isSlot, type SlotName } from './limits'

export { SLOTS, MAX_CSS_BYTES, MAX_SLOT_BYTES, isSlot, type SlotName } from './limits'

/** A visitor's remix of the site, kept only in their own browser. */
export interface RemixState {
    css: string
    slots: Record<string, string>
}


/** The X account credited for a shared remix. */
export interface RemixAuthor {
    id: string
    username: string
    name: string
    avatar: string | null
}

/** Someone else's remix the visitor is looking at, kept apart from their own. */
export interface RemixPreview {
    id: string
    by: RemixAuthor
    state: RemixState
}


const STORAGE_KEY = 'remix:v1'
const PREVIEW_KEY = 'remix:preview'
const STYLE_ID = 'visitor-css'
const empty: RemixState = { css: '', slots: {} }

/** `?noremix` shows the site without the visitor's changes, in case a remix breaks it. */
export const remixDisabled = new URLSearchParams(location.search).has('noremix')

const listeners = new Set<() => void>()

/** Sanitizes a remix from storage or the network; never trust either. */
export function parseState(value: unknown): RemixState {
    const parsed = (value ?? {}) as Partial<RemixState>
    const slots: Record<string, string> = {}
    for (const [name, html] of Object.entries(parsed.slots ?? {})) {
        if (isSlot(name) && typeof html === 'string') slots[name] = sanitizeHtml(html)
    }
    return { css: sanitizeCss(String(parsed.css ?? '')), slots }
}

function load(): RemixState {
    try {
        const raw = localStorage.getItem(STORAGE_KEY)
        return raw ? parseState(JSON.parse(raw)) : empty
    } catch {
        return empty
    }
}

function loadPreview(): RemixPreview | null {
    try {
        const raw = sessionStorage.getItem(PREVIEW_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw) as RemixPreview
        return { id: String(parsed.id), by: parsed.by, state: parseState(parsed.state) }
    } catch {
        return null
    }
}

function savePreview(next: RemixPreview | null) {
    try {
        if (next) sessionStorage.setItem(PREVIEW_KEY, JSON.stringify(next))
        else sessionStorage.removeItem(PREVIEW_KEY)
    } catch {
        // Preview still works for this page.
    }
}

function notify() {
    applyCss()
    listeners.forEach(listener => listener())
}

function commit(next: RemixState) {
    state = next
    try {
        if (!next.css && Object.keys(next.slots).length === 0) localStorage.removeItem(STORAGE_KEY)
        else localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
        // Storage full or disabled: the remix still applies for this visit.
    }
    notify()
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
// Lasts for the tab, so a shared remix stays on while the viewer browses.
let preview: RemixPreview | null = loadPreview()

/** What the page shows: a previewed remix, else the visitor's own. */
const effective = () => preview?.state ?? state

/** Editing someone else's remix makes it the visitor's own first. */
function adoptPreview() {
    if (!preview) return
    const adopted = preview.state
    preview = null
    savePreview(null)
    state = adopted
}

function applyCss() {
    let style = document.getElementById(STYLE_ID)
    if (!style) {
        style = document.createElement('style')
        style.id = STYLE_ID
        // Last in <head>, so it wins ties against the site's own CSS.
        document.head.appendChild(style)
    }
    style.textContent = remixDisabled ? '' : effective().css
}

export const remix = {
    /** What the page shows right now. */
    get: effective,
    /** The visitor's own saved remix, ignoring any preview. */
    own: () => state,
    preview: () => preview,
    subscribe(listener: () => void) {
        listeners.add(listener)
        return () => void listeners.delete(listener)
    },
    /** Applies the saved CSS. Call once at boot, before the first render. */
    boot: applyCss,
    setCss(css: string) {
        const clean = sanitizeCss(css)
        if (new Blob([clean]).size > MAX_CSS_BYTES) throw new Error(`CSS is over ${MAX_CSS_BYTES} bytes`)
        adoptPreview()
        commit({ ...state, css: clean })
        return clean
    },
    setSlot(name: SlotName, html: string) {
        const clean = sanitizeHtml(html)
        if (new Blob([clean]).size > MAX_SLOT_BYTES) throw new Error(`HTML is over ${MAX_SLOT_BYTES} bytes`)
        adoptPreview()
        const slots = { ...state.slots }
        if (clean.trim()) slots[name] = clean
        else delete slots[name]
        commit({ ...state, slots })
        return clean
    },
    reset() {
        preview = null
        savePreview(null)
        commit(empty)
    },
    /** Shows a shared remix without touching the visitor's own. */
    startPreview(id: string, by: RemixAuthor, value: unknown) {
        if (preview?.id === id) return
        preview = { id, by, state: parseState(value) }
        savePreview(preview)
        notify()
    },
    /** Saves the previewed remix as the visitor's own. */
    keepPreview() {
        if (!preview) return
        adoptPreview()
        commit(state)
    },
    /** Back to the visitor's own remix (or the original site). */
    endPreview() {
        if (!preview) return
        preview = null
        savePreview(null)
        notify()
    },
}
