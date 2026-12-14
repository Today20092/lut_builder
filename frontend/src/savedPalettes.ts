import { Data, Effect, Result, Schema } from "effect"
import { isHexColor } from "./editor.ts"
import type { PaletteDraft as Draft } from "./paletteWorkflow.ts"

export type SavedPalette = Draft & { name: string }
const storageKey = "lut-builder.palettes.v1"
const SavedPaletteSchema = Schema.Struct({
  name: Schema.String,
  colors: Schema.Array(Schema.String),
  positions: Schema.optional(Schema.Array(Schema.Finite)),
  blend: Schema.optional(Schema.Literals(["colorful", "direct"])),
  huePath: Schema.optional(Schema.Literals(["shorter", "longer"])),
  mapping: Schema.optional(Schema.Literals(["band-range", "exposure"])),
  brightness: Schema.Literals(["custom", "ascending", "even"]),
  intensity: Schema.Finite,
})

export function validDraft(value: unknown): value is Draft {
  if (!value || typeof value !== "object") return false
  const draft = value as Draft
  return (
    Array.isArray(draft.colors) &&
    draft.colors.length >= 2 &&
    draft.colors.length <= 32 &&
    draft.colors.every((color) => typeof color === "string" && isHexColor(color)) &&
    (draft.positions === undefined ||
      (Array.isArray(draft.positions) &&
        draft.positions.length === draft.colors.length &&
        draft.positions.every(
          (position, index) =>
            Number.isFinite(position) &&
            position >= 0 &&
            position <= 1 &&
            (index === 0 || position > draft.positions![index - 1]!),
        ))) &&
    ["custom", "ascending", "even"].includes(draft.brightness) &&
    (draft.blend === undefined || ["colorful", "direct"].includes(draft.blend)) &&
    (draft.huePath === undefined || ["shorter", "longer"].includes(draft.huePath)) &&
    (draft.mapping === undefined || draft.mapping === "band-range" || draft.mapping === "exposure") &&
    typeof draft.intensity === "number" &&
    Number.isFinite(draft.intensity) &&
    draft.intensity >= 0 &&
    draft.intensity <= 200
  )
}

class PaletteStorageError extends Data.TaggedError("PaletteStorageError")<{
  readonly message: string
  readonly cause: unknown
}> {}

export function readSavedPalettes(
  storage: () => Pick<Storage, "getItem">,
): Effect.Effect<SavedPalette[], PaletteStorageError> {
  return Effect.try({
    try: () => {
      const value = Schema.decodeUnknownSync(Schema.Array(SavedPaletteSchema))(
        JSON.parse(storage().getItem(storageKey) ?? "[]"),
      )
      if (
        value.length > 100 ||
        !value.every(
          (item) =>
            validDraft(item) && item.name.trim() === item.name && item.name.length > 0 && item.name.length <= 80,
        ) ||
        new Set(value.map((item) => item.name.toLowerCase())).size !== value.length
      )
        throw new Error("Invalid saved palette data")
      return value.map((item) => ({
        ...item,
        colors: [...item.colors],
        positions: item.positions ? [...item.positions] : undefined,
      }))
    },
    catch: (cause) =>
      new PaletteStorageError({
        message:
          "Saved palettes could not be read. Your active setup is unchanged. You can keep editing and retry saving.",
        cause,
      }),
  })
}

function persistPalettes(
  storage: () => Pick<Storage, "setItem">,
  palettes: SavedPalette[],
): Effect.Effect<void, PaletteStorageError> {
  return Effect.try({
    try: () => storage().setItem(storageKey, JSON.stringify(palettes)),
    catch: (cause) =>
      new PaletteStorageError({
        message:
          "Could not save palettes in this browser. Your draft and active setup are unchanged. Check browser storage and retry.",
        cause,
      }),
  })
}

export type PaletteChange = {
  action: "new" | "replace" | "rename" | "delete"
  selected: string
  name: string
  draft: Draft
}

// Changes the stored list, not the one read when the tab opened, so palettes saved in another tab survive.
// An unreadable list is replaced by the one on screen: see docs/testing/custom-palettes.md.
export function changeSavedPalettes(
  storage: () => Pick<Storage, "getItem" | "setItem">,
  shown: SavedPalette[],
  { action, selected, name, draft }: PaletteChange,
): Effect.Effect<{ palettes: SavedPalette[]; selected: string; message: string }, PaletteStorageError> {
  return Effect.gen(function* () {
    const stored = yield* Effect.result(readSavedPalettes(storage))
    const palettes = Result.isSuccess(stored) ? stored.success : shown
    const stillSelected = palettes.some((item) => item.name === selected)
    const refuse = (message: string) => ({ palettes, selected: stillSelected ? selected : "", message })
    if (action !== "new" && !stillSelected)
      return refuse("That palette was renamed or deleted in another tab. Choose a saved palette and try again.")
    if (
      action !== "delete" &&
      palettes.some(
        (item) => item.name.toLowerCase() === name.toLowerCase() && (action === "new" || item.name !== selected),
      )
    )
      return refuse("That name is already saved. Use Replace saved palette to update it.")
    const next =
      action === "new"
        ? [...palettes, { ...draft, name }]
        : action === "delete"
          ? palettes.filter((item) => item.name !== selected)
          : palettes.map((item) => (item.name !== selected ? item : { ...(action === "rename" ? item : draft), name }))
    if (next.length > 100) return refuse("Up to 100 palettes can be saved. Delete one before saving another.")
    yield* persistPalettes(storage, next)
    return action === "delete"
      ? { palettes: next, selected: "", message: "Palette deleted from this browser." }
      : { palettes: next, selected: name, message: "Palette saved in this browser." }
  })
}
