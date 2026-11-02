/** Dismiss overlays on the owning document, including clicks that do not move focus. */
export function listenForOutsidePointer(element: HTMLElement, dismiss: () => void): () => void {
  const document = element.ownerDocument;
  const handlePointer = (event: PointerEvent): void => {
    if (event.composedPath().includes(element) || element.contains(event.target as Node | null)) return;
    dismiss();
  };
  document.addEventListener("pointerdown", handlePointer, true);
  return () => document.removeEventListener("pointerdown", handlePointer, true);
}
