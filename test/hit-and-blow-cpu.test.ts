import assert from "node:assert/strict"
import { test } from "node:test"
import { allCodes, isSolved, randomCode, score, type Code, type Digits } from "../src/game/code.ts"
import { createCpu, type Cpu, type CpuLevel } from "../src/game/cpu.ts"
import { mulberry32, type Random } from "../src/game/random.ts"

const GAMES = 300

/** Lets the CPU guess until it solves the secret. Stops after every code has been tried. */
function solve(cpu: Cpu, secret: Code) {
  const guesses: Code[] = []
  let slowestMs = 0
  for (let i = 0; i < allCodes(cpu.digits).length; i++) {
    const startedAt = performance.now()
    const guess = cpu.next()
    const result = score(secret, guess)
    cpu.learn(guess, result)
    slowestMs = Math.max(slowestMs, performance.now() - startedAt)
    guesses.push(guess)
    if (isSolved(result, cpu.digits)) return { solved: true, guesses, slowestMs }
  }
  return { solved: false, guesses, slowestMs }
}

function playMany(digits: Digits, level: CpuLevel, seed: number) {
  const random = mulberry32(seed)
  const counts: number[] = []
  let slowestMs = 0
  for (let i = 0; i < GAMES; i++) {
    const secret = randomCode(digits, random)
    const run = solve(createCpu({ digits, level, random }), secret)
    assert.equal(run.solved, true, `${level} CPU did not solve ${secret}`)
    assert.equal(run.guesses[run.guesses.length - 1], secret)
    assert.equal(new Set(run.guesses).size, run.guesses.length, `${level} CPU repeated a guess`)
    counts.push(run.guesses.length)
    slowestMs = Math.max(slowestMs, run.slowestMs)
  }
  const average = counts.reduce((sum, n) => sum + n, 0) / counts.length
  return { average, max: Math.max(...counts), slowestMs }
}

function describe(stats: { average: number; max: number; slowestMs: number }) {
  return `average ${stats.average.toFixed(2)} guesses, max ${stats.max}, slowest guess ${stats.slowestMs.toFixed(2)} ms`
}

test("normal CPU solves every 4-digit secret within 10 guesses, quickly", (t) => {
  const stats = playMany(4, "normal", 2026)
  t.diagnostic(`normal, 4 digits, ${GAMES} games: ${describe(stats)}`)
  assert.ok(stats.max <= 10)
  assert.ok(stats.average < 6.5)
  assert.ok(stats.slowestMs < 50)
})

test("normal CPU solves 3-digit secrets too", (t) => {
  const stats = playMany(3, "normal", 2026)
  t.diagnostic(`normal, 3 digits, ${GAMES} games: ${describe(stats)}`)
  assert.ok(stats.max <= 10)
})

test("easy CPU always solves, just more slowly", (t) => {
  for (const digits of [4, 3] as const) {
    const easy = playMany(digits, "easy", 2026)
    const normal = playMany(digits, "normal", 2026)
    t.diagnostic(`easy, ${digits} digits, ${GAMES} games: ${describe(easy)}`)
    assert.ok(easy.average > normal.average)
  }
})

test("next stays the same until learn", () => {
  const cpu = createCpu({ digits: 4, level: "easy", random: mulberry32(1) })
  const first = cpu.next()
  assert.equal(cpu.next(), first)
  cpu.learn(first, score("9876", first))
  assert.notEqual(cpu.next(), first)
})

test("remaining shrinks with each result and ends at 1", () => {
  const cpu = createCpu({ digits: 4, level: "normal", random: mulberry32(5) })
  assert.equal(cpu.remaining(), 5040)
  const secret = "5091"
  let last = cpu.remaining()
  for (;;) {
    const guess = cpu.next()
    const result = score(secret, guess)
    cpu.learn(guess, result)
    assert.ok(cpu.remaining() <= last)
    assert.ok(cpu.remaining() >= 1)
    last = cpu.remaining()
    if (isSolved(result, 4)) break
  }
  assert.equal(cpu.remaining(), 1)
  assert.equal(createCpu({ digits: 3, level: "normal" }).remaining(), 720)
})

test("normal CPU only guesses codes that fit every result so far", () => {
  const random = mulberry32(11)
  for (let game = 0; game < 50; game++) {
    const secret = randomCode(4, random)
    const cpu = createCpu({ digits: 4, level: "normal", random })
    const history: { guess: Code; hit: number; blow: number }[] = []
    for (;;) {
      const guess = cpu.next()
      for (const past of history) assert.deepEqual(score(guess, past.guess), { hit: past.hit, blow: past.blow })
      const result = score(secret, guess)
      cpu.learn(guess, result)
      history.push({ guess, ...result })
      if (isSolved(result, 4)) break
    }
  }
})

test("contradictory results don't break it: it never repeats until every code is tried", () => {
  const random: Random = mulberry32(8)
  const cpu = createCpu({ digits: 3, level: "normal", random })
  const seen = new Set<Code>()
  for (let i = 0; i < 720; i++) {
    const guess = cpu.next()
    assert.equal(seen.has(guess), false)
    seen.add(guess)
    cpu.learn(guess, { hit: 0, blow: 0 })
  }
  assert.equal(seen.size, 720)
  assert.equal(cpu.remaining(), 0)
  assert.equal(typeof cpu.next(), "string")
})

test("same seed, same guesses", () => {
  const guesses = (seed: number) => solve(createCpu({ digits: 4, level: "easy", random: mulberry32(seed) }), "2468").guesses
  assert.deepEqual(guesses(9), guesses(9))
})
