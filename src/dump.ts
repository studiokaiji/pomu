// `pomu dump`: the active sessions as plain text, to check what pomu reads before there's a screen.

import { truncate, widthOf } from "tui"
import { elapsedOf, type AgentStatus, type AgentView } from "./log/agent.ts"
import type { SessionView } from "./log/sessions.ts"
import { toolLabel } from "./log/tools.ts"

const GLYPH: Record<AgentStatus, string> = { running: "●", thinking: "◌", waiting: "?", done: "✓" }
const COLOR: Record<AgentStatus, number> = { running: 32, thinking: 33, waiting: 35, done: 34 }

function pad(text: string, width: number): string {
  const cut = truncate(text, width)
  return cut + " ".repeat(Math.max(0, width - widthOf(cut)))
}

export function clock(ms: number): string {
  const total = Math.floor(ms / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = String(Math.floor((total % 3600) / 60)).padStart(2, "0")
  const seconds = String(total % 60).padStart(2, "0")
  return hours > 0 ? `${hours}:${minutes}:${seconds}` : `${minutes}:${seconds}`
}

function activity(agent: AgentView): [string, string] {
  if (agent.current) return [toolLabel(agent.current.name), agent.current.detail]
  if (agent.status === "thinking") return ["", "thinking"]
  if (agent.status === "waiting") return ["", agent.kind === "main" ? "waiting for you" : "waiting"]
  return ["", "done"]
}

function row(agent: AgentView, branch: string, now: number, color: boolean): string {
  const glyph = color ? `\x1b[${COLOR[agent.status]}m${GLYPH[agent.status]}\x1b[0m` : GLYPH[agent.status]
  const [tool, detail] = activity(agent)
  const name = agent.kind === "main" ? "main" : agent.type || agent.name
  return [
    `  ${branch}${glyph}`,
    pad(name, 16 - widthOf(branch)),
    pad(tool, 14),
    pad(detail, 34),
    clock(elapsedOf(agent, now)).padStart(8),
    String(agent.toolCount).padStart(5),
  ].join(" ")
}

export function formatSessions(sessions: SessionView[], now: number, color = false): string {
  const agents = sessions.reduce((sum, session) => sum + 1 + session.subagents.length, 0)
  const lines = [`pomu · ${sessions.length} session${sessions.length === 1 ? "" : "s"} · ${agents} agent${agents === 1 ? "" : "s"}`]
  if (sessions.length === 0) lines.push("", "  No active sessions.")
  for (const session of sessions) {
    const project = session.project && session.project !== session.title ? `  ${session.project}` : ""
    lines.push("", `▾ ${session.title}${color ? `\x1b[2m${project}\x1b[0m` : project}`)
    lines.push(row(session.main, "", now, color))
    session.subagents.forEach((sub, index) => {
      const branch = index === session.subagents.length - 1 ? "└ " : "├ "
      lines.push(row(sub, branch, now, color))
    })
  }
  return lines.join("\n")
}
