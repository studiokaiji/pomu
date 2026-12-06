import assert from "node:assert/strict"
import { test } from "node:test"
import { createTestApp } from "tui"
import type { AgentView } from "../src/log/agent.ts"
import type { SessionView } from "../src/log/sessions.ts"
import { createMonitor } from "../src/monitor/screen.ts"
import { layoutStage, stageRows } from "../src/monitor/stage.ts"
import { loadBuiltinCharacters } from "../src/sprite/index.ts"
import { ms } from "./fixtures.ts"

const mochi = loadBuiltinCharacters().find((character) => character.id === "mochi")!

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

function session(id: string, main: Partial<AgentView>, subagents: AgentView[] = []): SessionView {
  return { id, title: id, cwd: `/work/${id}`, project: id, main: agent(id, { kind: "main", ...main }), subagents, updatedAt: ms(0) }
}

/** Whether a row of the screen has any of the half-block pixels the stage draws with. */
function hasPixels(screen: string[], from: number, to: number): boolean {
  return screen.slice(from, to).some((row) => /[▀▄█]/.test(row))
}

test("the stage is tall enough for a hop and a bubble, plus a line of titles", () => {
  // Mochi's main is 15 pixels and its little one 7: the little one with a bubble above needs 17,
  // the main with a hop 18, so 9 rows of pixels and one of titles.
  assert.equal(stageRows(mochi), 10)
})

test("each session gets its character and little ones, as many as fit", () => {
  const sessions = [
    session("one", { status: "running" }, [agent("a"), agent("b", { status: "done" })]),
    session("two", { status: "waiting" }),
  ]
  const wide = layoutStage(sessions, mochi, 100)
  assert.deepEqual(
    wide.placements.map((placement) => [placement.part, placement.x, placement.status]),
    [
      ["main", 1, "running"],
      ["child", 26, "thinking"],
      ["child", 36, "done"],
      ["main", 48, "waiting"],
    ],
  )
  assert.deepEqual(
    wide.labels.map((label) => [label.text, label.x]),
    [
      ["one", 0],
      ["two", 47],
    ],
  )
  assert.equal(wide.hidden, 0)

  // Narrower: one little one fits, the other is counted, and the second session doesn't fit.
  const narrow = layoutStage(sessions, mochi, 40)
  assert.deepEqual(narrow.placements.map((placement) => placement.part), ["main", "child"])
  assert.equal(narrow.labels[0]?.text, "one +1")
  assert.equal(narrow.hidden, 1)
})

function stageApp(options: { stage?: boolean; rows?: number } = {}) {
  const monitor = createMonitor({
    poll: () => [session("app", { status: "waiting" }, [agent("a", { status: "running" })])],
    lang: "ja",
    now: () => ms(90),
    character: mochi,
    opponent: "おもち",
    stage: options.stage,
  })
  monitor.refresh()
  const app = createTestApp({ columns: 110, rows: options.rows ?? 26, view: monitor.view, keys: monitor.keys })
  app.settle()
  return { app, monitor }
}

test("the characters stand above the list, and c hides them", () => {
  const { app, monitor } = stageApp()
  let screen = app.screen()
  const list = screen.findIndex((row) => row.includes("▾ app"))
  assert.equal(list, 1 + stageRows(mochi) + 1, "the list starts under the stage and its rule")
  assert.ok(hasPixels(screen, 1, list))
  assert.match(screen[list - 1]!, /^├─+┤$/)
  assert.match(screen.at(-1)!, /c キャラ/)
  assert.equal(monitor.tick(), true, "the characters keep moving")

  app.press("c")
  screen = app.screen()
  assert.equal(screen.findIndex((row) => row.includes("▾ app")), 1)
  assert.equal(hasPixels(screen, 0, screen.length), false)
})

test("--plain starts without the characters, and a short screen leaves them out", () => {
  let screen = stageApp({ stage: false }).app.screen()
  assert.equal(hasPixels(screen, 0, screen.length), false)

  screen = stageApp({ rows: 14 }).app.screen()
  assert.equal(hasPixels(screen, 0, screen.length), false)
  assert.equal(screen.findIndex((row) => row.includes("▾ app")), 1)
})

test("your opponent sits beside the game's title", () => {
  const { app } = stageApp()
  app.press("g")
  app.press("enter")
  const screen = app.screen()
  const title = screen.findIndex((row) => row.includes("Hit & Blow"))
  const x = screen[title]!.indexOf("Hit & Blow")
  const beside = screen.slice(title - 2, title + 2).map((row) => row.slice(x - 11, x - 1))
  assert.ok(beside.some((part) => /[▀▄█]/.test(part)), "the little one is drawn left of the title")
})
