import assert from "node:assert/strict"
import { test } from "node:test"
import { createTestApp } from "tui"
import type { AgentView } from "../src/log/agent.ts"
import type { SessionView } from "../src/log/sessions.ts"
import { moveSelection, newlyWaiting, orderSessions, rowsOf, settleSelection, statusesOf } from "../src/monitor/model.ts"
import { createMonitor } from "../src/monitor/screen.ts"
import { ms } from "./fixtures.ts"

function agent(id: string, over: Partial<AgentView> = {}): AgentView {
  return {
    id,
    kind: "sub",
    name: id,
    type: "Explore",
    status: "thinking",
    since: ms(0),
    current: null,
    recent: [],
    toolCount: 0,
    startedAt: ms(0),
    turnStartedAt: ms(0),
    lastAt: ms(0),
    ...over,
  }
}

function session(id: string, main: Partial<AgentView>, subagents: AgentView[] = [], title = id): SessionView {
  return { id, title, cwd: `/work/${id}`, project: id, main: agent(id, { kind: "main", name: "", type: "", ...main }), subagents, updatedAt: ms(0) }
}

function line(screen: string[], needle: string): number {
  return screen.findIndex((row) => row.includes(needle))
}

test("rows: a session, its main agent, then its sub-agents as a tree", () => {
  const rows = rowsOf([session("app", {}, [agent("a"), agent("b")])])
  assert.deepEqual(
    rows.map((row) => (row.kind === "session" ? `session ${row.session.id}` : `${row.branch}${row.agent.id}`)),
    ["session app", "app", "├ a", "└ b"],
  )
})

test("sessions keep their place: newest started first, not last changed", () => {
  const older = { ...session("old", { startedAt: ms(0) }), updatedAt: ms(50) }
  const newer = { ...session("new", { startedAt: ms(10) }), updatedAt: ms(20) }
  assert.deepEqual(orderSessions([older, newer]).map((s) => s.id), ["new", "old"])
})

test("selection skips session rows, stops at the ends, and survives rows going away", () => {
  const rows = rowsOf([session("one", {}, [agent("a")]), session("two", {})])
  let selection = settleSelection(rows, { key: null, index: 0 })
  assert.equal(selection.key, "one/one")
  selection = moveSelection(rows, selection, 1)
  assert.equal(selection.key, "one/a")
  selection = moveSelection(rows, selection, 1)
  assert.equal(selection.key, "two/two")
  assert.equal(moveSelection(rows, selection, 1).key, "two/two")
  assert.equal(moveSelection(rows, selection, -10).key, "one/one")

  // "a" goes away: the selection lands on the next agent down.
  const fewer = rowsOf([session("one", {}), session("two", {})])
  assert.equal(settleSelection(fewer, { key: "one/a", index: 2 }).key, "two/two")
  assert.equal(settleSelection([], { key: "one/a", index: 2 }).key, null)
})

test("only a change to waiting counts as newly waiting", () => {
  const before = statusesOf([session("app", { status: "running" }, [agent("a", { status: "waiting" })])])
  const after = statusesOf([session("app", { status: "waiting" }, [agent("a", { status: "waiting" }), agent("new", { status: "waiting" })])])
  assert.equal(newlyWaiting(before, after), 1)
})

function monitorApp(initial: SessionView[], lang: "ja" | "en" = "ja") {
  let current = initial
  const calls = { bell: 0, quit: 0 }
  const monitor = createMonitor({
    poll: () => current,
    lang,
    now: () => ms(90),
    bell: () => calls.bell++,
    quit: () => calls.quit++,
  })
  monitor.refresh()
  const app = createTestApp({ columns: 90, rows: 16, view: monitor.view, keys: monitor.keys })
  app.settle()
  return {
    app,
    calls,
    update(next: SessionView[]) {
      current = next
      monitor.refresh()
      app.frame.redraw()
      app.settle()
    },
  }
}

