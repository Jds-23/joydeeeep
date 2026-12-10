export interface Env {
    ASSETS: Fetcher
    ANTHROPIC_API_KEY: string
    X_CLIENT_ID: string
    X_CLIENT_SECRET: string
    /** Random string, at least 32 bytes; signs the session cookies. */
    SESSION_SECRET: string
    RATE_LIMITER: RateLimit
    /** Shared remixes and their preview cards. */
    REMIXES: KVNamespace
    /** Cloudflare Browser Run, for screenshot cards. */
    BROWSER: Fetcher
}

/** Requests from another site carry an Origin that does not match this host. */
export function isCrossOrigin(request: Request): boolean {
    const origin = request.headers.get('origin')
    return origin !== null && new URL(origin).host !== new URL(request.url).host
}
