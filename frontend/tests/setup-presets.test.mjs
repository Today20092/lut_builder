import assert from "node:assert/strict"
import test from "node:test"
import { Effect } from "effect"

import { deleteSetupPreset, readSetupPresets, replaceSetupPresets, saveSetupPreset } from "../src/setupPresets.ts"
import { decodeSetup } from "../src/setupSchema.ts"

function storage(initial = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
}

const setup = {
  profile: "Sony S-Log3",
  target: "Rec.709",
  cube_size: 17,
  bands: [],
  band_mode: "stops",
  fill_mode: false,
  low_signal_warning: false,
  low_signal_hex: "#5b21b6",
  high_signal_warning: false,
  high_signal_hex: "#dc2626",
  monochrome: true,
  legal_range: false,
  output: "setup.cube",
}

test("named setup presets persist separately and replace names case-insensitively", async () => {
  const local = storage()
  await Effect.runPromise(saveSetupPreset(() => local, "Interview", setup))
  const replaced = await Effect.runPromise(saveSetupPreset(() => local, " interview ", { ...setup, cube_size: 33 }))

  assert.equal(replaced.length, 1)
  assert.equal((await Effect.runPromise(readSetupPresets(() => local)))[0].setup.cube_size, 33)
  await assert.rejects(
    Effect.runPromise(readSetupPresets(() => storage({ "lut-builder.named-setups.v1": "not json" }))),
  )
  await assert.rejects(
    Effect.runPromise(
      readSetupPresets(() =>
        storage({
          "lut-builder.named-setups.v1": JSON.stringify([{ name: "Broken", setup: { ...setup, cube_size: 32 } }]),
        }),
      ),
    ),
  )
  assert.deepEqual(await Effect.runPromise(deleteSetupPreset(() => local, "Interview")), [])
})

test("named setup presets require a name and report storage failures", async () => {
  await assert.rejects(Effect.runPromise(saveSetupPreset(() => storage(), "  ", setup)), /name/)
  await assert.rejects(
    Effect.runPromise(
      readSetupPresets(() => ({
        getItem() {
          throw new Error("blocked")
        },
      })),
    ),
    /Browser storage may be unavailable/,
  )
  await assert.rejects(
    Effect.runPromise(
      saveSetupPreset(
        () => ({
          getItem: () => null,
          setItem() {
            throw new Error("blocked")
          },
        }),
        "Interview",
        setup,
      ),
    ),
    /Browser storage may be unavailable/,
  )
})

test("invalid setups are refused before they can damage the saved library", async () => {
  const local = storage()
  await Effect.runPromise(saveSetupPreset(() => local, "Good", setup))
  const before = local.getItem("lut-builder.named-setups.v1")
  for (const [changes, reason] of [
    [{ bands: [{ stop: 0, width: 0.3, color: "#12" }] }, /Correct this setup value.*hex color/],
    [{ bands: [{ stop: 0, width: -1, color: "#112233" }] }, /Correct this setup value.*width/],
    [{ low_signal_warning: true, low_signal_hex: "" }, /Correct this setup value.*low_signal_hex/],
  ])
    await assert.rejects(Effect.runPromise(saveSetupPreset(() => local, "Bad", { ...setup, ...changes })), reason)
  assert.equal(local.getItem("lut-builder.named-setups.v1"), before)
})

test("saving and deleting keep setups another tab stored, and never overwrite an unreadable library", async () => {
  const names = (presets) => presets.map((preset) => preset.name)
  const local = storage()
  await Effect.runPromise(saveSetupPreset(() => local, "First tab", setup))
  await Effect.runPromise(saveSetupPreset(() => local, "Second tab", setup))
  assert.deepEqual(names(await Effect.runPromise(readSetupPresets(() => local))), ["First tab", "Second tab"])
  assert.deepEqual(names(await Effect.runPromise(deleteSetupPreset(() => local, "First tab"))), ["Second tab"])

  local.setItem("lut-builder.named-setups.v1", "damaged")
  await assert.rejects(Effect.runPromise(saveSetupPreset(() => local, "Third", setup)), /Could not read saved setups/)
  await assert.rejects(Effect.runPromise(deleteSetupPreset(() => local, "Second tab")), /Could not read saved setups/)
  assert.equal(local.getItem("lut-builder.named-setups.v1"), "damaged")
  assert.deepEqual(await Effect.runPromise(replaceSetupPresets(() => local, [])), [])
  assert.deepEqual(await Effect.runPromise(readSetupPresets(() => local)), [])
})

test("a library changed while a save is checking it is read again", async () => {
  const local = storage()
  await Effect.runPromise(saveSetupPreset(() => local, "Late", setup))
  const late = local.getItem("lut-builder.named-setups.v1")
  local.setItem("lut-builder.named-setups.v1", "[]")
  let reads = 0
  const racing = {
    ...local,
    getItem(key) {
      const value = local.getItem(key)
      if (++reads === 1) local.setItem(key, late)
      return value
    },
  }
  const saved = await Effect.runPromise(saveSetupPreset(() => racing, "Mine", setup))
  assert.deepEqual(
    saved.map((preset) => preset.name),
    ["Late", "Mine"],
  )
})

test("named library envelope and every entry are validated without silent dropping", async () => {
  for (const value of [
    { version: 1, presets: [] },
    { version: 2, presets: {} },
    [{ name: 42, setup }],
    [{ name: "  ", setup }],
    [null],
    [{ name: "Missing" }],
  ]) {
    const raw = JSON.stringify(value)
    const local = storage({ "lut-builder.named-setups.v1": raw })
    await assert.rejects(Effect.runPromise(readSetupPresets(() => local)))
    assert.equal(local.getItem("lut-builder.named-setups.v1"), raw)
  }
  for (const version of [1, 2]) {
    const local = storage({
      "lut-builder.named-setups.v1": JSON.stringify([{ name: "Legacy", setup: { version, ...setup } }]),
    })
    assert.equal((await Effect.runPromise(readSetupPresets(() => local)))[0].setup.output, setup.output)
  }
})

test("Effect schema rejects malformed setup JSON with a typed, useful failure", async () => {
  const failure = Effect.runSync(Effect.result(decodeSetup({ ...setup, cube_size: 32 })))
  assert.equal(failure._tag, "Failure")
  assert.equal(failure.failure._tag, "SetupValidationError")
  assert.match(failure.failure.message, /cube_size/)
  assert.equal((await Effect.runPromise(decodeSetup(setup))).profile, setup.profile)
})
