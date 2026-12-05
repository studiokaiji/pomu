// The CPU opponent. It keeps the codes that still fit every result it has seen and guesses one of
// them at random. On easy it sometimes guesses any code it hasn't tried instead: it wastes turns,
// but every guess is new, so it still gets there.

import { allCodes, score, type Code, type Digits, type Score } from "./code.ts"
import { randomInt, type Random } from "./random.ts"

export type CpuLevel = "normal" | "easy"

export interface CpuOptions {
  digits: Digits
  level: CpuLevel
  /** `Math.random` by default. */
  random?: Random
}

export interface Cpu {
  readonly digits: Digits
  readonly level: CpuLevel
  /** The guess it wants to make next. It stays the same until `learn` is called. */
  next(): Code
  /** Takes the result of a guess, usually the one `next` gave. */
  learn(guess: Code, result: Score): void
  /** How many codes still fit every result so far: all of them at first, 1 once solved. */
  remaining(): number
}

/** How often the easy CPU guesses any untried code instead of one that fits. */
const EASY_WANDER = 0.3

function sameScore(a: Score, b: Score): boolean {
  return a.hit === b.hit && a.blow === b.blow
}

export function createCpu({ digits, level, random = Math.random }: CpuOptions): Cpu {
  const all = allCodes(digits)
  const guessed = new Set<Code>()
  let candidates: readonly Code[] = all
  let proposal: Code | null = null

  const untried = (codes: readonly Code[]) => codes.filter((code) => !guessed.has(code))

  function choose(): Code {
    const wander = level === "easy" && random() < EASY_WANDER
    let pool = wander ? untried(all) : untried(candidates)
    // Nothing fits only if the results contradict each other; fall back to any untried code.
    if (pool.length === 0) pool = untried(all)
    // Every code has been tried, which honest results never allow.
    return pool[randomInt(random, pool.length)] ?? all[0] ?? ""
  }

  return {
    digits,
    level,
    next() {
      proposal ??= choose()
      return proposal
    },
    learn(guess, result) {
      guessed.add(guess)
      proposal = null
      candidates = candidates.filter((code) => sameScore(score(code, guess), result))
    },
    remaining() {
      return candidates.length
    },
  }
}
