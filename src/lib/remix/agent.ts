import { AgentRuntime, Contracts } from 'nanocode-ts'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import wasmUrl from 'nanocode-ts/nanocode_wasm.wasm?url'
import { SLOTS } from './store'
import { callTool, toolDefinitions } from './tools'

/** The only model the Worker proxy accepts; keep in step with worker/index.ts. */
export const MODEL = 'claude-haiku-5-5'
const SCOPE = 'page'

export type RemixEvent =
    | { type: 'delta'; request_id: string; text: string }
    | { type: 'tool'; request_id: string; tool: string }
    | { type: 'tool_result'; request_id: string; tool: string; ok: boolean }
    | { type: 'done'; request_id: string; status: string }
    | { type: 'error'; request_id: string | null; message: string }
    /** The proxy answered 401: the X session expired or was signed out. */
    | { type: 'signed_out' }

const instructions = `You remix Joydeep's personal website for the visitor talking to you. The changes show only in this visitor's browser and are saved there; nobody else sees them.

You can change the page in two ways:
- set_css replaces the visitor stylesheet. It loads after the site's Tailwind CSS.
- set_slot puts HTML in a named slot. Slots:
${Object.entries(SLOTS).map(([name, where]) => `  - ${name}: ${where}`).join('\n')}

Always call read_page first to see the current page, selectors and existing remix, then make the change. Keep earlier rules unless the visitor asks to drop them: set_css replaces the whole sheet. Keep text readable (contrast, size) and keep the nav, links and command palette usable. Stay on this site's own content; do not invent facts about Joydeep. Refuse to add anything deceptive, hateful or that asks for personal data. After changing the page, reply in one or two short sentences saying what you changed.`

type Logged = {
    source?: string
    type?: string
    status?: string
    event?: { type?: string; payload?: Record<string, unknown> }
}

type Listener = (event: RemixEvent) => void

class RemixAgent {
    private runtime: Promise<AgentRuntime.AgentRuntime> | undefined
    private listeners = new Set<Listener>()
    private driving = false

    subscribe(listener: Listener) {
        this.listeners.add(listener)
        return () => void this.listeners.delete(listener)
    }

    private emit(event: RemixEvent) {
        this.listeners.forEach(listener => listener(event))
    }

    private render(entry: Contracts.LoggedEvent) {
        const request_id = entry.request_id ?? ''
        const logged = entry.event as Logged
        if (logged.type === 'result') {
            this.emit({ type: 'done', request_id, status: String(logged.status ?? 'completed') })
            return
        }
        if (logged.source !== 'agent' || !logged.event) return
        const { type, payload = {} } = logged.event
        if (type === 'assistant.delta') this.emit({ type: 'delta', request_id, text: String(payload.text ?? '') })
        else if (type === 'tool.call') this.emit({ type: 'tool', request_id, tool: String(payload.tool ?? '') })
        else if (type === 'tool.result')
            this.emit({ type: 'tool_result', request_id, tool: String(payload.tool ?? ''), ok: payload.status !== 'failed' })
    }

    /** Loads both WebAssembly modules and opens the session on first use. */
    private open(): Promise<AgentRuntime.AgentRuntime> {
        this.runtime ??= (async () => {
            const [module, sqlite3] = await Promise.all([
                WebAssembly.compileStreaming(fetch(wasmUrl)),
                sqlite3InitModule(),
            ])
            // Lives as long as the page; the remix itself is in localStorage.
            const database = new sqlite3.oo1.DB(':memory:', 'c')
            const sql: Contracts.SqlHost = {
                transaction(_kind, _operation, statements) {
                    database.exec('BEGIN IMMEDIATE')
                    try {
                        const rows = statements.map(
                            ([query, ...bind]) =>
                                database.exec({
                                    bind: bind as never,
                                    returnValue: 'resultRows',
                                    rowMode: 'array',
                                    sql: query,
                                }) as Contracts.SqlValue[][],
                        )
                        database.exec('COMMIT')
                        return rows
                    } catch (error) {
                        database.exec('ROLLBACK')
                        throw error
                    }
                },
            }

            const runtime = await AgentRuntime.instantiate(module, sql, {
                published: events => events.forEach(event => this.render(event)),
            })
            await runtime.open(
                {
                    endpoint: `${location.origin}/api/claude/v1/messages`,
                    event_coalesce_ms: 50,
                    instructions,
                    max_tokens: 4096,
                    model: MODEL,
                    provider: 'claude',
                    scope: SCOPE,
                    session_id: Contracts.sessionUuid(),
                    subagents: false,
                    subscription: false,
                    thinking: 'low',
                    tools: toolDefinitions,
                    web_search: false,
                    workspace_tools: 'none',
                },
                {
                    // The Worker adds the API key, so the request goes out as is.
                    // The session cookie goes along; the Worker checks it.
                    dispatch: async (request, signal) => {
                        const response = await fetch(request.endpoint, {
                            body: request.body as Uint8Array<ArrayBuffer>,
                            credentials: 'same-origin',
                            headers: request.headers,
                            method: 'POST',
                            redirect: 'error',
                            signal,
                        })
                        if (response.status === 401) this.emit({ type: 'signed_out' })
                        return response
                    },
                    tools: { call: (name, input) => callTool(name, input) },
                },
            )
            addEventListener('pagehide', () => void runtime.dispose(), { once: true })
            return runtime
        })()
        this.runtime.catch(() => (this.runtime = undefined))
        return this.runtime
    }

    /** Warms both modules, e.g. when the panel opens. */
    preload() {
        void this.open().catch(error => this.emit({ type: 'error', request_id: null, message: describe(error) }))
    }

    async send(prompt: string): Promise<string> {
        const runtime = await this.open()
        const request_id = crypto.randomUUID()
        const submitted = await runtime.submit(SCOPE, { metadata: {}, prompt, request_id })
        if (submitted.submitted === 'too_large') throw new Error('That message is too long.')
        void this.drive(runtime)
        return request_id
    }

    private async drive(runtime: AgentRuntime.AgentRuntime) {
        if (this.driving) return
        this.driving = true
        try {
            for (;;) {
                const next = (await runtime.pending(SCOPE))[0]
                if (!next) return
                const driven = await runtime.drive(next.report.request_id)
                if (driven.retry) {
                    this.runtime = undefined
                    throw new Error('The session stopped. Reload the page to start again.')
                }
                if (driven.waiting) await new Promise(resolve => setTimeout(resolve, 1000))
            }
        } catch (error) {
            this.emit({ type: 'error', request_id: null, message: describe(error) })
        } finally {
            this.driving = false
        }
    }
}

function describe(error: unknown) {
    return error instanceof Error ? error.message : String(error)
}

export const remixAgent = new RemixAgent()
