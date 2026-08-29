export type EditorOpenResolver = (key: string, defaultOpen: boolean) => boolean;

/** Creates details content only when the section is first opened. */
export function renderLazyDetailsContent(
  details: HTMLDetailsElement,
  initiallyOpen: boolean,
  render: () => void
): void {
  let rendered = false;
  const renderIfOpen = (): void => {
    if (rendered || !details.open) return;
    rendered = true;
    render();
  };

  details.addEventListener("toggle", renderIfOpen);
  details.open = initiallyOpen;
  renderIfOpen();
}
