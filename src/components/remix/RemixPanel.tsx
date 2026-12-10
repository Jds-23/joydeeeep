import { useEffect, useRef, useState } from 'react'
import { RotateCcw, Sparkles, X } from 'lucide-react'
import { remixAgent, type RemixEvent } from '../../lib/remix/agent'
import { remix } from '../../lib/remix/store'
import { remixPanel } from '../../lib/remix/panel'
import { useQueryClient } from '@tanstack/react-query'
import { expireSession } from '../../lib/auth/session'
import { useShareRemix } from './ShareRemix'

interface Turn {
    id: string
    prompt: string
    reply: string
    tools: string[]
    status: 'running' | 'done' | 'failed'
}

const suggestions = ['Dark mode with neon accents', 'Make it look like a 90s GeoCities page', 'Add a guestbook-style banner to the header']

export default function RemixPanel() {
    const [turns, setTurns] = useState<Turn[]>([])
    const [prompt, setPrompt] = useState('')
    const [error, setError] = useState<string | null>(null)
    const log = useRef<HTMLDivElement>(null)
    const running = turns.some(turn => turn.status === 'running')
    const queryClient = useQueryClient()
    const share = useShareRemix()

    useEffect(() => {
        remixAgent.preload()
        return remixAgent.subscribe((event: RemixEvent) => {
            if (event.type === 'signed_out') {
                // The launcher swaps this panel for the sign-in prompt.
                expireSession(queryClient)
                return
            }
            if (event.type === 'error') {
                setError(event.message)
                setTurns(all => all.map(turn => (turn.status === 'running' ? { ...turn, status: 'failed' } : turn)))
                return
            }
            setTurns(all =>
                all.map(turn => {
                    if (turn.id !== event.request_id) return turn
                    switch (event.type) {
                        case 'delta':
                            return { ...turn, reply: turn.reply + event.text }
                        case 'tool':
                            return { ...turn, tools: [...turn.tools, event.tool] }
                        case 'tool_result':
                            return event.ok ? turn : { ...turn, tools: [...turn.tools, `${event.tool} failed`] }
                        case 'done':
                            return { ...turn, status: event.status === 'completed' ? 'done' : 'failed' }
                    }
                }),
            )
        })
    }, [queryClient])

    useEffect(() => {
        log.current?.scrollTo({ top: log.current.scrollHeight })
    }, [turns])

    async function submit(text: string) {
        const trimmed = text.trim()
        if (!trimmed || running) return
        setPrompt('')
        setError(null)
        const pending = `pending-${Date.now()}`
        setTurns(all => [...all, { id: pending, prompt: trimmed, reply: '', tools: [], status: 'running' }])
        try {
            const id = await remixAgent.send(trimmed)
            setTurns(all => all.map(turn => (turn.id === pending ? { ...turn, id } : turn)))
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : String(failure))
            setTurns(all => all.map(turn => (turn.id === pending ? { ...turn, status: 'failed' } : turn)))
        }
    }

    return (
        <div
            data-remix-panel
            className="fixed bottom-4 right-4 z-50 flex max-h-[70vh] w-[min(24rem,calc(100vw-2rem))] flex-col rounded-md border-2 border-neutral-900 bg-white text-neutral-900 shadow-[4px_4px_0_0_#171717]"
        >
            <div className="flex items-center gap-2 border-b-2 border-neutral-900 px-3 py-2">
                <Sparkles className="size-4" aria-hidden />
                <span className="text-sm font-bold">Remix this site</span>
                {share.button}
                <button
                    type="button"
                    onClick={() => remix.reset()}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs hover:bg-neutral-100"
                    title="Remove all your changes"
                >
                    <RotateCcw className="size-3" aria-hidden /> Reset
                </button>
                <button type="button" onClick={() => remixPanel.set(false)} className="rounded p-0.5 hover:bg-neutral-100" aria-label="Close remix panel">
                    <X className="size-4" aria-hidden />
                </button>
            </div>
            {share.strip}

            <div ref={log} className="flex-1 space-y-3 overflow-y-auto px-3 py-2 text-sm">
                {turns.length === 0 && (
                    <div className="space-y-2">
                        <p>Ask an agent to restyle or add to this page. Changes stay in your browser until you share them.</p>
                        <div className="flex flex-wrap gap-1.5">
                            {suggestions.map(suggestion => (
                                <button
                                    key={suggestion}
                                    type="button"
                                    onClick={() => void submit(suggestion)}
                                    className="rounded border border-neutral-400 px-2 py-0.5 text-xs hover:bg-neutral-100"
                                >
                                    {suggestion}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
                {turns.map(turn => (
                    <div key={turn.id} className="space-y-1">
                        <p className="font-bold">❯ {turn.prompt}</p>
                        {turn.tools.length > 0 && <p className="font-mono text-xs text-neutral-500">{turn.tools.join(' · ')}</p>}
                        {turn.reply && <p className="whitespace-pre-wrap">{turn.reply}</p>}
                        {turn.status === 'running' && !turn.reply && <p className="text-neutral-500">Working…</p>}
                        {turn.status === 'failed' && <p className="text-red-600">This turn failed.</p>}
                    </div>
                ))}
                {error && <p className="text-red-600">{error}</p>}
            </div>

            <form
                className="flex gap-2 border-t-2 border-neutral-900 p-2"
                onSubmit={event => {
                    event.preventDefault()
                    void submit(prompt)
                }}
            >
                <input
                    value={prompt}
                    onChange={event => setPrompt(event.target.value)}
                    placeholder={running ? 'Working…' : 'Make the cards wobble'}
                    maxLength={2000}
                    disabled={running}
                    className="min-w-0 flex-1 rounded border-2 border-neutral-900 px-2 py-1 text-sm outline-none"
                    autoFocus
                />
                <button type="submit" disabled={running || !prompt.trim()} className="rounded bg-neutral-900 px-3 text-sm text-white disabled:opacity-40">
                    Send
                </button>
            </form>
            <p className="px-3 pb-2 text-[11px] text-neutral-500">
                Broke the page? Open <a href="?noremix" className="underline">?noremix</a> to view it without your changes.
            </p>
        </div>
    )
}
