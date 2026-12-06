// The monitor screen: every active session and its agents, updated every second. ↑↓ selects an
// agent, enter opens its recent tools below the list, and an agent that starts waiting for the
// person rings the bell. Above the list, the characters act out what each agent is doing (`c`
// hides them). `g` opens the game panel beside the list, or below it when the screen is narrow:
// Hit & Blow or Minesweeper. While it's open the arrows are the game's, `tab` hands them to the
// list and back, and the list keeps updating while you play. The mouse works too.

import { drawBox, paint, runApp, text, truncate, widthOf, type Frame, type Key, type Mouse, type Rect, type StyleInput } from "tui"
import { clock, duration, timeOfDay } from "../format.ts"
import type { MinesOptions } from "../game/mines-play.ts"
import type { PlayOptions } from "../game/play.ts"
import { messages, type Lang, type Messages } from "../i18n.ts"
import { elapsedOf, type AgentStatus, type AgentView, type ToolCall } from "../log/agent.ts"
import type { SessionView } from "../log/sessions.ts"
import { toolLabel } from "../log/tools.ts"
import type { Character } from "../sprite/index.ts"
import { MUTED, put, putRight } from "./draw.ts"
import type { Mascot } from "./game-panel.ts"
import { createGames } from "./games.ts"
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
import { createMascot, createStage } from "./stage.ts"

const SPINNER = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"
const SPIN_MS = 100

const GLYPH: Record<Exclude<AgentStatus, "running">, string> = { thinking: "◌", waiting: "?", done: "✓" }

const TONE: Record<AgentStatus, StyleInput> = {
  running: { fg: 2 },
  thinking: { fg: 3 },
  waiting: { fg: 5, bold: true },
  done: { fg: 4 },
}

const SELECTED: StyleInput = { inverse: true }

/** The game goes beside the list from this many columns, and below it on narrower screens. */
const SIDE_BY_SIDE = 100
const GAME_COLUMNS = 36

