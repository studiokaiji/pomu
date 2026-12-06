import assert from "node:assert/strict"
import { test } from "node:test"
import { createTestApp } from "tui"
import type { AgentView } from "../src/log/agent.ts"
import type { SessionView } from "../src/log/sessions.ts"
import { moveSelection, newlyWaiting, orderSessions, rowsOf, settleSelection, statusesOf } from "../src/monitor/model.ts"
import { startMinesweeperForTest } from "../src/game/minesweeper.ts"
import { mulberry32 } from "../src/game/random.ts"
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

// One mine, just above the middle: the middle is a 1, and once the mine has a flag, opening the
// rest from the middle clears the board.
const ONE_MINE = [".........", ".........", ".........", "....*....", ".........", ".........", ".........", ".........", "........."]

function oneMine() {
  const started = startMinesweeperForTest(ONE_MINE)
  assert.ok(started.ok)
  return started.game
}

function monitorApp(initial: SessionView[], lang: "ja" | "en" = "ja", columns = 90) {
  let current = initial
  let time = ms(90)
  const calls = { bell: 0, quit: 0 }
  const monitor = createMonitor({
    poll: () => current,
    lang,
    now: () => time,
    bell: () => calls.bell++,
    quit: () => calls.quit++,
    opponent: "おもち",
    game: { random: mulberry32(1), thinkMs: 1000 },
    mines: { start: oneMine },
  })
  monitor.refresh()
  const app = createTestApp({ columns, rows: 20, view: monitor.view, keys: monitor.keys })
  app.settle()
  return {
    app,
    calls,
    /** Moves the clock on, lets the game take its turn, and draws. */
    wait(msLater: number) {
      time += msLater
      monitor.tick()
      app.frame.redraw()
      app.settle()
    },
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
  assert.match(screen.at(-1)!, /↑↓ 選択 {2}enter 詳細 {2}g ゲーム {2}q 終了/)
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
  assert.match(screen.at(-1)!, /enter details {2}g game {2}q quit/)
})

test("a long list scrolls to keep the selection in view", () => {
  const many = Array.from({ length: 12 }, (_, index) => session(`s${index}`, { startedAt: ms(100 - index) }))
  const { app } = monitorApp(many)
  for (let step = 0; step < 11; step++) app.press("down")
  const screen = app.screen()
  assert.notEqual(line(screen, "▾ s11"), -1)
  assert.equal(line(screen, "▾ s0"), -1)
})

test("g opens the games beside the list on a wide screen; Hit & Blow takes enter and digits", () => {
  const { app } = monitorApp(busy(), "ja", 120)
  app.press("g")
  let screen = app.screen()
  assert.equal(line(screen, "ゲーム"), line(screen, "Fix CI"), "the panel sits beside the list, on the same rows")
  assert.notEqual(line(screen, "遊ぶゲームを選んでください"), -1)
  assert.match(screen.at(-1)!, /↑↓ 選ぶ {2}enter 決定 {2}tab 一覧 {2}g 閉じる {2}q 終了/)

  app.press("enter")
  screen = app.screen()
  assert.match(screen[line(screen, "Hit & Blow")]!, /│ Hit & Blow {2}vs おもち/)
  assert.notEqual(line(screen, "モードを選んでください"), -1)
  assert.match(screen.at(-1)!, /←→ 選ぶ {2}enter 決定 {2}esc 戻る {2}tab 一覧 {2}g 閉じる/)

  // enter and ↓ are the game's now: no details, and the list keeps its selection.
  app.press("enter")
  app.press("down")
  screen = app.screen()
  assert.equal(line(screen, "ツールの履歴"), -1)
  assert.notEqual(line(screen, "あなたの数字を決めてください"), -1)
  assert.equal(app.cell(4, line(screen, "main")).inverse, true)

  // g closes it, and opening it again picks up where it was.
  app.type("48")
  app.press("g")
  assert.equal(line(app.screen(), "Hit & Blow"), -1)
  app.press("g")
  assert.match(app.screen()[line(app.screen(), "数字 ›")]!, /数字 › 48__/)

  // esc goes back to the choice, and from there closes the panel.
  app.press("escape")
  assert.notEqual(line(app.screen(), "遊ぶゲームを選んでください"), -1)
  app.press("escape")
  assert.equal(line(app.screen(), "遊ぶゲーム"), -1)
})

test("tab hands the arrows to the list and back", () => {
  const { app } = monitorApp(busy(), "ja", 120)
  app.press("g")
  app.press("down")
  app.press("enter")
  assert.notEqual(line(app.screen(), "[■]"), -1, "Minesweeper's cursor shows while it has the keys")

  app.press("tab")
  let screen = app.screen()
  assert.match(screen.at(-1)!, /↑↓ 選択 {2}enter 詳細 {2}tab ゲーム {2}g 閉じる {2}q 終了/)
  assert.equal(line(screen, "[■]"), -1)
  app.press("down")
  app.press("enter")
  screen = app.screen()
  assert.equal(app.cell(4, line(screen, "Look around")).inverse, true)
  assert.notEqual(line(screen, "ツールの履歴 · Look around"), -1, "the details open beside the game")
  assert.match(screen[line(screen, "ツールの履歴")]!, /^├─ ツールの履歴.*─┤ {2}■ ■/, "their rule stops at the game")

  app.press("tab")
  app.press("left")
  screen = app.screen()
  assert.match(screen[line(screen, "[■]")]!, /■ ■ ■\[■\]■ ■ ■ ■ ■/)
  assert.equal(app.cell(4, line(screen, "Look around")).inverse, true, "the list stays where it was")
})
test("a game played on a narrow screen, below the list", () => {
  const { app, wait } = monitorApp(busy(), "ja", 80)
  app.press("g")
  app.press("enter")
  const screen = app.screen()
  assert.ok(line(screen, "Hit & Blow") > line(screen, "Look around"), "the game goes below the list")
  app.press("enter")
  app.type("４８２１")
  app.press("enter")
  for (let turn = 0; turn < 30; turn++) {
    const now = app.screen()
    if (line(now, "勝ち") !== -1) break
    if (line(now, "考え中") !== -1) {
      assert.match(now[line(now, "考え中")]!, /おもちが考え中… {2}のこり \d+ 通り/)
      wait(1000)
    } else {
      app.type("0123")
      app.press("enter")
    }
  }
  const over = app.screen()
  assert.notEqual(line(over, "おもちの勝ち"), -1)
  assert.match(over[line(over, "あなたの数字")]!, /あなたの数字 {2}4821/)
  assert.match(over.at(-1)!, /enter もう一回/)
})

