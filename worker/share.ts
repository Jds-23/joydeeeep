/**
 * Shared remixes: a signed-in visitor stores their remix under a short ID,
 * anyone can open /s/<id> to preview it, and links posted on X get a
 * screenshot card. The page sanitizes remixes when it loads them, so the
 * Worker only checks shape and size.
 */
import puppeteer from '@cloudflare/puppeteer'
import { MAX_CSS_BYTES, MAX_SLOT_BYTES, isSlot } from '../src/lib/remix/limits'
import { currentUser, type XUser } from './auth'
import { isCrossOrigin, type Env } from './env'

export interface SharedRemix {
    id: string
    css: string
    slots: Record<string, string>
    by: XUser
    created: number
}

const ID_ALPHABET = '0123456789abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ'
const ID_PATTERN = /^[0-9a-zA-Z]{8}$/
const MAX_BODY_BYTES = MAX_CSS_BYTES + 4 * MAX_SLOT_BYTES + 10_000
const CARD = { width: 1200, height: 630 }

const encoder = new TextEncoder()
const bytes = (text: string) => encoder.encode(text).length

function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
    return Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } })
}

function newId(): string {
    let id = ''
    for (const byte of crypto.getRandomValues(new Uint8Array(8))) id += ID_ALPHABET[byte % ID_ALPHABET.length]
    return id
}

async function contentHash(css: string, slots: Record<string, string>): Promise<string> {
    const canonical = JSON.stringify([css, Object.entries(slots).sort(([a], [b]) => a.localeCompare(b))])
    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(canonical))
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

/** Checks shape and size; returns the clean remix or an error message. */
function validate(body: unknown): { css: string; slots: Record<string, string> } | string {
    if (!body || typeof body !== 'object') return 'Expected a JSON object'
    const { css = '', slots = {} } = body as { css?: unknown; slots?: unknown }
    if (typeof css !== 'string') return 'css must be a string'
    if (bytes(css) > MAX_CSS_BYTES) return `css is over ${MAX_CSS_BYTES} bytes`
    if (!slots || typeof slots !== 'object' || Array.isArray(slots)) return 'slots must be an object'
    const clean: Record<string, string> = {}
    for (const [name, html] of Object.entries(slots)) {
        if (!isSlot(name)) return `Unknown slot ${name}`
        if (typeof html !== 'string') return `Slot ${name} must be a string`
        if (bytes(html) > MAX_SLOT_BYTES) return `Slot ${name} is over ${MAX_SLOT_BYTES} bytes`
        if (html.trim()) clean[name] = html
    }
    if (!css.trim() && Object.keys(clean).length === 0) return 'Nothing to share yet'
    return { css, slots: clean }
}

async function create(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (isCrossOrigin(request)) return json({ error: 'Cross-origin request refused' }, 403)
    const user = await currentUser(request, env)
    if (!user) return json({ error: 'Sign in with X to share' }, 401)
    const { success } = await env.RATE_LIMITER.limit({ key: `share:x:${user.id}` })
    if (!success) return json({ error: 'Too many shares, slow down a little' }, 429)

    const text = await request.text()
    if (bytes(text) > MAX_BODY_BYTES) return json({ error: 'Remix too large' }, 413)
    let body: unknown
    try {
        body = JSON.parse(text)
    } catch {
        return json({ error: 'Invalid JSON' }, 400)
    }
    const remix = validate(body)
    if (typeof remix === 'string') return json({ error: remix }, 400)

    // The same remix shared twice by the same person keeps one link and one card.
    const hashKey = `hash:${user.id}:${await contentHash(remix.css, remix.slots)}`
    const existing = await env.REMIXES.get(hashKey)
    const origin = new URL(request.url).origin
    if (existing && ID_PATTERN.test(existing)) return json({ id: existing, url: `${origin}/s/${existing}` })

    const id = newId()
    const shared: SharedRemix = { id, ...remix, by: user, created: Date.now() }
    await Promise.all([
        env.REMIXES.put(`remix:${id}`, JSON.stringify(shared)),
        env.REMIXES.put(hashKey, id),
        // Lists one account's shares, for takedowns.
        env.REMIXES.put(`user:${user.id}:${id}`, '', { metadata: { username: user.username, created: shared.created } }),
    ])
    ctx.waitUntil(renderCard(origin, id, env).catch(error => console.error('card render failed', id, error)))
    return json({ id, url: `${origin}/s/${id}` }, 201)
}

