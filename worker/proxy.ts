/**
 * Proxies the remix agent's model requests, adding the API key so it never
 * reaches the page. The page controls the request body, so every check that
 * matters lives here.
 */
import { currentUser } from './auth'
import { isCrossOrigin, type Env } from './env'

/** Keep in step with MODEL in src/lib/remix/agent.ts. */
const MODEL = 'claude-haiku-5-5'
const MAX_TOKENS = 4096
const MAX_BODY_BYTES = 400_000
const FORWARDED_HEADERS = ['anthropic-version', 'anthropic-beta', 'accept', 'content-type']

function refuse(status: number, message: string) {
    return Response.json({ type: 'error', error: { type: 'proxy_refused', message } }, { status })
}

export async function proxyMessages(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST') return refuse(405, 'POST only')

    // Only pages served from this host may use the key.
    if (isCrossOrigin(request)) return refuse(403, 'Cross-origin request refused')

    // Only signed-in X accounts, each with its own rate limit.
    const user = await currentUser(request, env)
    if (!user) return refuse(401, 'Sign in with X to remix')
    const { success } = await env.RATE_LIMITER.limit({ key: `x:${user.id}` })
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
    // 401 to the page means "sign in again", so a rejected server key becomes 403:
    // not mistaken for signing out, and not retried like a 5xx would be.
    const status = upstream.status === 401 ? 403 : upstream.status
    return new Response(upstream.body, {
        status,
        headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' },
    })
}
