// The monitor screen: every active session and its agents, updated every second. ↑↓ selects an
// agent, enter opens its recent tools below the list, and an agent that starts waiting for the
// person rings the bell.

import { drawBox, paint, runApp, text, truncate, widthOf, type Frame, type Key, type Rect, type StyleInput } from "tui"
import { clock, duration, timeOfDay } from "../format.ts"
import { messages, type Lang, type Messages } from "../i18n.ts"
import { elapsedOf, type AgentStatus, type AgentView, type ToolCall } from "../log/agent.ts"
import type { SessionView } from "../log/sessions.ts"
import { toolLabel } from "../log/tools.ts"
import {
  moveSelection,
  newlyWaiting,
  orderSessions,
  rowsOf,
  settleSelection,
  statusesOf,
  type Row,
  type Selection,
  type Statuses,
} from "./model.ts"

const SPINNER = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"
const SPIN_MS = 100

const GLYPH: Record<Exclude<AgentStatus, "running">, string> = { thinking: "◌", waiting: "?", done: "✓" }

const TONE: Record<AgentStatus, StyleInput> = {
  running: { fg: 2 },
  thinking: { fg: 3 },
  waiting: { fg: 5, bold: true },
  done: { fg: 4 },
}

const MUTED: StyleInput = { dim: true }
const SELECTED: StyleInput = { inverse: true }

export interface MonitorOptions {
  /** The active sessions now. */
  poll: () => SessionView[]
  lang: Lang
  now?: () => number
  /** Called when agents start waiting for the person. */
  bell?: () => void
  /** Called on `q`. */
  quit?: () => void
}

interface Columns {
  name: number
  tool: number
  elapsed: number
  count: number
}

/** Narrower screens drop the tool count, then the elapsed time, and squeeze the rest. */
function columnsFor(width: number): Columns {
  return {
    name: width >= 84 ? 24 : width >= 60 ? 18 : 12,
    tool: width >= 72 ? 12 : 9,
    elapsed: width >= 44 ? 9 : 0,
    count: width >= 64 ? 5 : 0,
  }
}

/** Writes `value` cut to `width` columns; returns the column after it. */
function put(frame: Frame, x: number, y: number, width: number, value: string, style: StyleInput): number {
  if (width <= 0) return x
  const cut = truncate(value, width)
  text(frame, x, y, cut, style)
  return x + widthOf(cut)
}

function putRight(frame: Frame, right: number, y: number, width: number, value: string, style: StyleInput) {
  if (width <= 0) return
  const cut = truncate(value, width)
  text(frame, right - widthOf(cut), y, cut, style)
}

function spinner(now: number): string {
  return SPINNER[Math.floor(now / SPIN_MS) % SPINNER.length]!
}

function glyphOf(agent: AgentView, now: number): string {
  return agent.status === "running" ? spinner(now) : GLYPH[agent.status]
}

function statusText(agent: AgentView, m: Messages): string {
  if (agent.status === "waiting") return agent.kind === "main" ? m.status.waiting : m.status.waitingSub
  return m.status[agent.status]
}

function nameOf(agent: AgentView): string {
  return agent.kind === "main" ? "main" : agent.name || agent.type
}

