/**
 * Sign in with X: OAuth 2.0 authorization code flow with PKCE. The X access
 * token is used once to read the profile and then dropped; the session is a
 * signed cookie holding only the public profile.
 */
import { base64url, readCookie, setCookie, sign, verify } from './cookie'
import { isCrossOrigin, type Env } from './env'

export interface XUser {
    id: string
    username: string
    name: string
    avatar: string | null
}

type Session = XUser & { exp: number }
type OAuthState = { state: string; verifier: string; return_to: string; exp: number }

const AUTHORIZE_URL = 'https://x.com/i/oauth2/authorize'
const TOKEN_URL = 'https://api.x.com/2/oauth2/token'
const ME_URL = 'https://api.x.com/2/users/me?user.fields=profile_image_url'
const SCOPES = 'users.read tweet.read'
const SESSION_COOKIE = '__Host-sid'
const OAUTH_COOKIE = '__Host-x_oauth'
const SESSION_SECONDS = 30 * 24 * 60 * 60
const OAUTH_SECONDS = 10 * 60

const now = () => Math.floor(Date.now() / 1000)

function randomToken(bytes = 32): string {
    return base64url(crypto.getRandomValues(new Uint8Array(bytes)))
}

/** Only same-site paths, so the login cannot bounce visitors to another site. */
function safeReturn(value: string | null): string {
    return value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : '/'
}

function redirect(location: string, cookies: string[] = []): Response {
    const headers = new Headers({ location, 'cache-control': 'no-store' })
    for (const cookie of cookies) headers.append('set-cookie', cookie)
    return new Response(null, { status: 302, headers })
}

function failed(reason: string, cookies: string[] = []): Response {
    return redirect(`/?auth_error=${encodeURIComponent(reason)}`, cookies)
}

/** A short or missing secret would make sessions forgeable, so sign-in stays off. */
function configured(env: Env): boolean {
    return (env.SESSION_SECRET?.length ?? 0) >= 32 && Boolean(env.X_CLIENT_ID && env.X_CLIENT_SECRET)
}

export async function currentUser(request: Request, env: Env): Promise<XUser | null> {
    if (!configured(env)) return null
    const session = await verify<Session>(readCookie(request, SESSION_COOKIE), env.SESSION_SECRET)
    if (!session) return null
    return { id: session.id, username: session.username, name: session.name, avatar: session.avatar }
}

async function login(request: Request, env: Env): Promise<Response> {
    if (!configured(env)) return failed('config')
    const url = new URL(request.url)
    const state = randomToken()
    const verifier = randomToken(48)
    const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
    const cookie = await sign(
        { state, verifier, return_to: safeReturn(url.searchParams.get('return')), exp: now() + OAUTH_SECONDS } satisfies OAuthState,
        env.SESSION_SECRET,
    )
    const authorize = new URL(AUTHORIZE_URL)
    authorize.search = new URLSearchParams({
        response_type: 'code',
        client_id: env.X_CLIENT_ID,
        redirect_uri: `${url.origin}/auth/x/callback`,
        scope: SCOPES,
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
    })
        .toString()
        .replace(/\+/g, '%20')
    return redirect(authorize.toString(), [setCookie(OAUTH_COOKIE, cookie, OAUTH_SECONDS)])
}

async function callback(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const clearOAuth = setCookie(OAUTH_COOKIE, '', 0)
    if (!configured(env)) return failed('config', [clearOAuth])
    const pending = await verify<OAuthState>(readCookie(request, OAUTH_COOKIE), env.SESSION_SECRET)
    if (url.searchParams.get('error')) return failed('denied', [clearOAuth])
    const code = url.searchParams.get('code')
    if (!pending || !code || url.searchParams.get('state') !== pending.state) return failed('state', [clearOAuth])

    const token = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: {
            authorization: `Basic ${btoa(`${env.X_CLIENT_ID}:${env.X_CLIENT_SECRET}`)}`,
            'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: `${url.origin}/auth/x/callback`,
            code_verifier: pending.verifier,
        }),
    })
    if (!token.ok) return failed('token', [clearOAuth])
    const { access_token } = (await token.json()) as { access_token?: string }
    if (!access_token) return failed('token', [clearOAuth])

    const me = await fetch(ME_URL, { headers: { authorization: `Bearer ${access_token}` } })
    if (!me.ok) return failed('profile', [clearOAuth])
    const { data } = (await me.json()) as { data?: { id: string; username: string; name: string; profile_image_url?: string } }
    if (!data?.id) return failed('profile', [clearOAuth])

    const session = await sign(
        {
            id: data.id,
            username: data.username,
            name: data.name,
            avatar: data.profile_image_url ?? null,
            exp: now() + SESSION_SECONDS,
        } satisfies Session,
        env.SESSION_SECRET,
    )
    return redirect(pending.return_to, [clearOAuth, setCookie(SESSION_COOKIE, session, SESSION_SECONDS)])
}

function json(body: unknown, status = 200): Response {
    return Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
}

export async function handleAuth(request: Request, env: Env, pathname: string): Promise<Response> {
    if (pathname === '/auth/x/login' && request.method === 'GET') return login(request, env)
    if (pathname === '/auth/x/callback' && request.method === 'GET') return callback(request, env)
    if (pathname === '/auth/me' && request.method === 'GET') {
        const user = await currentUser(request, env)
        return user ? json(user) : json({ error: 'signed_out' }, 401)
    }
    if (pathname === '/auth/logout' && request.method === 'POST') {
        if (isCrossOrigin(request)) return json({ error: 'cross_origin' }, 403)
        return new Response(null, { status: 204, headers: { 'set-cookie': setCookie(SESSION_COOKIE, '', 0) } })
    }
    return json({ error: 'not_found' }, 404)
}
