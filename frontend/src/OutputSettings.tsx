import { RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ChoiceField } from "./ChoiceField"
import type { Setup } from "./editor"
import { HelpLink } from "./HelpLink"
import { defaultFilenameTemplate } from "./outputFilename"
import { RadioChoice, RadioChoices } from "./RadioChoices"

/** The choices that describe the downloaded file: size, range and filename. */
export function OutputSettings({ setup, onChange }: { setup: Setup; onChange: (changes: Partial<Setup>) => void }) {
  return (
    <section className="grid gap-4" aria-label="Output settings">
      <h3 className="font-medium">LUT output</h3>
      <FieldGroup className="grid gap-4">
        <Field>
          <ChoiceField
            label="Cube size"
            value={String(setup.cube_size)}
            onChange={(value) => onChange({ cube_size: Number(value) })}
            options={[17, 33, 65].map((size) => ({ value: String(size), label: `${size}³` }))}
          />
          <p className="text-xs text-muted-foreground">
            Larger is more precise, but makes a bigger file that some devices cannot load.
          </p>
        </Field>
        <RadioChoices
          value={setup.legal_range ? "legal" : "full"}
          onChange={(value) => onChange({ legal_range: value === "legal" })}
          className="grid gap-3"
        >
          <legend className="mb-2 text-sm font-medium">LUT output range</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {([false, true] as const).map((legal) => (
              <RadioChoice
                key={String(legal)}
                value={legal ? "legal" : "full"}
                disabled={Boolean(setup.imported_lut)}
                className={`items-start gap-3 rounded-lg p-3 has-checked:bg-transparent ${setup.legal_range === legal ? "border-foreground bg-muted has-checked:bg-muted" : ""}`}
              >
                <span className="grid gap-1">
                  <span className="text-sm font-medium">{legal ? "Video / Legal" : "Full / Data"}</span>
                  <span className="text-xs text-muted-foreground">
                    {legal
                      ? "Packs output into 64–940 (10-bit). Use only when your LUT destination requires it."
                      : "Uses the full 0–1 output range. Tool default; keep unless your LUT destination requires video levels."}
                  </span>
                </span>
              </RadioChoice>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Match the device applying the LUT. Camera HDMI and monitor input levels are separate.{" "}
            <HelpLink
              className="underline"
              href={`${import.meta.env.BASE_URL}docs/controls/#choosing-output-range`}
              target="_blank"
              rel="noreferrer"
            >
              Output range help
            </HelpLink>
          </p>
        </RadioChoices>
        <div className="grid max-w-2xl gap-2 text-sm">
          <label className="grid gap-1 font-medium">
            Output filename template
            <Input
              aria-label="Output filename template"
              className="w-full min-w-0"
              value={setup.output}
              onChange={(e) => onChange({ output: e.target.value })}
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Use %inputgamma%, %targetgamma%, and %id%, or type a fixed name. The ID changes with your setup.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="justify-self-start"
            onClick={() => onChange({ output: defaultFilenameTemplate })}
          >
            <RotateCcw data-icon="inline-start" aria-hidden="true" />
            Use automatic filename
          </Button>
        </div>
      </FieldGroup>
    </section>
  )
}
