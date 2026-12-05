import assert from "node:assert/strict"
import { test } from "node:test"
import { createAgentTracker, elapsedOf } from "../src/log/agent.ts"
import { parseLine } from "../src/log/record.ts"
import { line, ms } from "./fixtures.ts"

function track(kind: "main" | "sub", lines: string[]) {
  const tracker = createAgentTracker("a", kind)
  for (const text of lines) for (const event of parseLine(text)) tracker.apply(event)
  return tracker.view("agent")
}

test("a main agent goes from thinking to running to waiting", () => {
  assert.equal(track("main", [line.prompt(0)]).status, "thinking")

  const running = track("main", [line.prompt(0), line.thinking(1), line.toolUse(2, "t1", "Bash", { description: "Run tests" })])
  assert.equal(running.status, "running")
  assert.equal(running.current?.detail, "Run tests")
  assert.equal(running.toolCount, 1)

  const back = track("main", [line.prompt(0), line.toolUse(2, "t1", "Bash"), line.toolResult(5, "t1")])
  assert.equal(back.status, "thinking")
  assert.equal(back.current, null)
  assert.equal(back.recent[0]?.endedAt, ms(5))

  const ended = track("main", [line.prompt(0), line.toolUse(2, "t1", "Bash"), line.toolResult(5, "t1"), line.text(9)])
  assert.equal(ended.status, "waiting")
  assert.equal(ended.since, ms(9))
})

test("a turn closed only by stop hooks still ends", () => {
  const view = track("main", [line.prompt(0), line.text(3, null), line.stopHooks(4)])
  assert.equal(view.status, "waiting")
})

test("asking the person a question counts as waiting", () => {
  const view = track("main", [line.prompt(0), line.toolUse(1, "q", "AskUserQuestion")])
  assert.equal(view.status, "waiting")
})

test("parallel tools: running until the last one returns", () => {
  const lines = [line.prompt(0), line.toolUse(1, "a", "Read"), line.toolUse(1, "b", "Grep"), line.toolResult(2, "a")]
  const view = track("main", lines)
  assert.equal(view.status, "running")
  assert.equal(view.current?.name, "Grep")
  assert.equal(track("main", [...lines, line.toolResult(3, "b")]).status, "thinking")
})

test("an interrupt ends the turn and drops pending tools", () => {
  const view = track("main", [line.prompt(0), line.toolUse(1, "a", "Bash"), line.interrupt(4)])
  assert.equal(view.status, "waiting")
  assert.equal(view.current, null)
})

test("a sub-agent ends done, and finish() marks it done", () => {
  assert.equal(track("sub", [line.prompt(0), line.toolUse(1, "a", "Read"), line.toolResult(2, "a"), line.text(3)]).status, "done")

  const tracker = createAgentTracker("s", "sub")
  for (const event of [...parseLine(line.prompt(0)), ...parseLine(line.toolUse(1, "a", "Read"))]) tracker.apply(event)
  tracker.finish()
  assert.equal(tracker.view("s").status, "done")
})

test("elapsed time per status", () => {
  const now = ms(100)
  const running = track("main", [line.prompt(10), line.toolUse(20, "a", "Bash")])
  assert.equal(elapsedOf(running, now), 90_000)
  const waiting = track("main", [line.prompt(10), line.text(40)])
  assert.equal(elapsedOf(waiting, now), 60_000)
  const done = track("sub", [line.prompt(10), line.text(25)])
  assert.equal(elapsedOf(done, now), 15_000)
})
