// Characters: the pixel art for an agent, read from JSON and checked, with colors parsed once.
//
// Format (design/characters/<id>.json, and later user-made ones):
//   { id, name: { ja, en }, palette: { "<one char>": "#rrggbb" }, main: string[], child: string[] }
// Each string is one row of pixels, `.` is transparent, and the palette key `e` is an eye.

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

export type CharacterPart = "main" | "child"

export interface CharacterName {
  ja: string
  en: string
}

/** One part's pixels, row by row: `0xrrggbb`, or -1 where it's transparent. */
export interface PixelArt {
  width: number
  height: number
  /** Eyes open. */
  pixels: Int32Array
  /** Eyes closed: the top pixel of each eye drawn in the color beside it. */
  blink: Int32Array
}

export interface Character {
  id: string
  name: CharacterName
  /** The main agent. */
  main: PixelArt
  /** A sub-agent. */
  child: PixelArt
}

/** The largest each part may be, in pixels. */
export const PART_LIMITS: Record<CharacterPart, { width: number; height: number }> = {
  main: { width: 32, height: 32 },
  child: { width: 16, height: 16 },
}

const TRANSPARENT = "."
const EYE = "e"
const ID = /^[a-z0-9][a-z0-9_-]{0,31}$/
const COLOR = /^#[0-9a-fA-F]{6}$/
const PARTS: CharacterPart[] = ["main", "child"]

/** What's wrong with a character, every problem found. Rows are counted from 1. */
export class CharacterError extends Error {
  readonly problems: string[]

