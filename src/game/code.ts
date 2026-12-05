// Hit & Blow codes: digits 0-9 with no repeats, scored by hits and blows.

import { randomInt, type Random } from "./random.ts"

/** A code as a string of distinct digits, such as `"0123"`. A leading zero is fine. */
export type Code = string

/** How many digits a code has: 4 normally, 3 in easy mode. */
export type Digits = 3 | 4

export const DEFAULT_DIGITS: Digits = 4

/**
 * - `hit`: right digit in the right place
 * - `blow`: right digit in the wrong place
 */
export interface Score {
  hit: number
  blow: number
}

/**
 * Why a code isn't valid, checked in this order:
 * - `not-digit`: it has something other than 0-9
 * - `length`: it has the wrong number of digits
 * - `repeat`: a digit appears twice
 */
export type InvalidReason = "not-digit" | "length" | "repeat"

export type Validation = { ok: true; code: Code } | { ok: false; reason: InvalidReason }

const DIGITS = "0123456789"

/** Scores a guess against a secret. Both must be valid codes of the same length. */
export function score(secret: Code, guess: Code): Score {
  let hit = 0
  let blow = 0
  for (let i = 0; i < guess.length; i++) {
    const digit = guess.charAt(i)
    if (secret.charAt(i) === digit) hit++
    else if (secret.includes(digit)) blow++
  }
  return { hit, blow }
}

/** True when every digit is a hit. */
export function isSolved(result: Score, digits: Digits): boolean {
  return result.hit === digits
}

export function validateCode(input: string, digits: Digits): Validation {
  if (!/^[0-9]*$/.test(input)) return { ok: false, reason: "not-digit" }
  if (input.length !== digits) return { ok: false, reason: "length" }
  if (new Set(input).size !== input.length) return { ok: false, reason: "repeat" }
  return { ok: true, code: input }
}

export function randomCode(digits: Digits, random: Random = Math.random): Code {
  const pool = [...DIGITS]
  let code = ""
  for (let i = 0; i < digits; i++) code += pool.splice(randomInt(random, pool.length), 1).join("")
  return code
}

const cache = new Map<Digits, readonly Code[]>()

function permutations(digits: number, prefix: string, out: Code[]): Code[] {
  if (prefix.length === digits) {
    out.push(prefix)
    return out
  }
  for (const digit of DIGITS) if (!prefix.includes(digit)) permutations(digits, prefix + digit, out)
  return out
}

/** Every valid code, in ascending order: 5040 for 4 digits, 720 for 3. Shared and frozen. */
export function allCodes(digits: Digits): readonly Code[] {
  let codes = cache.get(digits)
  if (!codes) {
    codes = Object.freeze(permutations(digits, "", []))
    cache.set(digits, codes)
  }
  return codes
}