async function load(id: string, env: Env): Promise<SharedRemix | null> {
    if (!ID_PATTERN.test(id)) return null
    return env.REMIXES.get<SharedRemix>(`remix:${id}`, 'json')
}

/** Screenshots /s/<id> in shot mode (no banner or buttons) and stores the PNG. */
async function renderCard(origin: string, id: string, env: Env): Promise<ArrayBuffer> {
    const browser = await puppeteer.launch(env.BROWSER)
    try {
        const page = await browser.newPage()
        await page.setViewport(CARD)
        await page.goto(`${origin}/s/${id}?shot=1`, { waitUntil: 'load', timeout: 15_000 })
        await page.waitForSelector('html[data-remix-ready]', { timeout: 8_000 }).catch(() => undefined)
        const png = (await page.screenshot({ type: 'png' })) as Uint8Array
        const buffer = png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer
        await env.REMIXES.put(`card:${id}`, buffer)
        return buffer
    } finally {
        await browser.close()
    }
}

async function card(request: Request, env: Env, id: string): Promise<Response> {
    if (!ID_PATTERN.test(id)) return new Response('Not found', { status: 404 })
    let png = await env.REMIXES.get(`card:${id}`, 'arrayBuffer')
    // The card is normally made at share time; render now if that failed.
    if (!png && (await load(id, env))) png = await renderCard(new URL(request.url).origin, id, env).catch(() => null)
    if (!png) return new Response('Not found', { status: 404 })
    return new Response(png, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } })
}

function escapeAttr(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** The SPA page with preview-card tags and the remix inlined, so it shows without a second request. */
async function page(request: Request, env: Env, id: string): Promise<Response> {
    const url = new URL(request.url)
    const index = await env.ASSETS.fetch(new Request(`${url.origin}/`, { headers: request.headers }))
    const shared = await load(id, env)
    if (!shared) return index

    const title = `Joydeep's site, remixed by @${shared.by.username}`
    const description = 'Joydeep let visitors restyle his site with an AI agent. Open it to see this remix.'
    const image = `${url.origin}/s/${id}/card.png`
    const tags = [
        ['property', 'og:title', title],
        ['property', 'og:description', description],
        ['property', 'og:image', image],
        ['property', 'og:image:width', String(CARD.width)],
        ['property', 'og:image:height', String(CARD.height)],
        ['property', 'og:url', `${url.origin}/s/${id}`],
        ['property', 'og:type', 'website'],
        ['name', 'twitter:card', 'summary_large_image'],
        ['name', 'twitter:title', title],
        ['name', 'twitter:description', description],
        ['name', 'twitter:image', image],
    ]
        .map(([kind, name, content]) => `<meta ${kind}="${name}" content="${escapeAttr(content)}">`)
        .join('')
    // JSON inside <script> must not be able to close the tag.
    const data = JSON.stringify(shared).replace(/</g, '\\u003c')

    return new HTMLRewriter()
        .on('title', { element: element => void element.setInnerContent(title) })
        .on('head', { element: element => void element.append(tags, { html: true }) })
        .on('body', {
            element: element => void element.prepend(`<script type="application/json" id="shared-remix">${data}</script>`, { html: true }),
        })
        .transform(new Response(index.body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }))
}

export async function handleShare(request: Request, env: Env, ctx: ExecutionContext, pathname: string): Promise<Response> {
    if (pathname === '/api/remix' && request.method === 'POST') return create(request, env, ctx)

    const api = pathname.match(/^\/api\/remix\/([^/]+)$/)
    if (api && request.method === 'GET') {
        const shared = await load(api[1], env)
        return shared ? json(shared, 200, { 'cache-control': 'public, max-age=300' }) : json({ error: 'not_found' }, 404)
    }

    const cardMatch = pathname.match(/^\/s\/([^/]+)\/card\.png$/)
    if (cardMatch) return card(request, env, cardMatch[1])

    const pageMatch = pathname.match(/^\/s\/([^/]+)\/?$/)
    if (pageMatch) return page(request, env, pageMatch[1])

    return json({ error: 'not_found' }, 404)
}
