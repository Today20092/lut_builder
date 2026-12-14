export function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    Boolean(
      target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]'),
    )
  )
}

/** Dialogs and popovers render inside the panel that opened them, so its shortcuts must ignore their keys. */
export function isInDialog(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('dialog, [role="dialog"]'))
}
