/**
 * Signed cookies: `base64url(json).base64url(hmac-sha256)`. The server keeps
 * no session store; a cookie is valid if its signature checks and it has not
 * expired.
 */

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function base64url(bytes: Uint8Array): string {
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64url(text: string): Uint8Array {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
    return Uint8Array.from(binary, char => char.charCodeAt(0))
}

const keys = new Map<string, Promise<CryptoKey>>()
function key(secret: string): Promise<CryptoKey> {
    let cached = keys.get(secret)
    if (!cached) {
        cached = crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
        keys.set(secret, cached)
    }
    return cached
}

export async function sign<T extends { exp: number }>(value: T, secret: string): Promise<string> {
    const body = base64url(encoder.encode(JSON.stringify(value)))
    const signature = await crypto.subtle.sign('HMAC', await key(secret), encoder.encode(body))
    return `${body}.${base64url(new Uint8Array(signature))}`
}

export async function verify<T extends { exp: number }>(token: string | undefined, secret: string): Promise<T | null> {
    if (!token) return null
    const [body, signature, extra] = token.split('.')
    if (!body || !signature || extra !== undefined) return null
    try {
        const valid = await crypto.subtle.verify('HMAC', await key(secret), fromBase64url(signature), encoder.encode(body))
        if (!valid) return null
        const value = JSON.parse(decoder.decode(fromBase64url(body))) as T
        return typeof value.exp === 'number' && value.exp > Date.now() / 1000 ? value : null
    } catch {
        return null
    }
}

export function readCookie(request: Request, name: string): string | undefined {
    for (const part of (request.headers.get('cookie') ?? '').split(';')) {
        const [k, ...v] = part.trim().split('=')
        if (k === name) return v.join('=')
    }
    return undefined
}

/** `__Host-` cookies must be Secure, Path=/ and have no Domain. */
export function setCookie(name: string, value: string, maxAge: number): string {
    return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`
}
