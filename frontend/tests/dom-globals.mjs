/** UI SDK checks elements and events against the global browser classes, which Node does not have. */
export function exposeDomClasses(window) {
  for (const name of Object.getOwnPropertyNames(window))
    if (
      /^(?:HTML\w*Element|SVG\w*Element|\w*Event|Document|DocumentFragment|ShadowRoot|NodeFilter|MutationObserver|AbortController|AbortSignal)$/.test(
        name,
      )
    )
      globalThis[name] = window[name]
}
