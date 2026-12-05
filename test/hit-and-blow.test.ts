import assert from "node:assert/strict"
import { test } from "node:test"
import { allCodes, isSolved, randomCode, score, validateCode } from "../src/game/code.ts"
import { mulberry32, randomInt } from "../src/game/random.ts"

test("score counts hits and blows", () => {
  assert.deepEqual(score("1234", "1234"), { hit: 4, blow: 0 })
  assert.deepEqual(score("1234", "5678"), { hit: 0, blow: 0 })
  assert.deepEqual(score("1234", "4321"), { hit: 0, blow: 4 })
  assert.deepEqual(score("1234", "1243"), { hit: 2, blow: 2 })
  assert.deepEqual(score("1234", "1567"), { hit: 1, blow: 0 })
  assert.deepEqual(score("1234", "5612"), { hit: 0, blow: 2 })
  assert.deepEqual(score("0123", "3210"), { hit: 0, blow: 4 })
  assert.deepEqual(score("012", "210"), { hit: 1, blow: 2 })
  assert.deepEqual(score("012", "012"), { hit: 3, blow: 0 })
  assert.deepEqual(score("012", "345"), { hit: 0, blow: 0 })
})

test("score is the same either way round", () => {
  const random = mulberry32(7)
  for (let i = 0; i < 500; i++) {
    const a = randomCode(4, random)
    const b = randomCode(4, random)
    assert.deepEqual(score(a, b), score(b, a))
  }
})

test("isSolved needs every digit to hit", () => {
  assert.equal(isSolved({ hit: 4, blow: 0 }, 4), true)
  assert.equal(isSolved({ hit: 3, blow: 0 }, 4), false)
  assert.equal(isSolved({ hit: 3, blow: 0 }, 3), true)
})

test("validateCode accepts distinct digits, leading zero included", () => {
  assert.deepEqual(validateCode("0123", 4), { ok: true, code: "0123" })
  assert.deepEqual(validateCode("987", 3), { ok: true, code: "987" })
})

test("validateCode says why a code is invalid", () => {
  const reason = (input: string, digits: 3 | 4) => {
    const result = validateCode(input, digits)
    return result.ok ? null : result.reason
  }
  assert.equal(reason("", 4), "length")
  assert.equal(reason("123", 4), "length")
  assert.equal(reason("12345", 4), "length")
  assert.equal(reason("0123", 3), "length")
  assert.equal(reason("12a4", 4), "not-digit")
  assert.equal(reason("12a", 4), "not-digit")
  assert.equal(reason(" 123", 4), "not-digit")
  assert.equal(reason("-123", 4), "not-digit")
  assert.equal(reason("１２３４", 4), "not-digit")
  assert.equal(reason("1123", 4), "repeat")
  assert.equal(reason("0000", 4), "repeat")
  assert.equal(reason("121", 3), "repeat")
})

test("allCodes lists every valid code once, in order", () => {
  for (const [digits, count, first, last] of [
    [4, 5040, "0123", "9876"],
    [3, 720, "012", "987"],
  ] as const) {
    const codes = allCodes(digits)
    assert.equal(codes.length, count)
    assert.equal(new Set(codes).size, count)
    assert.equal(codes[0], first)
    assert.equal(codes[codes.length - 1], last)
    assert.deepEqual([...codes].sort(), [...codes])
    for (const code of codes) assert.equal(validateCode(code, digits).ok, true)
    assert.equal(Object.isFrozen(codes), true)
  }
})

test("randomCode makes valid codes, the same ones for the same seed", () => {
  for (const digits of [3, 4] as const) {
    const random = mulberry32(42)
    const codes = Array.from({ length: 200 }, () => randomCode(digits, random))
    for (const code of codes) assert.equal(validateCode(code, digits).ok, true)
    const again = mulberry32(42)
    assert.deepEqual(Array.from({ length: 200 }, () => randomCode(digits, again)), codes)
  }
})

test("randomCode can start with any digit, zero included", () => {
  const random = mulberry32(3)
  const leading = new Set(Array.from({ length: 1000 }, () => randomCode(4, random).charAt(0)))
  assert.equal(leading.size, 10)
})

test("mulberry32 is repeatable and stays in [0, 1)", () => {
  const a = mulberry32(123)
  const b = mulberry32(123)
  const c = mulberry32(124)
  const fromA = Array.from({ length: 1000 }, a)
  assert.deepEqual(Array.from({ length: 1000 }, b), fromA)
  assert.notDeepEqual(Array.from({ length: 1000 }, c), fromA)
  for (const value of fromA) assert.ok(value >= 0 && value < 1)
})

test("randomInt stays in range even at the edges", () => {
  assert.equal(randomInt(() => 0, 10), 0)
  assert.equal(randomInt(() => 0.999999, 10), 9)
  assert.equal(randomInt(() => 1, 10), 9)
})
