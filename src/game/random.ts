// Random numbers for the game. Everything that needs them takes the source as a parameter, so a
// test can pass a seeded one and get the same game every time.

/** A number in [0, 1), like `Math.random`. */
export type Random = () => number

/** A small seeded generator (mulberry32): the same seed gives the same sequence. */
export function mulberry32(seed: number): Random {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** An integer in [0, n), safe even if the source returns exactly 1. */
export function randomInt(random: Random, n: number): number {
  return Math.min(Math.max(Math.floor(random() * n), 0), n - 1)
}
