/** Serves the built site; only /api/*, /auth/* and /s/* run code (see wrangler.jsonc). */
import { handleAuth } from './auth'
import type { Env } from './env'
import { proxyMessages } from './proxy'
import { handleShare } from './share'

export default {
    async fetch(request, env, ctx): Promise<Response> {
        const { pathname } = new URL(request.url)
        if (pathname === '/api/claude/v1/messages') return proxyMessages(request, env)
        if (pathname.startsWith('/api/remix') || pathname.startsWith('/s/')) return handleShare(request, env, ctx, pathname)
        if (pathname.startsWith('/auth/')) return handleAuth(request, env, pathname)
        if (pathname.startsWith('/api/')) return Response.json({ error: 'not_found' }, { status: 404 })
        return env.ASSETS.fetch(request)
    },
} satisfies ExportedHandler<Env>
