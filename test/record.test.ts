import assert from "node:assert/strict"
import { test } from "node:test"
import { parseLine, parseSubagentMeta } from "../src/log/record.ts"
import { toolDetail, toolLabel } from "../src/log/tools.ts"
import { line, ms } from "./fixtures.ts"

test("a person's message starts a turn and carries the folder", () => {
  assert.deepEqual(parseLine(line.prompt(1)), [
    { kind: "cwd", cwd: "/work/app" },
    { kind: "prompt", at: ms(1) },
  ])
})

test("meta messages and request blobs are ignored", () => {
  assert.deepEqual(parseLine(line.meta(1)), [])
  assert.deepEqual(parseLine(line.blob()), [])
})

test("an interrupt is told apart from a prompt", () => {
  assert.deepEqual(parseLine(line.interrupt(2)), [{ kind: "interrupt", at: ms(2) }])
})

test("tool calls and their results", () => {
  assert.deepEqual(parseLine(line.toolUse(3, "t1", "Read", { file_path: "/work/app/src/main.ts" })), [
    { kind: "tool-start", at: ms(3), id: "t1", name: "Read", detail: "main.ts" },
    { kind: "assistant", at: ms(3), endTurn: false },
  ])
  assert.deepEqual(parseLine(line.toolResult(4, "t1", true)), [{ kind: "tool-end", at: ms(4), id: "t1", isError: true }])
})

test("the end of a turn", () => {
  assert.deepEqual(parseLine(line.text(5)), [{ kind: "assistant", at: ms(5), endTurn: true }])
  assert.deepEqual(parseLine(line.stopHooks(6)), [{ kind: "turn-end", at: ms(6) }])
})

test("titles and moves", () => {
  assert.deepEqual(parseLine(line.title("Fix CI")), [{ kind: "title", title: "Fix CI" }])
  assert.deepEqual(parseLine(line.relocated("/work/next")), [{ kind: "cwd", cwd: "/work/next" }])
})

test("broken and unknown lines yield nothing", () => {
  assert.deepEqual(parseLine("{not json"), [])
  assert.deepEqual(parseLine("[]"), [])
  assert.deepEqual(parseLine(JSON.stringify({ type: "something-new", foo: 1 })), [])
  assert.deepEqual(parseLine(JSON.stringify({ type: "assistant", message: "odd" })), [])
})

test("sub-agent meta", () => {
  assert.deepEqual(parseSubagentMeta(JSON.stringify({ agentType: "Explore", description: "Find files", finished: true })), {
    type: "Explore",
    description: "Find files",
    finished: true,
  })
  assert.equal(parseSubagentMeta("nope"), null)
})

test("tool details stay short and leave out the prompt", () => {
  assert.equal(toolDetail("Bash", { command: "npm test -- --watch", description: "Run the tests" }), "Run the tests")
  assert.equal(toolDetail("Bash", { command: "npm test\nnpm run lint" }), "npm test")
  assert.equal(toolDetail("WebFetch", { url: "https://example.com/a/b?c=d" }), "example.com")
  assert.equal(toolDetail("Agent", { description: "Review", prompt: "secret plan" }), "Review")
  assert.equal(toolDetail("Grep", { pattern: "x".repeat(100) }).length, 48)
  assert.equal(toolDetail("Unknown", 42), "")
  assert.equal(toolLabel("mcp__github__create_issue"), "create_issue")
  assert.equal(toolLabel("Read"), "Read")
})
