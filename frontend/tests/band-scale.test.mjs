import assert from "node:assert/strict"
import test from "node:test"
import { bandLabels, formatBandRange } from "../src/bandScale.ts"

const bands = (...stops) => stops.map((stop) => ({ stop, width: 0.25, color: "#ffffff" }))
const stops = { band_mode: "stops", fill_mode: false }

test("band ranges name their signed limits, units and open Fill ends", () => {
  assert.equal(formatBandRange({ ...stops, bands: bands(0) }, 0), "−0.25 to +0.25 stops")
  assert.equal(formatBandRange({ ...stops, band_mode: "ire", bands: bands(40) }, 0), "39.75 to 40.25 IRE")
  const fill = { ...stops, fill_mode: true, bands: bands(-1, 0, 2) }
  assert.deepEqual(
    [0, 1, 2].map((index) => formatBandRange(fill, index)),
    ["−∞ to −1 stops", "−1 to 0 stops", "0 to +∞ stops"],
  )
})

test("scale numbers skip crowded and off-scale bands but keep the selection", () => {
  const shown = (setup, selected) =>
    bandLabels(setup, selected, -7, 7)
      .map(({ index }) => index)
      .sort()
  assert.deepEqual(shown({ ...stops, bands: bands(-2, 0, 2, 9) }, 0), [0, 1, 2])
  assert.deepEqual(shown({ ...stops, bands: bands(0, 0.2, 2) }, 0), [0, 2])
  assert.deepEqual(shown({ ...stops, bands: bands(0, 0.2, 2) }, 1), [1, 2])
})

test("Fill numbers sit in the middle of each visible zone", () => {
  const fill = { ...stops, fill_mode: true, bands: bands(-3, 1, 4) }
  assert.deepEqual(
    bandLabels(fill, 0, -7, 7).map(({ index, position }) => [index, Number(position.toFixed(1))]),
    [
      [0, 14.3],
      [1, 42.9],
      [2, 78.6],
    ],
  )
})
