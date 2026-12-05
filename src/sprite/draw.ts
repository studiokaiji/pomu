// Puts a character on a tui canvas in a pose, with its bubble. The canvas should be `blocks`, so
// each pixel is half a cell and about square.

import type { Canvas } from "tui"
import type { Character, CharacterPart, PixelArt } from "./character.ts"
import { MAX_RISE, MAX_SWAY, type Bubble, type Pose } from "./motion.ts"

/** A rectangle of pixels. */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

const STILL: Pose = { dx: 0, dy: 0, eyesClosed: false, bubble: null }

// A rounded box with a tail on its left, and a 5×5 glyph inside: `w` is the box, `#` the glyph.
const BUBBLE_ART = [
  "..wwwww.",
  ".w#####w",
  ".w#####w",
  ".w#####w",
  ".w#####w",
  "ww#####w",
  "..wwwww.",
]
const GLYPHS: Record<Bubble, string[]> = {
  "?": [
    ".###.",
    "#...#",
    "..##.",
    ".....",
    "..#..",
  ],
  z: [
    "#####",
    "...#.",
    "..#..",
    ".#...",
    "#####",
  ],
}
const BUBBLE_FILL = 0xf6f3fb
const GLYPH_COLORS: Record<Bubble, number> = { "?": 0xd9467a, z: 0x7a70a0 }

export const BUBBLE_WIDTH = 8
export const BUBBLE_HEIGHT = 7

/** A bubble's pixels, built once: -1 where it's transparent. */
function bubblePixels(bubble: Bubble): Int32Array {
  const glyph = GLYPHS[bubble]
  const pixels = new Int32Array(BUBBLE_WIDTH * BUBBLE_HEIGHT).fill(-1)
  for (let y = 0; y < BUBBLE_HEIGHT; y++) {
    for (let x = 0; x < BUBBLE_WIDTH; x++) {
      const key = BUBBLE_ART[y]?.[x]
      if (key === "w") pixels[y * BUBBLE_WIDTH + x] = BUBBLE_FILL
      if (key === "#") pixels[y * BUBBLE_WIDTH + x] = glyph[y - 1]?.[x - 2] === "#" ? GLYPH_COLORS[bubble] : BUBBLE_FILL
    }
  }
  return pixels
}

const BUBBLES: Record<Bubble, Int32Array> = { "?": bubblePixels("?"), z: bubblePixels("z") }

function blit(canvas: Canvas, pixels: Int32Array, width: number, height: number, left: number, top: number) {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = pixels[y * width + x] ?? -1
      if (color >= 0) canvas.set(left + x, top + y, color)
    }
  }
}

/** Draws a bubble with its top left at a pixel. */
export function drawBubble(canvas: Canvas, bubble: Bubble, x: number, y: number): void {
  blit(canvas, BUBBLES[bubble], BUBBLE_WIDTH, BUBBLE_HEIGHT, Math.floor(x), Math.floor(y))
}

/** Where a bubble goes for art drawn at (0, 0): beside its top right. It stays put as the art moves. */
export function bubbleAt(art: PixelArt): { x: number; y: number } {
  return { x: art.width, y: -MAX_RISE }
}

/**
 * Draws pixel art with its top left at (x, y) before the pose moves it. Transparent pixels leave
 * the canvas as it was.
 */
export function drawArt(canvas: Canvas, art: PixelArt, x: number, y: number, pose: Pose = STILL): void {
  const left = Math.floor(x)
  const top = Math.floor(y)
  const pixels = pose.eyesClosed ? art.blink : art.pixels
  blit(canvas, pixels, art.width, art.height, left + pose.dx, top + pose.dy)
  if (pose.bubble) {
    const at = bubbleAt(art)
    drawBubble(canvas, pose.bubble, left + at.x, top + at.y)
  }
}

/** Draws a character's `main` or `child` art; see `drawArt`. */
export function drawCharacter(
  canvas: Canvas,
  character: Character,
  part: CharacterPart,
  x: number,
  y: number,
  pose: Pose = STILL,
): void {
  drawArt(canvas, character[part], x, y, pose)
}

/**
 * Every pixel `drawArt` can touch for this art in any pose, bubble included, relative to the
 * (x, y) it's drawn at: what a layout keeps free around it. `x` and `y` are 0 or less.
 */
export function footprintOf(art: PixelArt): Box {
  const bubble = bubbleAt(art)
  const left = -MAX_SWAY
  const top = Math.min(-MAX_RISE, bubble.y)
  const right = Math.max(art.width + MAX_SWAY, bubble.x + BUBBLE_WIDTH)
  const bottom = Math.max(art.height, bubble.y + BUBBLE_HEIGHT)
  return { x: left, y: top, width: right - left, height: bottom - top }
}
