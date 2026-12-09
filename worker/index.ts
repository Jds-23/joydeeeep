/**
 * Serves the built site and proxies the remix agent's model requests, adding
 * the API key so it never reaches the page. The page controls the request
 * body, so every check that matters lives here.
 */

interface Env {
    ASSETS: { fetch(request: Request): Promise<Response> }
    ANTHROPIC_API_KEY: string
    RATE_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> }
}

/** Keep in step with MODEL in src/lib/remix/agent.ts. */
const MODEL = 'claude-haiku-5-5'
const MAX_TOKENS = 4096
const MAX_BODY_BYTES = 400_000
const FORWARDED_HEADERS = ['anthropic-version', 'anthropic-beta', 'accept', 'content-type']

function refuse(status: number, message: string) {
    return Response.json({ type: 'error', error: { type: 'proxy_refused', message } }, { status })
}

async function proxyMessages(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST') return refuse(405, 'POST only')

    // Only pages served from this host may use the key.
    const origin = request.headers.get('origin')
    if (origin && new URL(origin).host !== new URL(request.url).host) return refuse(403, 'Cross-origin request refused')

    const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
    const { success } = await env.RATE_LIMITER.limit({ key: ip })
    if (!success) return refuse(429, 'Too many requests, slow down a little')

    const length = Number(request.headers.get('content-length') ?? 0)
    if (length > MAX_BODY_BYTES) return refuse(413, 'Request too large')
    const text = await request.text()
    if (text.length > MAX_BODY_BYTES) return refuse(413, 'Request too large')

    let body: Record<string, unknown>
    try {
        body = JSON.parse(text)
    } catch {
        return refuse(400, 'Invalid JSON')
    }
    if (body.model !== MODEL) return refuse(400, `Only ${MODEL} is served`)
    if (typeof body.max_tokens !== 'number' || body.max_tokens > MAX_TOKENS) body.max_tokens = MAX_TOKENS
    // Server-side tools (web search, code execution) cost extra and are not needed.
    if (Array.isArray(body.tools))
        body.tools = body.tools.filter(tool => !(tool && typeof tool === 'object' && 'type' in tool && tool.type !== 'custom'))
    delete body.mcp_servers
    delete body.container

    const headers = new Headers({ 'x-api-key': env.ANTHROPIC_API_KEY })
    for (const name of FORWARDED_HEADERS) {
        const value = request.headers.get(name)
        if (value) headers.set(name, value)
    }
    if (!headers.has('anthropic-version')) headers.set('anthropic-version', '2023-06-01')
    headers.set('content-type', 'application/json')

    const upstream = await fetch('https://api.anthropic.com/v1/messages', {
        body: JSON.stringify(body),
        headers,
        method: 'POST',
        // Workers refuses 'error' without a compat flag; 'manual' never follows either
        redirect: 'manual',
        signal: request.signal,
    })
    // Stream the reply back without provider headers such as request IDs or org info.
    return new Response(upstream.body, {
        status: upstream.status,
        headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' },
    })
}

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        const { pathname } = new URL(request.url)
        if (pathname === '/api/claude/v1/messages') return proxyMessages(request, env)
        if (pathname.startsWith('/api/')) return refuse(404, 'Not found')
        return env.ASSETS.fetch(request)
    },
}
