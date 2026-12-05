import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"
import { CharacterError, loadBuiltinCharacters, parseCharacter, readCharacter } from "../src/sprite/character.ts"

const root = mkdtempSync(join(tmpdir(), "pomu-sprite-test-"))
after(() => rmSync(root, { recursive: true, force: true }))

/** A small valid character, with `change` applied over it. */
function sample(change: Record<string, unknown> = {}) {
  return {
    id: "blob",
    name: { ja: "ぶろぶ", en: "Blob" },
    palette: { o: "#102030", w: "#FFFFFF", e: "#000000" },
    main: [".oo.", "oeeo", "oeeo", "owwo"],
    child: [".o.", "oeo"],
    ...change,
  }
}

function problemsOf(value: unknown): string[] {
  try {
    parseCharacter(value)
  } catch (error) {
    assert.ok(error instanceof CharacterError)
    return error.problems
  }
  assert.fail("expected a CharacterError")
}

test("a valid character becomes pixels, with colors parsed and . transparent", () => {
  const character = parseCharacter(sample())
  assert.equal(character.id, "blob")
  assert.deepEqual(character.name, { ja: "ぶろぶ", en: "Blob" })
  assert.equal(character.main.width, 4)
  assert.equal(character.main.height, 4)
  assert.equal(character.child.width, 3)
  assert.equal(character.child.height, 2)
  assert.deepEqual([...character.main.pixels.slice(0, 4)], [-1, 0x102030, 0x102030, -1])
  assert.equal(character.main.pixels[3 * 4 + 1], 0xffffff)
  assert.equal(character.main.pixels[1 * 4 + 1], 0x000000)
})

test("a row of the wrong width names the part, the row and both widths", () => {
  const main = ["oooooooooooooooo", "oooooooooooooooo", "ooooooooooooooo", "oooooooooooooooo"]
  assert.deepEqual(problemsOf(sample({ main })), ["main row 3 is 15 wide, expected 16"])
})

test("an unknown pixel names the pixel and the first row it's in", () => {
  const problems = problemsOf(sample({ main: [".oo.", "oxxo", "oxeo", "owwo"] }))
  assert.deepEqual(problems, ['unknown pixel "x" at main row 2'])
})

test("palette keys must be one character and colors #rrggbb", () => {
  const problems = problemsOf(sample({ palette: { o: "red", w: "#fff", e: "#000000", ab: "#000000", ".": "#000000" } }))
  assert.deepEqual(problems.slice(0, 4), [
    'palette "o" is "red", expected #rrggbb',
    'palette "w" is "#fff", expected #rrggbb',
    'palette key "ab" must be one character',
    'palette key "." is taken: it means transparent',
  ])
})

test("parts have size limits: 32×32 for main and 16×16 for child", () => {
  const wide = ["o".repeat(33)]
  const tall = Array.from({ length: 17 }, () => "o")
  assert.deepEqual(problemsOf(sample({ main: wide })), ["main is 33 wide, at most 32"])
  assert.deepEqual(problemsOf(sample({ child: tall })), ["child is 17 tall, at most 16"])
  assert.doesNotThrow(() => parseCharacter(sample({ main: Array.from({ length: 32 }, () => "o".repeat(32)) })))
})

test("missing or mistyped fields each get a problem, all at once", () => {
  const problems = problemsOf({ id: "Has Space", name: { ja: "名前" }, palette: [], main: "oo", child: [".", 3] })
  assert.deepEqual(problems, [
    'id "Has Space" must be 1 to 32 of a-z, 0-9, "-" and "_", starting with a letter or digit',
    "name.en must be a non-empty string",
    "palette must be an object of one-character keys and #rrggbb colors",
    "main must be a non-empty array of strings, one per row",
    "child row 2 must be a string",
  ])
  assert.deepEqual(problemsOf([]), ["a character must be a JSON object"])
  assert.deepEqual(problemsOf(sample({ child: ["...", "..."] })), ["child has no visible pixels"])
  assert.deepEqual(problemsOf(sample({ child: ["o", ""] })), ["child row 2 is empty"])
})

test("the message starts each problem with the source", () => {
  assert.throws(
    () => parseCharacter(sample({ main: ["oo", "o"] }), "blob.json"),
    (error: unknown) => error instanceof CharacterError && error.message === "blob.json: main row 2 is 1 wide, expected 2",
  )
})

test("readCharacter reads a file and reports broken JSON", () => {
  const good = join(root, "blob.json")
  writeFileSync(good, JSON.stringify(sample()))
  assert.equal(readCharacter(good).id, "blob")

  const broken = join(root, "broken.json")
  writeFileSync(broken, "{ not json")
  assert.throws(() => readCharacter(broken, "broken.json"), /^CharacterError: broken\.json: not valid JSON/)
})

test("the 7 built-in characters load, sorted by id, and fit the spec's sizes", () => {
  const characters = loadBuiltinCharacters()
  assert.deepEqual(
    characters.map((character) => character.id),
    ["cat", "chick", "frog", "ghost", "hamster", "mochi", "penguin"],
  )
  for (const character of characters) {
    assert.ok(character.name.ja && character.name.en, character.id)
    assert.ok(character.main.width <= 16 && character.main.height <= 16, character.id)
    assert.ok(character.child.width <= 8 && character.child.height <= 8, character.id)
    // Every main has two-pixel eyes, so it can blink.
    assert.ok(character.main.pixels.some((color, i) => color !== character.main.blink[i]), character.id)
  }
})
