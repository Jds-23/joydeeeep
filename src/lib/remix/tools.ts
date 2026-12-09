import type { Contracts } from 'nanocode-ts'
import { SLOTS, isSlot, remix, MAX_CSS_BYTES, MAX_SLOT_BYTES } from './store'

const slotNames = Object.keys(SLOTS)

export const toolDefinitions: Contracts.HostTool[] = [
    {
        name: 'read_page',
        description:
            'Read an outline of the page the visitor is looking at right now: elements with their tag, id, data-section and classes, the HTML slots, and the current visitor CSS and slot HTML. Call this before writing CSS so selectors match.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
    {
        name: 'set_css',
        description: `Replace the whole visitor stylesheet. Pass the complete CSS each time, including earlier rules you want to keep. At most ${MAX_CSS_BYTES} bytes. @import and url() to other sites are removed. Prefer [data-section="..."] and id selectors; use !important where Tailwind utility classes would win.`,
        parameters: {
            type: 'object',
            properties: { css: { type: 'string', description: 'The complete stylesheet.' } },
            required: ['css'],
            additionalProperties: false,
        },
    },
    {
        name: 'set_slot',
        description: `Replace the HTML in one slot. Pass an empty string to clear it. At most ${MAX_SLOT_BYTES} bytes. Scripts, style attributes, forms, iframes, svg and images from other sites are removed; style it with classes from set_css instead.`,
        parameters: {
            type: 'object',
            properties: {
                slot: { type: 'string', enum: slotNames },
                html: { type: 'string' },
            },
            required: ['slot', 'html'],
            additionalProperties: false,
        },
    },
    {
        name: 'reset',
        description: 'Remove every customization: the visitor CSS and all slot HTML.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
]

const OUTLINE_LIMIT = 12_000
const SKIP = new Set(['SCRIPT', 'STYLE', 'SVG', 'PATH', 'NOSCRIPT'])

/** A compact indented outline of the rendered app, without the remix panel. */
function outline(): string {
    const root = document.getElementById('root')
    if (!root) return ''
    const lines: string[] = []
    let size = 0
    const walk = (element: Element, depth: number) => {
        if (size > OUTLINE_LIMIT || SKIP.has(element.tagName.toUpperCase())) return
        if (element.closest('[data-remix-panel]')) return
        const parts = [element.tagName.toLowerCase()]
        if (element.id) parts.push(`#${element.id}`)
        const section = element.getAttribute('data-section')
        if (section) parts.push(`[data-section="${section}"]`)
        const slot = element.getAttribute('data-remix-slot')
        if (slot) parts.push(`[data-remix-slot="${slot}"]`)
        const classes = element.getAttribute('class')
        if (classes) parts.push(`.${classes.trim().split(/\s+/).slice(0, 8).join('.')}`)
        const text = [...element.childNodes]
            .filter(node => node.nodeType === Node.TEXT_NODE)
            .map(node => node.textContent?.trim())
            .filter(Boolean)
            .join(' ')
        if (text) parts.push(JSON.stringify(text.slice(0, 60)))
        const line = `${'  '.repeat(depth)}${parts.join(' ')}`
        lines.push(line)
        size += line.length
        for (const child of element.children) walk(child, depth + 1)
    }
    for (const child of root.children) walk(child, 0)
    if (size > OUTLINE_LIMIT) lines.push('… (outline truncated)')
    return lines.join('\n')
}

export async function callTool(name: string, input: unknown): Promise<unknown> {
    const args = (input ?? {}) as Record<string, unknown>
    switch (name) {
        case 'read_page': {
            const { css, slots } = remix.get()
            return {
                path: location.pathname,
                viewport: { width: innerWidth, height: innerHeight },
                slots: SLOTS,
                visitor_css: css,
                slot_html: slots,
                outline: outline(),
            }
        }
        case 'set_css': {
            const css = remix.setCss(String(args.css ?? ''))
            return { ok: true, bytes: css.length }
        }
        case 'set_slot': {
            const slot = String(args.slot ?? '')
            if (!isSlot(slot)) return { ok: false, error: `Unknown slot. Use one of: ${slotNames.join(', ')}` }
            const html = remix.setSlot(slot, String(args.html ?? ''))
            return { ok: true, html_after_sanitizing: html }
        }
        case 'reset':
            remix.reset()
            return { ok: true }
        default:
            return { ok: false, error: `Unknown tool ${name}` }
    }
}
