import { onMounted, onUnmounted, type Ref } from 'vue';
import { useEscapeKey } from './useEscapeKey';

// Closes a popover (`open` -> false) on Escape, a click outside `root`, or
// focus moving outside it. The trigger must be the first button in `root`:
// Escape hands focus back to it.
// The listeners live as long as the popover's component, open or not: the
// callbacks guard on `open` rather than mounting/unmounting.
export function useDismissable(open: Ref<boolean>, root: Ref<HTMLElement | null>): void {
  useEscapeKey(() => {
    if (!open.value) return;
    // The focused element may be leaving the page with the panel.
    if (root.value?.contains(document.activeElement)) root.value.querySelector('button')?.focus();
    open.value = false;
  });

  function onDocumentClick(event: MouseEvent): void {
    if (open.value && root.value && !root.value.contains(event.target as Node)) {
      open.value = false;
    }
  }

  function onFocusOut({ relatedTarget }: FocusEvent): void {
    const next = relatedTarget as Node | null;
    // Not on an ancestor: WebKit focuses one when a button inside is clicked,
    // and closing then would remove the button before its click lands.
    if (next && !root.value?.contains(next) && !next.contains(root.value)) {
      open.value = false;
    }
  }

  // Capture phase: an element that stops a click's propagation (a table's
  // action cell, a drawer) still dismisses.
  onMounted(() => {
    document.addEventListener('click', onDocumentClick, true);
    root.value?.addEventListener('focusout', onFocusOut);
  });
  onUnmounted(() => document.removeEventListener('click', onDocumentClick, true));
}
