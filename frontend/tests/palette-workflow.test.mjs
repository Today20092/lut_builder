import assert from "node:assert/strict"
import test from "node:test"
import { Effect } from "effect"
import { createPaletteWorkflow, reducePaletteWorkflow } from "../src/paletteWorkflow.ts"
import { changeSavedPalettes, readSavedPalettes } from "../src/savedPalettes.ts"

test("palette preview, cancellation, method changes and application are explicit transitions", () => {
  const draft = { colors: ["#000000", "#ffffff"], brightness: "custom", intensity: 100 }
  const initial = createPaletteWorkflow(draft)
  const preview = reducePaletteWorkflow(initial, { type: "preview", draft, label: "Example" })
  assert.equal(preview.audition, true)
  assert.equal(preview.method, "palette")
  const canceled = reducePaletteWorkflow(preview, { type: "cancel" })
  assert.equal(canceled.audition, false)
  assert.equal(canceled.method, "palette")
  const gradient = reducePaletteWorkflow(canceled, { type: "choose-method", method: "gradient" })
  assert.equal(gradient.method, "gradient")
  assert.equal(gradient.audition, false)
  const applied = reducePaletteWorkflow(
    reducePaletteWorkflow(gradient, { type: "preview", draft, label: "Custom gradient" }),
    { type: "apply" },
  )
  assert.equal(applied.audition, false)
  assert.equal(applied.label, "Custom gradient")
  assert.deepEqual(reducePaletteWorkflow(initial, { type: "apply" }), initial)
})

test("palette changes keep palettes another tab saved", async () => {
  const draft = { colors: ["#000000", "#ffffff"], brightness: "custom", intensity: 100 }
  let stored = null
  const storage = () => ({
    getItem: () => stored,
    setItem: (_key, value) => {
      stored = value
    },
  })
  const names = (palettes) => palettes.map((item) => item.name)
  const change = (shown, action, selected, name) =>
    Effect.runPromise(changeSavedPalettes(storage, shown, { action, selected, name, draft }))

  const firstTab = await change([], "new", "", "First")
  // The second tab opened before "First" was saved, so it still shows an empty list.
  assert.deepEqual(names((await change([], "new", "", "Second")).palettes), ["First", "Second"])
  assert.deepEqual(names((await change(firstTab.palettes, "rename", "First", "Renamed")).palettes), [
    "Renamed",
    "Second",
  ])

  const before = stored
  const missing = await change(firstTab.palettes, "replace", "First", "First")
  assert.match(missing.message, /another tab/)
  assert.equal(missing.selected, "")
  assert.deepEqual(names(missing.palettes), ["Renamed", "Second"])
  assert.match((await change([], "new", "", "second")).message, /already saved/)
  assert.equal(stored, before, "refused changes write nothing")

  stored = "damaged"
  await change(firstTab.palettes, "new", "", "Third")
  assert.deepEqual(names(Effect.runSync(readSavedPalettes(storage))), ["First", "Third"])
})
