import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LogOut } from 'lucide-react'
import { signInHref, signOut, takeAuthError, useSession } from '../../lib/auth/session'

function XLogo({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
    )
}

export function AccountButton() {
    const { data: user, isPending } = useSession()
    const queryClient = useQueryClient()
    const [error, setError] = useState(takeAuthError)

    if (isPending) return null

    if (!user)
        return (
            <span className="shrink-0 inline-flex items-center gap-2">
                {error && (
                    <button type="button" onClick={() => setError(null)} className="text-xs text-red-600" title="Dismiss">
                        {error}
                    </button>
                )}
                <a
                    href={signInHref()}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 text-sm border-2 border-neutral-900 rounded-md hover:bg-neutral-100"
                >
                    <XLogo className="size-3.5" />
                    <span className="hidden sm:inline">Sign in</span>
                </a>
            </span>
        )

    return (
        <span className="shrink-0 inline-flex items-center gap-1.5 text-sm" data-section="account">
            {user.avatar && <img src={user.avatar} alt="" className="size-6 rounded-full border border-neutral-900" referrerPolicy="no-referrer" />}
            <span className="hidden sm:inline">@{user.username}</span>
            <button
                type="button"
                onClick={() => void signOut(queryClient)}
                className="rounded p-1 hover:bg-neutral-100"
                aria-label="Sign out"
                title="Sign out"
            >
                <LogOut className="size-4" aria-hidden />
            </button>
        </span>
    )
}
