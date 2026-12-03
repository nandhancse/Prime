import { useEffect } from 'react'

const focusable = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]'

export function useDialogFocus(open, dialogRef) {
  useEffect(() => {
    const dialog = dialogRef.current
    if (!open || !dialog) return undefined
    const trigger = document.activeElement
    dialog.focus({ preventScroll: true })

    function trapTab(event) {
      if (event.key !== 'Tab') return
      const items = Array.from(dialog.querySelectorAll(focusable)).filter((item) => item.getClientRects().length)
      const [first] = items
      const last = items.at(-1)
      const focused = document.activeElement
      if (!first || focused === dialog || !dialog.contains(focused) || focused === (event.shiftKey ? first : last)) {
        event.preventDefault()
        const next = (event.shiftKey ? last : first) || dialog
        next.focus()
      }
    }

    document.addEventListener('keydown', trapTab)
    return () => {
      document.removeEventListener('keydown', trapTab)
      if (trigger?.isConnected && !dialog.contains(trigger)) trigger.focus({ preventScroll: true })
    }
  }, [dialogRef, open])
}
