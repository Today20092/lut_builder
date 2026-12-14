export type RGB = [number, number, number]
export type CubeTable = { size: number; table: Float64Array }

/** Tetrahedral sampling, red-fastest table. Clamp only the declared input boundary. */
export function applyCube(rgb: ArrayLike<number>, { size, table }: CubeTable): RGB {
  const scale = size - 1
  const maxIndex = size - 2
  const rIn = rgb[0] ?? 0
  const gIn = rgb[1] ?? 0
  const bIn = rgb[2] ?? 0
  // Clamp finite inputs to [0, 1]; non-finite input propagates NaN through table lookups.
  const p0 = (rIn < 0 ? 0 : rIn > 1 ? 1 : rIn) * scale
  const p1 = (gIn < 0 ? 0 : gIn > 1 ? 1 : gIn) * scale
  const p2 = (bIn < 0 ? 0 : bIn > 1 ? 1 : bIn) * scale

  const l0 = Math.min(Math.floor(p0), maxIndex)
  const l1 = Math.min(Math.floor(p1), maxIndex)
  const l2 = Math.min(Math.floor(p2), maxIndex)
  const fr = p0 - l0
  const fg = p1 - l1
  const fb = p2 - l2

  const s0 = 3
  const s1 = size * 3
  const s2 = size * s1
  const a = l0 * s0 + l1 * s1 + l2 * s2
  const d = a + s0 + s1 + s2

  let b: number
  let c: number
  let f0: number
  let f1: number
  let f2: number
  if (fr >= fg) {
    if (fg >= fb) {
      f0 = fr
      f1 = fg
      f2 = fb
      b = a + s0
      c = b + s1
    } else if (fr >= fb) {
      f0 = fr
      f1 = fb
      f2 = fg
      b = a + s0
      c = b + s2
    } else {
      f0 = fb
      f1 = fr
      f2 = fg
      b = a + s2
      c = b + s0
    }
  } else if (fr >= fb) {
    f0 = fg
    f1 = fr
    f2 = fb
    b = a + s1
    c = b + s0
  } else if (fg >= fb) {
    f0 = fg
    f1 = fb
    f2 = fr
    b = a + s1
    c = b + s2
  } else {
    f0 = fb
    f1 = fg
    f2 = fr
    b = a + s2
    c = b + s1
  }

  const w0 = 1 - f0
  const w1 = f0 - f1
  const w2 = f1 - f2
  const w3 = f2
  return [
    (table[a] as number) * w0 + (table[b] as number) * w1 + (table[c] as number) * w2 + (table[d] as number) * w3,
    (table[a + 1] as number) * w0 +
      (table[b + 1] as number) * w1 +
      (table[c + 1] as number) * w2 +
      (table[d + 1] as number) * w3,
    (table[a + 2] as number) * w0 +
      (table[b + 2] as number) * w1 +
      (table[c + 2] as number) * w2 +
      (table[d + 2] as number) * w3,
  ]
}