const busy = () => [
  session(
    "app",
    {
      status: "running",
      current: { id: "t9", name: "Bash", detail: "Run tests", startedAt: ms(80) },
      recent: [
        { id: "t1", name: "Read", detail: "main.ts", startedAt: ms(10), endedAt: ms(11) },
        { id: "t2", name: "Edit", detail: "main.ts", startedAt: ms(20), endedAt: ms(21), isError: true },
      ],
      toolCount: 3,
    },
    [agent("a", { name: "Look around", status: "done" })],
    "Fix CI",
  ),
]

test("the screen lists each agent with its tool, time, and count", () => {
  const { app } = monitorApp(busy())
  const screen = app.screen()
  assert.match(screen[0]!, /pomu.*1 セッション · 2 エージェント/)
  assert.match(screen[line(screen, "Fix CI")]!, /▾ Fix CI {2}app/)
  assert.match(screen[line(screen, "main")]!, /main +Bash +Run tests +01:30 +3/)
  assert.match(screen[line(screen, "Look around")]!, /└ ✓ Look around +完了/)
  assert.match(screen.at(-1)!, /↑↓ 選択 {2}enter 詳細 {2}q 終了/)
})

test("an agent waiting for the person stands out and rings the bell once", () => {
  const { app, calls, update } = monitorApp(busy())
  assert.equal(calls.bell, 0)
  update([session("app", { status: "waiting" }, [], "Fix CI")])
  assert.equal(calls.bell, 1)
  update([session("app", { status: "waiting" }, [], "Fix CI")])
  assert.equal(calls.bell, 1)

  // The main row is selected, so look at a waiting sub-agent instead.
  update([session("app", { status: "waiting" }, [agent("ask", { status: "waiting" })], "Fix CI")])
  const screen = app.screen()
  const y = line(screen, "ask")
  const x = screen[y]!.indexOf("入力待ち")
  assert.equal(app.cell(x, y).fg, 5)
  assert.equal(app.cell(x, y).bold, true)
})

test("↑↓ moves the selection and enter opens the selected agent's tools", () => {
  const { app, calls } = monitorApp(busy())
  let screen = app.screen()
  assert.equal(app.cell(4, line(screen, "main")).inverse, true)
  app.press("down")
  screen = app.screen()
  assert.equal(app.cell(4, line(screen, "Look around")).inverse, true)
  assert.equal(app.cell(4, line(screen, "main")).inverse, false)

  app.press("up")
  app.press("enter")
  screen = app.screen()
  assert.notEqual(line(screen, "ツールの履歴 · main"), -1)
  const running = line(screen, "Run tests")
  const history = screen.slice(line(screen, "ツールの履歴"))
  assert.match(history[1]!, /Bash +Run tests +. 実行中/)
  assert.match(history[2]!, /Edit +main\.ts +✗ 1\.0s/)
  assert.match(history[3]!, /Read +main\.ts +1\.0s/)
  assert.ok(running < line(screen, "ツールの履歴"))
  assert.match(screen.at(-1)!, /esc 閉じる/)

  app.press("escape")
  assert.equal(line(app.screen(), "ツールの履歴"), -1)
  app.press("q")
  assert.equal(calls.quit, 1)
})

test("no sessions, in English", () => {
  const { app } = monitorApp([], "en")
  const screen = app.screen()
  assert.match(screen[0]!, /0 sessions · 0 agents/)
  assert.notEqual(line(screen, "No active sessions"), -1)
  assert.match(screen.at(-1)!, /enter details {2}q quit/)
})

test("a long list scrolls to keep the selection in view", () => {
  const many = Array.from({ length: 8 }, (_, index) => session(`s${index}`, { startedAt: ms(100 - index) }))
  const { app } = monitorApp(many)
  for (let step = 0; step < 7; step++) app.press("down")
  const screen = app.screen()
  assert.notEqual(line(screen, "▾ s7"), -1)
  assert.equal(line(screen, "▾ s0"), -1)
})
