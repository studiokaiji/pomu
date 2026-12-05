import assert from "node:assert/strict"
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"
import { createSessionWatcher } from "../src/log/sessions.ts"
import { createTail } from "../src/log/tail.ts"
import { line, ms } from "./fixtures.ts"

const root = mkdtempSync(join(tmpdir(), "pomu-test-"))
after(() => rmSync(root, { recursive: true, force: true }))

function touch(path: string, seconds: number) {
  const time = new Date(ms(seconds))
  utimesSync(path, time, time)
}

test("tail reads whole lines as they arrive, across a split character", () => {
  const path = join(root, "tail.jsonl")
  writeFileSync(path, "")
  const tail = createTail(path)
  assert.deepEqual(tail.read(), { lines: [], reset: false })
  const bytes = Buffer.from("おもち\n")
  appendFileSync(path, Buffer.concat([Buffer.from("one\ntw"), bytes.subarray(0, 2)]))
  assert.deepEqual(tail.read().lines, ["one"])
  appendFileSync(path, Buffer.concat([Buffer.from(""), bytes.subarray(2)]))
  assert.deepEqual(tail.read().lines, ["twおもち"])
})

test("tail starts over when the file is cut short", () => {
  const path = join(root, "cut.jsonl")
  writeFileSync(path, "a\nb\n")
  const tail = createTail(path)
  tail.read()
  writeFileSync(path, "c\n")
  assert.deepEqual(tail.read(), { lines: ["c"], reset: true })
})

test("the watcher lists active sessions with their sub-agents", () => {
  const project = join(root, "projects", "-work-app")
  const subagents = join(project, "s1", "subagents")
  mkdirSync(subagents, { recursive: true })

  const main = join(project, "s1.jsonl")
  writeFileSync(
    main,
    [line.title("Fix CI"), line.prompt(0, "go", "/work/app"), line.toolUse(1, "spawn", "Agent", { description: "Look around" }), line.toolResult(2, "spawn"), line.toolUse(3, "t2", "Bash", { description: "Run tests" }), ""].join("\n"),
  )
  touch(main, 3)

  const sub = join(subagents, "agent-x1.jsonl")
  writeFileSync(sub, [line.prompt(2, "look"), line.toolUse(3, "r", "Read", { file_path: "/work/app/a.ts" }), ""].join("\n"))
  writeFileSync(join(subagents, "agent-x1.meta.json"), JSON.stringify({ agentType: "Explore", description: "Look around", finished: false }))
  touch(sub, 3)

  const stale = join(project, "old.jsonl")
  writeFileSync(stale, [line.prompt(0), line.text(1), ""].join("\n"))
  touch(stale, -3600)

  let clock = ms(10)
  const watcher = createSessionWatcher({ root: join(root, "projects"), activeMs: 5 * 60_000, now: () => clock })
  const [session, ...rest] = watcher.poll()
  assert.equal(rest.length, 0)
  assert.ok(session)
  assert.equal(session.title, "Fix CI")
  assert.equal(session.project, "app")
  assert.equal(session.main.status, "running")
  assert.equal(session.main.current?.detail, "Run tests")
  assert.equal(session.subagents.length, 1)
  assert.equal(session.subagents[0]?.name, "Look around")
  assert.equal(session.subagents[0]?.type, "Explore")
  assert.equal(session.subagents[0]?.status, "running")

  // The sub-agent finishes, and the main agent's turn ends.
  writeFileSync(join(subagents, "agent-x1.meta.json"), JSON.stringify({ agentType: "Explore", description: "Look around", finished: true }))
  appendFileSync(main, [line.toolResult(20, "t2"), line.text(21), ""].join("\n"))
  touch(main, 21)
  clock = ms(25)
  const [later] = watcher.poll()
  assert.equal(later?.main.status, "waiting")
  assert.equal(later?.subagents[0]?.status, "done")

  // Ten quiet minutes later, nothing is active.
  clock = ms(21 + 600)
  assert.deepEqual(watcher.poll(), [])
})