export function createMonitor(options: MonitorOptions) {
  const m = messages[options.lang]
  const now = options.now ?? Date.now
  let sessions: SessionView[] = []
  let rows: Row[] = []
  let selection: Selection = { key: null, index: 0 }
  let statuses: Statuses | null = null
  let detail = false
  let scroll = 0

  function refresh() {
    let polled: SessionView[]
    try {
      polled = options.poll()
    } catch {
      return
    }
    sessions = orderSessions(polled)
    rows = rowsOf(sessions)
    selection = settleSelection(rows, selection)
    const next = statusesOf(sessions)
    if (statuses && newlyWaiting(statuses, next) > 0) options.bell?.()
    statuses = next
  }

  function selected(): AgentView | null {
    const row = rows[selection.index]
    return row?.kind === "agent" && row.key === selection.key ? row.agent : null
  }

  function drawSession(frame: Frame, x: number, y: number, width: number, session: SessionView) {
    let at = put(frame, x, y, width, `▾ ${session.title}`, { bold: true })
    if (session.project && session.project !== session.title) put(frame, at + 2, y, x + width - at - 2, session.project, MUTED)
  }

  function drawAgent(frame: Frame, x: number, y: number, width: number, row: Extract<Row, { kind: "agent" }>, time: number) {
    const { agent } = row
    const columns = columnsFor(width)
    const isSelected = row.key === selection.key
    const waiting = agent.status === "waiting"
    const done = agent.status === "done"
    const style = (base: StyleInput): StyleInput => (isSelected ? { ...SELECTED, bold: base.bold } : base)
    const plain: StyleInput = done ? MUTED : waiting ? { bold: true } : {}
    if (isSelected) paint(frame, { x, y, columns: width, rows: 1 }, SELECTED)

    const right = x + width
    let tail = right
    if (columns.count) {
      putRight(frame, tail, y, columns.count, String(agent.toolCount), style(MUTED))
      tail -= columns.count + 1
    }
    if (columns.elapsed) {
      putRight(frame, tail, y, columns.elapsed, clock(elapsedOf(agent, time)), style(waiting ? TONE.waiting : MUTED))
      tail -= columns.elapsed + 1
    }

    let at = put(frame, x, y, 2 + widthOf(row.branch), `  ${row.branch}`, style(MUTED))
    at = put(frame, at, y, 1, glyphOf(agent, time), style(TONE[agent.status]))
    at += 1
    const nameWidth = columns.name - widthOf(row.branch)
    put(frame, at, y, nameWidth, nameOf(agent), style(waiting ? { bold: true } : plain))
    at += nameWidth + 1
    if (agent.current) {
      put(frame, at, y, Math.min(columns.tool, tail - at), toolLabel(agent.current.name), style(plain))
      at += columns.tool + 1
      put(frame, at, y, tail - at, agent.current.detail, style(done ? MUTED : {}))
    } else {
      put(frame, at, y, tail - at, statusText(agent, m), style(done ? MUTED : TONE[agent.status]))
    }
  }

  function drawList(frame: Frame, area: Rect, time: number) {
    if (rows.length === 0) {
      const middle = area.y + Math.floor(area.rows / 2) - 1
      for (const [offset, line, style] of [
        [0, m.noSessions, { bold: true }],
        [1, m.noSessionsHint, MUTED],
      ] as const) {
        const cut = truncate(line, area.columns)
        text(frame, area.x + Math.max(0, Math.floor((area.columns - widthOf(cut)) / 2)), middle + offset, cut, style)
      }
      return
    }
    // Keep the selected row in view, with its session's row above it when there's room.
    const top = Math.max(0, selection.index - 1)
    if (top < scroll) scroll = top
    if (selection.index >= scroll + area.rows) scroll = selection.index - area.rows + 1
    scroll = Math.max(0, Math.min(scroll, rows.length - area.rows))
    for (let line = 0; line < area.rows; line++) {
      const row = rows[scroll + line]
      if (!row) break
      const y = area.y + line
      if (row.kind === "session") drawSession(frame, area.x, y, area.columns, row.session)
      else drawAgent(frame, area.x, y, area.columns, row, time)
    }
  }

  function drawDetail(frame: Frame, box: Rect, area: Rect, agent: AgentView, time: number) {
    // A rule across the box, with what's shown in it.
    text(frame, box.x, area.y, `├${"─".repeat(Math.max(0, box.columns - 2))}┤`, MUTED)
    const label = agent.kind === "main" ? `${m.details} · main` : `${m.details} · ${nameOf(agent)}${agent.type ? ` (${agent.type})` : ""}`
    put(frame, box.x + 2, area.y, box.columns - 4, ` ${label} `, { bold: true })

    const calls: ToolCall[] = [...(agent.current ? [agent.current] : []), ...[...agent.recent].reverse()]
    const listY = area.y + 1
    const listRows = area.rows - 1
    if (calls.length === 0) {
      put(frame, area.x + 2, listY, area.columns - 2, m.noTools, MUTED)
      return
    }
    const width = area.columns
    const columns = columnsFor(width)
    for (let line = 0; line < Math.min(listRows, calls.length); line++) {
      const call = calls[line]!
      const y = listY + line
      const running = call.endedAt === undefined
      let at = put(frame, area.x + 2, y, 9, timeOfDay(call.startedAt), MUTED)
      at += 2
      const end = area.x + width
      const status = running ? `${spinner(time)} ${m.status.running}` : call.isError ? `✗ ${duration(call.endedAt! - call.startedAt)}` : duration(call.endedAt! - call.startedAt)
      const statusStyle: StyleInput = running ? TONE.running : call.isError ? { fg: 1 } : MUTED
      const statusWidth = Math.max(10, widthOf(status))
      putRight(frame, end, y, statusWidth, status, statusStyle)
      put(frame, at, y, Math.min(columns.tool, end - statusWidth - at - 1), toolLabel(call.name), {})
      at += columns.tool + 1
      put(frame, at, y, end - statusWidth - at - 1, call.detail, MUTED)
    }
  }

  function drawFooter(frame: Frame, y: number) {
    const keys: [string, string][] = detail
      ? [["↑↓", m.keys.select], ["esc", m.keys.close], ["q", m.keys.quit]]
      : [["↑↓", m.keys.select], ["enter", m.keys.details], ["q", m.keys.quit]]
    let x = 1
    for (const [key, label] of keys) {
      x = put(frame, x, y, frame.rect.columns - x, key, { bold: true })
      x = put(frame, x + 1, y, frame.rect.columns - x - 1, label, MUTED)
      x += 2
    }
  }

  function view(frame: Frame) {
    const time = now()
    const { columns, rows: height } = frame.rect
    if (columns < 10 || height < 4) return
    const box: Rect = { x: 0, y: 0, columns, rows: height - 1 }
    const inner = drawBox(frame.cells, box, {
      border: "rounded",
      style: frame.styles.style(MUTED),
      title: "pomu",
      titleStyle: frame.styles.style({ bold: true }),
    })
    const agents = sessions.reduce((sum, session) => sum + 1 + session.subagents.length, 0)
    const count = ` ${m.sessions(sessions.length, agents)} `
    if (widthOf(count) + 12 < columns) text(frame, columns - 2 - widthOf(count), 0, count, MUTED)

    const content: Rect = { x: inner.x + 1, y: inner.y, columns: inner.columns - 2, rows: inner.rows }
    const agent = detail ? selected() : null
    if (agent) {
      const paneRows = Math.max(3, Math.min(14, Math.floor(content.rows * 0.45)))
      const listRows = Math.max(1, content.rows - paneRows)
      drawList(frame, { ...content, rows: listRows }, time)
      drawDetail(frame, box, { ...content, y: content.y + listRows, rows: content.rows - listRows }, agent, time)
    } else {
      drawList(frame, content, time)
    }
    drawFooter(frame, height - 1)
  }

  function keys(key: Key): boolean {
    if (key.name === "up" || (key.name === "char" && key.text === "k")) {
      selection = moveSelection(rows, selection, -1)
      return true
    }
    if (key.name === "down" || (key.name === "char" && key.text === "j")) {
      selection = moveSelection(rows, selection, 1)
      return true
    }
    if (key.name === "home") {
      selection = moveSelection(rows, selection, -rows.length)
      return true
    }
    if (key.name === "end") {
      selection = moveSelection(rows, selection, rows.length)
      return true
    }
    if (key.name === "enter") {
      detail = !detail
      return true
    }
    if (key.name === "escape" && detail) {
      detail = false
      return true
    }
    if (key.name === "char" && key.text === "q" && !key.ctrl && !key.alt) {
      options.quit?.()
      return true
    }
    return false
  }

  return {
    refresh,
    view,
    keys,
    /** Whether a spinner is turning on screen, so it's worth drawing between polls. */
    spinning: () => sessions.some((session) => [session.main, ...session.subagents].some((agent) => agent.status === "running")),
  }
}

export function runMonitor(options: { poll: () => SessionView[]; lang: Lang }) {
  const monitor = createMonitor({
    ...options,
    bell: () => process.stdout.write("\x07"),
    quit: () => app.exit(0),
  })
  monitor.refresh()
  const app = runApp({ view: monitor.view, keys: monitor.keys })
  setInterval(() => {
    monitor.refresh()
    app.redraw()
  }, 1000)
  setInterval(() => {
    if (monitor.spinning()) app.redraw()
  }, SPIN_MS)
}
