import catalog from "../../src/lut_builder/catalog.json" with { type: "json" }
import { applyExposurePreset } from "../src/editor.ts"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import test from "node:test"

import { generateCube } from "../src/lutEngine.ts"

const repoRoot = fileURLToPath(new URL("../../", import.meta.url))
const fixture = JSON.parse(
  await readFile(new URL("./fixtures/lut-engine-python-reference.json", import.meta.url), "utf8"),
)
const setups = Object.keys(fixture.cases).map((profileTarget) => {
  const [profile, target] = profileTarget.split("|")
  return {
    profile,
    target,
    cube_size: 17,
    bands: [],
    band_mode: "stops",
    fill_mode: false,
    low_signal_warning: false,
    low_signal_hex: "",
    high_signal_warning: false,
    high_signal_hex: "",
    monochrome: false,
    legal_range: false,
    output: "parity.cube",
  }
})
// Warnings on for every camera, so each profile's floor/ceiling must match data.py.
for (const setup of setups.slice()) {
  setups.push({
    ...setup,
    low_signal_warning: true,
    low_signal_hex: "#0000ff",
    high_signal_warning: true,
    high_signal_hex: "#ff0000",
  })
}
for (const reference of Object.values(fixture.behavior)) {
  setups.push({ ...setups[0], ...reference.setup })
}

// Band edges and fill boundaries that land exactly on grey nodes of the 33 grid.
for (const { profile } of setups.slice(0, Object.keys(fixture.cases).length).filter((s) => s.target === "Rec.709")) {
  const edges = { ...setups[0], profile, cube_size: 33, band_mode: "ire", ire_basis: "camera" }
  const colors = ["#0000ff", "#00ff00", "#ffff00", "#ff00ff", "#00ffff", "#ff8000", "#8000ff", "#ff0000"]
  setups.push({
    ...edges,
    fill_mode: true,
    bands: colors.map((color, index) => ({ stop: (index + 1) * 12.5, width: 0, color })),
  })
  // Two sets with gaps, so every edge borders an unpainted zone.
  for (const first of [6.25, 12.5])
    setups.push({
      ...edges,
      bands: colors.slice(0, 7).map((color, index) => ({ stop: first + index * 12.5, width: 3.125, color })),
    })
}
setups.push({ ...setups[0], cube_size: 65 })

const sony = setups.find((s) => s.profile === "Sony S-Log3" && s.target === "Rec.709")
assert.ok(sony)
for (const id of Object.keys(catalog))
  setups.push({ ...applyExposurePreset({ ...sony, cube_size: 33 }, [], id), presetId: id })

function cubeRows(cube) {
  const lines = cube.trimEnd().split("\n")
  const sizeLine = lines.findIndex((line) => line.startsWith("LUT_3D_SIZE "))
  assert.notEqual(sizeLine, -1)
  return lines
    .slice(sizeLine + 1)
    .filter((line) => /^[-+\d.]/.test(line))
    .map((line) => line.trim().split(/\s+/).map(Number))
}

test("every browser LUT node matches Python across cameras, targets, and diagnostic modes", async () => {
  const python = spawnSync("uv", ["run", "--locked", "python", "frontend/tests/python-lut-reference.py"], {
    cwd: repoRoot,
    input: JSON.stringify(setups),
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
  })
  assert.equal(python.status, 0, `Python LUT reference generation failed:\n${python.stderr}`)
  const references = JSON.parse(python.stdout)

  for (const [setupIndex, setup] of setups.entries()) {
    const actual = cubeRows(await generateCube(setup))
    const expected = references[setupIndex]
    assert.equal(actual.length, expected.length, `${setup.profile} / ${setup.target}: node count`)
    for (const [nodeIndex, channels] of actual.entries()) {
      assert.equal(channels.length, 3)
      for (const [channelIndex, value] of channels.entries()) {
        assert.ok(
          Math.abs(value - expected[nodeIndex][channelIndex]) <= 0.000001,
          `${setup.profile} / ${setup.target}, node ${nodeIndex}, channel ${channelIndex}: ${value} vs ${expected[nodeIndex][channelIndex]}`,
        )
      }
    }
  }
})