test("Minesweeper: arrows move, f flags, space opens, and the clock shows how long it took", () => {
  const { app, wait } = monitorApp(busy(), "ja", 120)
  app.press("g")
  app.press("down")
  app.press("enter")
  let screen = app.screen()
  const title = line(screen, "マインスイーパー")
  assert.match(screen[title]!, /マインスイーパー {2}地雷 1 {2}00:00/)
  assert.notEqual(line(screen, "最初に開くマスは必ず安全です"), -1)
  assert.match(screen.at(-1)!, /↑↓←→ 移動 {2}space 開く {2}f 旗 {2}esc 戻る {2}tab 一覧/)
  const middle = line(screen, "[■]")

  app.press("space")
  assert.match(app.screen()[middle]!, /■ ■ ■ ■\[1\]■ ■ ■ ■/)
  app.press("up")
  app.press("f")
  wait(5000)
  screen = app.screen()
  assert.match(screen[middle - 1]!, /■ ■ ■ ■\[⚑\]■ ■ ■ ■/)
  assert.match(screen[title]!, /地雷 0 {2}00:05/)

  // Back on the 1, with its mine flagged: the rest opens, and that's the board.
  app.press("down")
  app.press("space")
  screen = app.screen()
  assert.notEqual(line(screen, "クリア！ 00:05"), -1)
  assert.match(screen.at(-1)!, /enter もう一回 {2}esc 戻る/)
  assert.equal(app.cell(4, line(screen, "main")).inverse, true, "the list never moved")

  app.press("enter")
  assert.match(app.screen()[title]!, /地雷 1 {2}00:00/)
})

test("Minesweeper's clock stops while the panel is closed", () => {
  const { app, wait } = monitorApp(busy(), "ja", 120)
  app.press("g")
  app.press("down")
  app.press("enter")
  app.press("space")
  wait(3000)
  app.press("g")
  wait(60_000)
  app.press("g")
  wait(1000)
  assert.match(app.screen()[line(app.screen(), "マインスイーパー")]!, /00:04/)
})

test("the mouse: click a game and a cell, right-click a flag, click the list", () => {
  const { app } = monitorApp(busy(), "ja", 120)
  app.press("g")
  const option = app.find("マインスイーパー")!
  app.click(option.x, option.y)
  const cursor = app.find("[■]")!
  app.click(cursor.x + 1, cursor.y)
  assert.match(app.screen()[cursor.y]!, /\[1\]/)

  // A right click, as the terminal sends it: counted from 1.
  app.input(`\x1b[<2;${cursor.x + 2};${cursor.y}M\x1b[<2;${cursor.x + 2};${cursor.y}m`)
  let screen = app.screen()
  assert.match(screen[cursor.y - 1]!, /\[⚑\]/, "the flag goes on the cell above, and the cursor with it")

  const look = app.find("Look around")!
  app.click(look.x, look.y)
  screen = app.screen()
  assert.equal(app.cell(4, look.y).inverse, true)
  assert.match(screen.at(-1)!, /tab ゲーム/, "clicking the list hands it the keys")
  assert.equal(line(screen, "[⚑]"), -1)

  // The wheel over the list moves the selection.
  app.wheel(look.x, look.y, "up")
  assert.equal(app.cell(4, line(app.screen(), "main")).inverse, true)
})

test("Minesweeper on a short, wide screen: the board with the rest beside it", () => {
  const { app } = monitorApp(busy(), "en", 80)
  app.press("g")
  app.press("down")
  app.press("enter")
  const screen = app.screen()
  const title = line(screen, "Minesweeper")
  assert.ok(title > line(screen, "Look around"), "below the list")
  assert.match(screen[title]!, /│ {2}■ ■ ■ ■ ■ ■ ■ ■ ■ {3}Minesweeper/)
  assert.match(screen[title + 1]!, /■ {3}Mines 1/)
  assert.match(screen[title + 4]!, /\[■\].* {3}Your first cell is always safe/)
})

test("the mouse picks Hit & Blow and its mode too", () => {
  const { app } = monitorApp(busy(), "ja", 120)
  app.press("g")
  const option = app.find("Hit & Blow")!
  app.click(option.x, option.y)
  const easy = app.find("かんたん")!
  app.click(easy.x, easy.y)
  assert.match(app.screen()[line(app.screen(), "数字 ›")]!, /数字 › ___(?!_)/, "three digits: easy")
})