  constructor(problems: string[], source?: string) {
    super(problems.map((problem) => (source ? `${source}: ${problem}` : problem)).join("\n"))
    this.name = "CharacterError"
    this.problems = problems
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function quote(value: string): string {
  return JSON.stringify(value)
}

function checkName(value: unknown, problems: string[]): CharacterName {
  if (!isRecord(value)) {
    problems.push(`name must be an object with "ja" and "en"`)
    return { ja: "", en: "" }
  }
  const name = { ja: "", en: "" }
  for (const lang of ["ja", "en"] as const) {
    const text = value[lang]
    if (typeof text === "string" && text.trim()) name[lang] = text
    else problems.push(`name.${lang} must be a non-empty string`)
  }
  return name
}

function checkPalette(value: unknown, problems: string[]): Map<string, number> {
  const colors = new Map<string, number>()
  if (!isRecord(value)) {
    problems.push("palette must be an object of one-character keys and #rrggbb colors")
    return colors
  }
  for (const [key, color] of Object.entries(value)) {
    if (Array.from(key).length !== 1) {
      problems.push(`palette key ${quote(key)} must be one character`)
      continue
    }
    if (key === TRANSPARENT) {
      problems.push(`palette key "." is taken: it means transparent`)
      continue
    }
    if (typeof color !== "string" || !COLOR.test(color)) {
      problems.push(`palette ${quote(key)} is ${JSON.stringify(color) ?? "missing"}, expected #rrggbb`)
      continue
    }
    colors.set(key, Number.parseInt(color.slice(1), 16))
  }
  return colors
}

/** A part's rows as pixel keys, or null when it can't be read at all. */
function checkRows(
  part: CharacterPart,
  value: unknown,
  palette: Map<string, number>,
  problems: string[],
): string[][] | null {
  if (!Array.isArray(value) || value.length === 0) {
    problems.push(`${part} must be a non-empty array of strings, one per row`)
    return null
  }
  const limit = PART_LIMITS[part]
  const rows: string[][] = []
  let width = -1
  let ok = true
  const unknown = new Set<string>()
  value.forEach((row: unknown, index) => {
    const at = `${part} row ${index + 1}`
    if (typeof row !== "string") {
      problems.push(`${at} must be a string`)
      ok = false
      return
    }
    const keys = Array.from(row)
    if (keys.length === 0) {
      problems.push(`${at} is empty`)
      ok = false
      return
    }
    if (width < 0) width = keys.length
    else if (keys.length !== width) {
      problems.push(`${at} is ${keys.length} wide, expected ${width}`)
      ok = false
    }
    for (const key of keys) {
      if (key === TRANSPARENT || palette.has(key) || unknown.has(key)) continue
      unknown.add(key)
      problems.push(`unknown pixel ${quote(key)} at ${at}`)
      ok = false
    }
    rows.push(keys)
  })
  if (width > limit.width) {
    problems.push(`${part} is ${width} wide, at most ${limit.width}`)
    ok = false
  }
  if (value.length > limit.height) {
    problems.push(`${part} is ${value.length} tall, at most ${limit.height}`)
    ok = false
  }
  if (ok && rows.every((keys) => keys.every((key) => key === TRANSPARENT))) {
    problems.push(`${part} has no visible pixels`)
    ok = false
  }
  return ok ? rows : null
}

/** The color a closed eye's top pixel takes: the nearest non-eye pixel to its left, else to its right. */
function besideEye(rows: string[][], palette: Map<string, number>, x: number, y: number): number {
  const row = rows[y] ?? []
  for (const step of [-1, 1]) {
    let at = x + step
    while (row[at] === EYE) at += step
    const key = row[at]
    if (key !== undefined && key !== TRANSPARENT) return palette.get(key) ?? -1
  }
  return palette.get(EYE) ?? -1
}

function toPixelArt(rows: string[][], palette: Map<string, number>): PixelArt {
  const height = rows.length
  const width = rows[0]?.length ?? 0
  const pixels = new Int32Array(width * height).fill(-1)
  const blink = new Int32Array(width * height).fill(-1)
  for (let y = 0; y < height; y++) {
    const row = rows[y] ?? []
    for (let x = 0; x < width; x++) {
      const key = row[x] ?? TRANSPARENT
      if (key === TRANSPARENT) continue
      const color = palette.get(key) ?? -1
      pixels[y * width + x] = color
      // An eye shrinks to its bottom pixel: each eye pixel with another below it takes the color beside it.
      const closes = key === EYE && rows[y + 1]?.[x] === EYE
      blink[y * width + x] = closes ? besideEye(rows, palette, x, y) : color
    }
  }
  return { width, height, pixels, blink }
}

/**
 * Checks a character read from JSON and turns it into pixels. Throws a `CharacterError` listing
 * every problem; `source`, such as a file name, starts each line of its message.
 */
export function parseCharacter(value: unknown, source?: string): Character {
  if (!isRecord(value)) throw new CharacterError(["a character must be a JSON object"], source)
  const problems: string[] = []

  let id = ""
  if (typeof value.id !== "string") problems.push("id must be a string")
  else if (!ID.test(value.id)) {
    problems.push(`id ${quote(value.id)} must be 1 to 32 of a-z, 0-9, "-" and "_", starting with a letter or digit`)
  }
  else id = value.id

  const name = checkName(value.name, problems)
  const palette = checkPalette(value.palette, problems)
  const rows = PARTS.map((part) => checkRows(part, value[part], palette, problems))
  const [main, child] = rows
  if (problems.length > 0 || !main || !child) throw new CharacterError(problems, source)

  return { id, name, main: toPixelArt(main, palette), child: toPixelArt(child, palette) }
}

/** Reads and checks a character file. Throws a `CharacterError` when it isn't JSON or isn't valid. */
export function readCharacter(path: string, source = path): Character {
  const text = readFileSync(path, "utf8")
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    throw new CharacterError([`not valid JSON: ${(error as Error).message}`], source)
  }
  return parseCharacter(value, source)
}

/** Where the built-in characters are. */
export const BUILTIN_DIR = fileURLToPath(new URL("../../design/characters/", import.meta.url))

/** The characters that come with pomu, by id. */
export function loadBuiltinCharacters(dir = BUILTIN_DIR): Character[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => readCharacter(join(dir, file), file))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}
