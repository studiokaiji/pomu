// What the monitor shows, as plain data: sessions in a steady order, one row each for a session
// and its agents, which row is selected, and which agents just started waiting for the person.

import type { AgentStatus, AgentView } from "../log/agent.ts"
import type { SessionView } from "../log/sessions.ts"

export type Row =
  | { kind: "session"; session: SessionView }
  | { kind: "agent"; key: string; agent: AgentView; session: SessionView; branch: "" | "├ " | "└ " }

export function agentKey(session: SessionView, agent: AgentView): string {
  return `${session.id}/${agent.id}`
}

/**
 * Newest session first, by when it started rather than when it last changed, so rows don't
 * swap places every second while two sessions are busy.
 */
export function orderSessions(sessions: SessionView[]): SessionView[] {
  return [...sessions].sort((a, b) => b.main.startedAt - a.main.startedAt || a.id.localeCompare(b.id))
}

export function rowsOf(sessions: SessionView[]): Row[] {
  const rows: Row[] = []
  for (const session of sessions) {
    rows.push({ kind: "session", session })
    rows.push({ kind: "agent", key: agentKey(session, session.main), agent: session.main, session, branch: "" })
    session.subagents.forEach((agent, index) => {
      const branch = index === session.subagents.length - 1 ? "└ " : "├ "
      rows.push({ kind: "agent", key: agentKey(session, agent), agent, session, branch })
    })
  }
  return rows
}

export interface Selection {
  key: string | null
  /** The row it was last on, to land near it when that agent goes away. */
  index: number
}

/** Keeps the same agent selected as rows come and go, or the one nearest where it was. */
export function settleSelection(rows: Row[], selection: Selection): Selection {
  const found = rows.findIndex((row) => row.kind === "agent" && row.key === selection.key)
  if (found !== -1) return { key: selection.key, index: found }
  const agents = rows.flatMap((row, index) => (row.kind === "agent" ? [{ row, index }] : []))
  if (agents.length === 0) return { key: null, index: 0 }
  const nearest = agents.find(({ index }) => index >= selection.index) ?? agents[agents.length - 1]!
  return { key: nearest.row.kind === "agent" ? nearest.row.key : null, index: nearest.index }
}

/** Moves to the next or previous agent row, skipping session rows and stopping at the ends. */
export function moveSelection(rows: Row[], selection: Selection, step: number): Selection {
  const current = settleSelection(rows, selection)
  const agents = rows.flatMap((row, index) => (row.kind === "agent" ? [{ key: row.key, index }] : []))
  const at = agents.findIndex((item) => item.key === current.key)
  if (at === -1) return current
  const next = agents[Math.max(0, Math.min(agents.length - 1, at + step))]!
  return { key: next.key, index: next.index }
}

export type Statuses = Map<string, AgentStatus>

export function statusesOf(sessions: SessionView[]): Statuses {
  const statuses: Statuses = new Map()
  for (const session of sessions) {
    for (const agent of [session.main, ...session.subagents]) statuses.set(agentKey(session, agent), agent.status)
  }
  return statuses
}

/** How many agents seen before are waiting now and weren't then. */
export function newlyWaiting(before: Statuses, after: Statuses): number {
  let count = 0
  for (const [key, status] of after) {
    const previous = before.get(key)
    if (status === "waiting" && previous !== undefined && previous !== "waiting") count++
  }
  return count
}
