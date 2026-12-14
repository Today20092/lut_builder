import * as React from "react"
import {
  NumberInput as NumberInputPrimitive,
  NumberInputControl,
} from "@ui-sdk/react/number-input"

import { Input } from "@/components/ui/input"

/** Local addition: the shadcn registry has no UI SDK number input. */
function NumberInput({
  className,
  ...props
}: Omit<
  React.ComponentProps<typeof NumberInputPrimitive>,
  "children" | "className"
> & { className?: string }) {
  return (
    <NumberInputPrimitive {...props}>
      <NumberInputControl
        data-slot="input"
        render={<Input className={className} />}
      />
    </NumberInputPrimitive>
  )
}

export { NumberInput }
