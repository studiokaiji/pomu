// Follows one agent's log, event by event, and says what it's doing now.

import type { LogEvent } from "./record.ts"
import { isWaitingTool } from "./tools.ts"

export type AgentKind = "main" | "sub"

/**
 * - `running`: a tool is running
 * - `thinking`: the model is working between tools
 * - `waiting`: a main agent's turn is over, or it asked the person something
 * - `done`: a sub-agent finished
 */
export type AgentStatus = "running" | "thinking" | "waiting" | "done"

export interface ToolCall {
  id: string
  name: string
  detail: string
  startedAt: number
  endedAt?: number
  isError?: boolean
}

export interface AgentView {
  id: string
  kind: AgentKind
  name: string
  /** A sub-agent's type, such as `Explore`; empty for a main agent. */
  type: string
  status: AgentStatus
  /** When it last changed status. */
  since: number
  /** The tool it's in now, the newest when several run at once. */
  current: ToolCall | null
  /** Finished tool calls, newest last. */
  recent: ToolCall[]
  toolCount: number
  /** When it started: its first event. */
  startedAt: number
  /** When its current turn started (main) — its whole run (sub). */
  turnStartedAt: number
  /** When it last did anything. */
  lastAt: number
}

const RECENT = 30

export function createAgentTracker(id: string, kind: AgentKind) {
  const pending = new Map<string, ToolCall>()
  const recent: ToolCall[] = []
  let status: AgentStatus = kind === "main" ? "waiting" : "thinking"
  let since = 0
  let toolCount = 0
  let startedAt = 0
  let turnStartedAt = 0
  let lastAt = 0

  function set(next: AgentStatus, at: number) {
    if (next !== status) since = at
    status = next
  }

  function afterTools(at: number) {
    if (pending.size === 0) {
      set("thinking", at)
      return
    }
    const names = [...pending.values()].map((call) => call.name)
    set(names.some(isWaitingTool) ? "waiting" : "running", at)
  }

  function endTurn(at: number) {
    if (pending.size > 0) return
    set(kind === "main" ? "waiting" : "done", at)
  }

  return {
    apply(event: LogEvent) {
      const at = "at" in event ? event.at : 0
      if (at) {
        if (!startedAt) {
          startedAt = at
          turnStartedAt = at
          since = at
        }
        lastAt = Math.max(lastAt, at)
      }
      switch (event.kind) {
        case "prompt":
          pending.clear()
          turnStartedAt = at
          set("thinking", at)
          break
        case "interrupt":
          pending.clear()
          set(kind === "main" ? "waiting" : "done", at)
          break
        case "tool-start":
          pending.set(event.id, {
            id: event.id,
            name: event.name,
            detail: event.detail,
            startedAt: at,
          })
          toolCount++
          afterTools(at)
          break
        case "tool-end": {
          const call = pending.get(event.id)
          if (!call) break
          pending.delete(event.id)
          recent.push({ ...call, endedAt: at, isError: event.isError })
          if (recent.length > RECENT) recent.shift()
          afterTools(at)
          break
        }
        case "assistant":
          if (event.endTurn) endTurn(at)
          else if (pending.size === 0) set("thinking", at)
          break
        case "turn-end":
          endTurn(at)
          break
      }
    },
    /** Marks a sub-agent done, as its meta file says. */
    finish() {
      pending.clear()
      set("done", lastAt)
    },
    view(name: string, type = ""): AgentView {
      const calls = [...pending.values()]
      return {
        id,
        kind,
        name,
        type,
        status,
        since,
        current: calls[calls.length - 1] ?? null,
        recent: [...recent],
        toolCount,
        startedAt,
        turnStartedAt,
        lastAt,
      }
    },
  }
}

export type AgentTracker = ReturnType<typeof createAgentTracker>

/**
 * The time a row shows: how long the current turn has run (main) or the agent has run (sub), how
 * long a main agent has waited, or how long a finished sub-agent took.
 */
export function elapsedOf(agent: AgentView, now: number): number {
  switch (agent.status) {
    case "done":
      return Math.max(0, agent.since - agent.startedAt)
    case "waiting":
      return agent.kind === "main" ? Math.max(0, now - agent.since) : Math.max(0, now - agent.turnStartedAt)
    default:
      return Math.max(0, now - (agent.kind === "main" ? agent.turnStartedAt : agent.startedAt))
  }
}
