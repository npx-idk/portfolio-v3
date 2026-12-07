import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const css = readFileSync(path.join(__dirname, "../../app/rustly/rustly.css"), "utf8")
const light = css.slice(css.indexOf(".rustly {"), css.indexOf(".dark .rustly {"))
const dark = css.slice(css.indexOf(".dark .rustly {"))

function token(block: string, name: string): string {
  const m = new RegExp(`${name}:\\s*([^;]+);`).exec(block)
  if (!m) throw new Error(`no ${name}`)
  return m[1].trim()
}

type Rgba = [number, number, number, number]
function parse(v: string): Rgba {
  if (v.startsWith("#")) return [0, 2, 4].map((i) => parseInt(v.slice(1 + i, 3 + i), 16)).concat(1) as Rgba
  const m = /rgb\((\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)\)/.exec(v)
  if (!m) throw new Error(`can't parse ${v}`)
  return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])]
}
const over = (top: Rgba, base: Rgba): Rgba =>
  [0, 1, 2].map((i) => top[i] * top[3] + base[i] * (1 - top[3])).concat(1) as Rgba
const lum = ([r, g, b]: Rgba) => {
  const c = [r, g, b].map((x) => {
    const s = x / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const contrast = (a: Rgba, b: Rgba) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

describe("compiler red on the error card", () => {
  for (const [mode, block] of [["light", light], ["dark", dark]] as const) {
    it(`${mode}: --r-error on the tinted paper is at least 4.5:1`, () => {
      const ground = over(parse(token(block, "--r-error-tint")), parse(token(block, "--r-paper")))
      expect(contrast(parse(token(block, "--r-error")), ground)).toBeGreaterThanOrEqual(4.5)
    })
  }
})
