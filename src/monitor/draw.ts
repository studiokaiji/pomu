// Small helpers for writing text into a rect of the screen.

import { text, truncate, widthOf, type Frame, type StyleInput } from "tui"

export const MUTED: StyleInput = { dim: true }

/** Writes `value` cut to `width` columns; returns the column after it. */
export function put(frame: Frame, x: number, y: number, width: number, value: string, style: StyleInput = {}): number {
  if (width <= 0) return x
  const cut = truncate(value, width)
  text(frame, x, y, cut, style)
  return x + widthOf(cut)
}

/** Writes `value` cut to `width` columns, ending just before `right`. */
export function putRight(frame: Frame, right: number, y: number, width: number, value: string, style: StyleInput = {}) {
  if (width <= 0) return
  const cut = truncate(value, width)
  text(frame, right - widthOf(cut), y, cut, style)
}
