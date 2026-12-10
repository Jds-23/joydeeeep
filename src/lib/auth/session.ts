import { useQuery, type QueryClient } from '@tanstack/react-query'

export interface XUser {
    id: string
    username: string
    name: string
    avatar: string | null
}

const SESSION_KEY = ['auth', 'me'] as const

async function fetchSession(): Promise<XUser | null> {
    const response = await fetch('/auth/me', { credentials: 'same-origin' })
    if (response.status === 401) return null
    if (!response.ok) throw new Error(`Session check failed (${response.status})`)
    return (await response.json()) as XUser
}

/** The signed-in X account, or null. `undefined` while loading. */
export function useSession() {
    return useQuery({ queryKey: SESSION_KEY, queryFn: fetchSession, staleTime: 5 * 60_000, retry: false })
}

/** Full-page navigation: the Worker redirects to X and back to `path`. */
export function signInHref(path = location.pathname + location.search): string {
    return `/auth/x/login?return=${encodeURIComponent(path)}`
}

export function signIn() {
    location.assign(signInHref())
}

export async function signOut(queryClient: QueryClient) {
    await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' })
    queryClient.setQueryData(SESSION_KEY, null)
}

/** Marks the session as gone, e.g. after the proxy answers 401. */
export function expireSession(queryClient: QueryClient) {
    void queryClient.invalidateQueries({ queryKey: SESSION_KEY })
}

const authErrors: Record<string, string> = {
    denied: 'Sign-in was cancelled.',
    state: 'Sign-in expired or was tampered with. Try again.',
    token: 'X did not accept the sign-in. Try again.',
    profile: 'Could not read your X profile. Try again.',
    config: 'Sign-in is not set up on this site yet.',
}

/** Reads and removes `?auth_error=` left by a failed sign-in redirect. */
export function takeAuthError(): string | null {
    const url = new URL(location.href)
    const code = url.searchParams.get('auth_error')
    if (!code) return null
    url.searchParams.delete('auth_error')
    history.replaceState(history.state, '', url)
    return authErrors[code] ?? 'Sign-in failed. Try again.'
}