export interface MonitorOptions {
  /** The active sessions now. */
  poll: () => SessionView[]
  lang: Lang
  now?: () => number
  /** Called when agents start waiting for the person. */
  bell?: () => void
  /** Called on `q`. */
  quit?: () => void
  /** Who you play Hit & Blow against: the character's name. */
  opponent?: string
  /** Hit & Blow's random source and thinking time, for tests. */
  game?: PlayOptions
  /** Minesweeper's boards, for tests. */
  mines?: MinesOptions
  /** The character on the stage and in the game; no stage without one. */
  character?: Character
  /** Whether the stage shows at first: true unless `--plain`. */
  stage?: boolean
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

const isChar = (key: Key, char: string) => key.name === "char" && key.text === char && !key.ctrl && !key.alt

const inside = (rect: Rect, x: number, y: number) =>
  x >= rect.x && x < rect.x + rect.columns && y >= rect.y && y < rect.y + rect.rows

export function createMonitor(options: MonitorOptions) {
  const m = messages[options.lang]
  const now = options.now ?? Date.now
  let sessions: SessionView[] = []
  let rows: Row[] = []
  let selection: Selection = { key: null, index: 0 }
  let statuses: Statuses | null = null
  let detail = false
  let scroll = 0
  let gameOpen = false
  /** Which side the keys go to while the game is open. */
  let focus: "game" | "list" = "game"
  const games = createGames({ m, opponent: options.opponent ?? "pomu", now, hitAndBlow: options.game, mines: options.mines })
  // Where the last frame put the list and the game, for the mouse.
  let listRect: Rect | null = null
  let gameRect: Rect | null = null
  const stage = options.character ? createStage(options.character) : null
  const mascot = options.character ? createMascot(options.character) : null
  let stageOn = options.stage ?? true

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

  function selectedSession(): string | null {
    const row = rows[selection.index]
    return row?.kind === "agent" && row.key === selection.key ? row.session.id : null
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
    listRect = rows.length > 0 ? area : null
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
    // A rule across the list's side of the box, with what's shown in it.
    const right = area.x + area.columns + 1
    text(frame, box.x, area.y, `├${"─".repeat(Math.max(0, right - box.x - 1))}┤`, MUTED)
    const label = agent.kind === "main" ? `${m.details} · main` : `${m.details} · ${nameOf(agent)}${agent.type ? ` (${agent.type})` : ""}`
    put(frame, box.x + 2, area.y, right - box.x - 4, ` ${label} `, { bold: true })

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

  function footerKeys(): [string, string][] {
    const details: [string, string] = detail ? ["esc", m.keys.close] : ["enter", m.keys.details]
    if (!gameOpen) {
      const characters: [string, string][] = stage && !detail ? [["c", m.keys.characters]] : []
      return [["↑↓", m.keys.select], details, ["g", m.keys.game], ...characters, ["q", m.keys.quit]]
    }
    const rest: [string, string][] = [["g", m.keys.close], ["q", m.keys.quit]]
    if (focus === "game") return [...games.footer(), ["tab", m.keys.list], ...rest]
    return [["↑↓", m.keys.select], details, ["tab", m.keys.game], ...rest]
  }

  function drawFooter(frame: Frame, y: number) {
    const keys = footerKeys()
    let x = 1
    for (const [key, label] of keys) {
      x = put(frame, x, y, frame.rect.columns - x, key, { bold: true })
      x = put(frame, x + 1, y, frame.rect.columns - x - 1, label, MUTED)
      x += 2
    }
  }

  function mascotFor(frame: Frame, time: number): Mascot | undefined {
    if (!mascot || !stageOn) return undefined
    return { columns: mascot.columns, rows: mascot.rows, draw: (x, y, status) => mascot.draw(frame, x, y, status, time) }
  }

  /** Draws the characters at the top of `content`, and returns where the list goes under them. */
  function drawStage(frame: Frame, box: Rect, content: Rect, time: number): Rect {
    if (!stage || !stageOn || content.rows - stage.rows - 1 < 4) return content
    stage.draw(frame, content, sessions, time, selectedSession())
    const ruleY = content.y + stage.rows
    const right = content.x + content.columns + 1
    text(frame, box.x, ruleY, `├${"─".repeat(Math.max(0, right - box.x - 1))}┤`, MUTED)
    return { ...content, y: ruleY + 1, rows: content.rows - stage.rows - 1 }
  }

  /** Draws the game beside or below the list, and returns where the list goes. */
  function drawGamePanel(frame: Frame, box: Rect, content: Rect, time: number): Rect {
    if (box.columns >= SIDE_BY_SIDE) {
      const line = box.x + box.columns - 2 - GAME_COLUMNS
      text(frame, line, box.y, "┬", MUTED)
      for (let y = box.y + 1; y < box.y + box.rows - 1; y++) text(frame, line, y, "│", MUTED)
      text(frame, line, box.y + box.rows - 1, "┴", MUTED)
      gameRect = { x: line + 2, y: content.y, columns: GAME_COLUMNS - 2, rows: content.rows }
      games.draw(frame, gameRect, spinner(time), focus === "game", mascotFor(frame, time))
      return { ...content, columns: line - 1 - content.x }
    }
    const gameRows = Math.min(Math.max(10, Math.floor(content.rows / 2)), Math.max(1, content.rows - 3))
    const listRows = content.rows - gameRows
    const ruleY = content.y + listRows
    text(frame, box.x, ruleY, `├${"─".repeat(Math.max(0, box.columns - 2))}┤`, MUTED)
    gameRect = { ...content, y: ruleY + 1, rows: gameRows - 1 }
    games.draw(frame, gameRect, spinner(time), focus === "game", mascotFor(frame, time))
    return { ...content, rows: listRows }
  }

  function view(frame: Frame) {
    const time = now()
    const { columns, rows: height } = frame.rect
    if (columns < 10 || height < 4) return
    listRect = null
    gameRect = null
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

    let content: Rect = { x: inner.x + 1, y: inner.y, columns: inner.columns - 2, rows: inner.rows }
    if (gameOpen) content = drawGamePanel(frame, box, content, time)
    content = drawStage(frame, box, content, time)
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

  function toggleGame() {
    gameOpen = !gameOpen
    if (gameOpen) {
      detail = false
      focus = "game"
    }
    games.show(gameOpen)
  }

  function listKeys(key: Key): boolean {
    if (key.name === "up" || isChar(key, "k")) selection = moveSelection(rows, selection, -1)
    else if (key.name === "down" || isChar(key, "j")) selection = moveSelection(rows, selection, 1)
    else if (key.name === "home") selection = moveSelection(rows, selection, -rows.length)
    else if (key.name === "end") selection = moveSelection(rows, selection, rows.length)
    else if (key.name === "enter") detail = !detail
    else if (key.name === "escape" && detail) detail = false
    else return false
    return true
  }

  /** A click on the game hands it the keys; one on the list selects the agent under it. */
  function pointer(mouse: Mouse): boolean {
    const { x, y } = mouse
    if (gameOpen && gameRect && inside(gameRect, x, y)) {
      if (mouse.action !== "press") return false
      focus = "game"
      games.click(x, y, mouse.button)
      return true
    }
    if (!listRect || !inside(listRect, x, y)) return false
    if (mouse.action === "scroll-up" || mouse.action === "scroll-down") {
      selection = moveSelection(rows, selection, mouse.action === "scroll-up" ? -1 : 1)
      return true
    }
    if (mouse.action !== "press" || mouse.button !== "left") return false
    focus = "list"
    // A session's row picks its main agent, the row under it.
    const clicked = scroll + y - listRect.y
    const index = rows[clicked]?.kind === "session" ? clicked + 1 : clicked
    const row = rows[index]
    if (row?.kind === "agent") selection = { key: row.key, index }
    return true
  }

  function keys(key: Key): boolean {
    if (key.name === "mouse") return key.mouse ? pointer(key.mouse) : false
    if (isChar(key, "g")) {
      toggleGame()
      return true
    }
    if (gameOpen && key.name === "tab") {
      focus = focus === "game" ? "list" : "game"
      return true
    }
    const playing = gameOpen && focus === "game"
    if (playing) {
      if (games.keys(key)) return true
      // esc while choosing a game closes the panel.
      if (key.name === "escape") {
        toggleGame()
        return true
      }
    }
    if (isChar(key, "c") && stage) {
      stageOn = !stageOn
      return true
    }
    if (isChar(key, "q")) {
      options.quit?.()
      return true
    }
    return playing ? false : listKeys(key)
  }

  return {
    refresh,
    view,
    keys,
    /**
     * Moves the game on and says whether anything on screen moves between polls: a spinner, the
     * CPU thinking, Minesweeper's clock, or the characters. True when it's worth drawing again.
     */
    tick(): boolean {
      const moved = games.tick()
      const busy = games.busy()
      const running = sessions.some((session) => [session.main, ...session.subagents].some((agent) => agent.status === "running"))
      const acting = stage !== null && stageOn
      return moved || busy || running || acting
    },
  }
}

export function runMonitor(options: {
  poll: () => SessionView[]
  lang: Lang
  opponent?: string
  character?: Character
  stage?: boolean
}) {
  const monitor = createMonitor({
    ...options,
    bell: () => process.stdout.write("\x07"),
    quit: () => app.exit(0),
  })
  monitor.refresh()
  const app = runApp({ view: monitor.view, keys: monitor.keys, mouse: true })
  setInterval(() => {
    monitor.refresh()
    app.redraw()
  }, 1000)
  setInterval(() => {
    if (monitor.tick()) app.redraw()
  }, SPIN_MS)
}
