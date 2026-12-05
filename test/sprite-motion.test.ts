import assert from "node:assert/strict"
import { test } from "node:test"
import { MAX_RISE, poseAt, seedOf, type Pose, type SpriteStatus } from "../src/sprite/motion.ts"

/** The poses every `step` ms from 0 up to `until`. */
function poses(status: SpriteStatus, seed: number, until = 10_000, step = 10): Pose[] {
  const list: Pose[] = []
  for (let time = 0; time < until; time += step) list.push(poseAt(status, time, seed))
  return list
}

function sorted(values: number[]): number[] {
  return [...new Set(values)].sort((a, b) => a - b)
}

/** How many times a value changes along a list. */
function changes<T>(values: T[]): number {
  let count = 0
  for (let i = 1; i < values.length; i++) if (values[i] !== values[i - 1]) count++
  return count
}

test("a pose depends only on status, time and seed, never on the clock or chance", (t) => {
  t.mock.method(Date, "now", () => assert.fail("Date.now called"))
  t.mock.method(Math, "random", () => assert.fail("Math.random called"))
  for (const status of ["running", "thinking", "waiting", "done", "idle"] as const) {
    assert.deepEqual(poses(status, 42, 5000, 37), poses(status, 42, 5000, 37))
  }
})

test("running hops up to 3 px, never sideways, and lands between hops", () => {
  const list = poses("running", 1)
  assert.deepEqual(sorted(list.map((pose) => pose.dy)), [-MAX_RISE, -2, -1, 0])
  assert.ok(list.every((pose) => pose.dx === 0 && pose.bubble === null && !Object.is(pose.dy, -0)))
})

test("thinking sways one pixel either way, slowly, without moving up", () => {
  const list = poses("thinking", 1)
  assert.deepEqual(sorted(list.map((pose) => pose.dx)), [-1, 0, 1])
  assert.ok(list.every((pose) => pose.dy === 0 && pose.bubble === null && !Object.is(pose.dx, -0)))
  // A full sway takes a couple of seconds: few changes in 10 s.
  assert.ok(changes(list.map((pose) => pose.dx)) <= 20)
})

test("waiting bobs gently and shows a ?", () => {
  const list = poses("waiting", 1)
  assert.deepEqual(sorted(list.map((pose) => pose.dy)), [-1, 0])
  assert.ok(list.every((pose) => pose.bubble === "?" && pose.dx === 0))
})

test("done stays still with its eyes closed and a z", () => {
  for (const pose of poses("done", 1)) assert.deepEqual(pose, { dx: 0, dy: 0, eyesClosed: true, bubble: "z" })
})

test("idle bobs one pixel about every 500 ms", () => {
  const list = poses("idle", 1)
  assert.deepEqual(sorted(list.map((pose) => pose.dy)), [-1, 0])
  const count = changes(list.map((pose) => pose.dy))
  assert.ok(count >= 19 && count <= 21, `${count} changes in 10 s`)
  assert.ok(list.every((pose) => pose.dx === 0 && pose.bubble === null))
})

test("eyes blink about every 3.2 s for about 140 ms", () => {
  const closed = poses("thinking", 7, 32_000, 10).map((pose) => pose.eyesClosed)
  const blinks = changes(closed) / 2
  assert.ok(blinks >= 9 && blinks <= 11, `${blinks} blinks in 32 s`)
  const share = closed.filter(Boolean).length / closed.length
  assert.ok(Math.abs(share - 140 / 3200) < 0.01, `closed ${share} of the time`)
})

test("seeds shift the blink and the hop, so siblings don't move in step", () => {
  const seeds = [seedOf("agent-a"), seedOf("agent-b"), seedOf("agent-c")]
  const hops = seeds.map((seed) => poses("running", seed, 2000).map((pose) => pose.dy).join())
  const blinks = seeds.map((seed) => poses("idle", seed, 6400).map((pose) => pose.eyesClosed).join())
  assert.equal(new Set(hops).size, 3)
  assert.equal(new Set(blinks).size, 3)
})

test("seedOf is stable and tells ids apart", () => {
  assert.equal(seedOf("agent-a"), seedOf("agent-a"))
  assert.notEqual(seedOf("agent-a"), seedOf("agent-b"))
  assert.ok(Number.isInteger(seedOf("")) && seedOf("x") >= 0)
})
