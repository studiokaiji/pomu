// Reads what was added to a file since the last read, as whole lines.

import { closeSync, openSync, readSync, statSync } from "node:fs"
import { StringDecoder } from "node:string_decoder"

export interface TailRead {
  lines: string[]
  /** The file was replaced or cut short: everything read before no longer holds. */
  reset: boolean
}

export function createTail(path: string) {
  let offset = 0
  let inode = -1
  let partial = ""
  let decoder = new StringDecoder("utf8")

  return {
    read(): TailRead {
      let size: number
      let ino: number
      try {
        const stat = statSync(path)
        size = stat.size
        ino = stat.ino
      } catch {
        return { lines: [], reset: false }
      }
      let reset = false
      if ((inode !== -1 && ino !== inode) || size < offset) {
        offset = 0
        partial = ""
        decoder = new StringDecoder("utf8")
        reset = true
      }
      inode = ino
      if (size === offset) return { lines: [], reset }
      const buffer = Buffer.alloc(size - offset)
      const fd = openSync(path, "r")
      let read = 0
      try {
        read = readSync(fd, buffer, 0, buffer.length, offset)
      } finally {
        closeSync(fd)
      }
      offset += read
      const lines = (partial + decoder.write(buffer.subarray(0, read))).split("\n")
      partial = lines.pop() ?? ""
      return { lines: lines.filter((line) => line.length > 0), reset }
    },
  }
}
