import { captureSettingsViewState, restoreSettingsViewState } from "./settings-view-state";
import type { EditorOpenResolver } from "./lazy-details";

export interface LocalEditorRenderContext {
  rerender: () => void;
  resolveOpen: EditorOpenResolver;
}

/** Rebuilds one settings editor section while preserving its local UI state. */
export function mountLocalEditor(
  container: HTMLElement,
  inheritedOpen: EditorOpenResolver,
  beforeRerender: () => void,
  render: (context: LocalEditorRenderContext) => void
): LocalEditorRenderContext {
  let localOpenState = new Map<string, boolean>();
  const resolveOpen: EditorOpenResolver = (key, defaultOpen) => localOpenState.get(key) ?? inheritedOpen(key, defaultOpen);

  const rerender = (): void => {
    const state = captureSettingsViewState(container);
    localOpenState = state.openDetails;
    beforeRerender();
    container.empty();
    render({ rerender, resolveOpen });
    window.requestAnimationFrame(() => {
      restoreSettingsViewState(container, state);
      window.requestAnimationFrame(() => restoreSettingsViewState(container, state));
    });
  };

  const context = { rerender, resolveOpen };
  render(context);
  return context;
}
