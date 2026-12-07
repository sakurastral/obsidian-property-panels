import type { MarkdownView } from "obsidian";

type HeaderRow = "title" | "properties" | "panel";
const GRID_ATTRIBUTE = "data-property-panels-grid";
const ROWS_VARIABLE = "--property-panels-editor-grid-rows";

/** Keep Obsidian's named text and backlinks tracks aligned with the DOM. */
export function editorGridRows(before: readonly HeaderRow[], between: number): string | null {
  // Native Grid already has two header tracks and one text track.
  if (before.length <= 2 && between === 0) return null;

  const names: string[][] = Array.from({ length: before.length + 1 }, () => []);
  const title = before.indexOf("title");
  const properties = before.indexOf("properties");
  names[title < 0 ? 0 : title]!.push("title");
  names[properties < 0 ? Math.min(1, before.length) : properties]!.push("properties");
  names[before.length]!.push("text");
  const rows = names.map((labels, index) => {
    const size = index === before.length ? "1fr" : "auto";
    return labels.length ? `[${labels.join(" ")}] ${size}` : size;
  });
  return [...rows, ...Array.from({ length: between }, () => "auto"), "[backlinks] auto"].join(" ");
}

interface GridState {
  grid: HTMLElement;
  observer: ResizeObserver;
  children: Set<Element>;
}

/** Owns only the extra tracks needed by panel siblings in Obsidian 1.16+ grids. */
export class EditorGridLayout {
  private readonly states = new Map<MarkdownView, GridState>();

  refresh(view: MarkdownView): void {
    const grid = view.getMode() === "source"
      ? view.containerEl.querySelector<HTMLElement>(".markdown-source-view .cm-sizer.has-backlinks")
      : null;
    const body = grid?.querySelector(":scope > .cm-contentContainer, :scope > .cm-content");
    const backlinks = grid?.querySelector(":scope > .embedded-backlinks");
    const win = grid?.ownerDocument.defaultView;
    if (!grid || !body || !backlinks || !win || !grid.querySelector(":scope > .property-panels-root")) {
      this.clear(view);
      return;
    }
    const style = win.getComputedStyle(grid);
    if (style.display !== "grid" ||
      !/\[[^\]]*\btext\b[^\]]*\]/.test(style.gridTemplateRows) ||
      !/\[[^\]]*\bbacklinks\b[^\]]*\]/.test(style.gridTemplateRows) ||
      win.getComputedStyle(backlinks).gridRowStart !== "backlinks") {
      this.clear(view);
      return;
    }

    let state = this.states.get(view);
    if (state?.grid !== grid) {
      this.clear(view);
      const observer = new ResizeObserver(() => {
        if (this.states.get(view)?.observer === observer) this.refresh(view);
      });
      state = { grid, observer, children: new Set() };
      this.states.set(view, state);
      observer.observe(grid);
    }
    const children = new Set(grid.children);
    for (const child of state.children) if (!children.has(child)) state.observer.unobserve(child);
    for (const child of children) if (!state.children.has(child)) state.observer.observe(child);
    state.children = children;

    const items = [...children].filter(child => {
      const css = win.getComputedStyle(child);
      return css.display !== "none" && css.position !== "absolute" && css.position !== "fixed";
    });
    const bodyIndex = items.indexOf(body);
    const backlinksIndex = items.indexOf(backlinks);
    if (bodyIndex < 0 || backlinksIndex <= bodyIndex) {
      this.removeRows(grid);
      return;
    }

    const before = items.slice(0, bodyIndex).map(child =>
      child.matches(".inline-title") ? "title" : child.matches(".metadata-container") ? "properties" : "panel"
    );
    const rows = editorGridRows(before, backlinksIndex - bodyIndex - 1);
    if (!rows) {
      this.removeRows(grid);
      return;
    }
    if (grid.style.getPropertyValue(ROWS_VARIABLE) !== rows) grid.style.setProperty(ROWS_VARIABLE, rows);
    if (!grid.hasAttribute(GRID_ATTRIBUTE)) grid.setAttribute(GRID_ATTRIBUTE, "");
  }

  clear(view: MarkdownView): void {
    const state = this.states.get(view);
    if (!state) return;
    state.observer.disconnect();
    this.removeRows(state.grid);
    this.states.delete(view);
  }

  private removeRows(grid: HTMLElement): void {
    if (!grid.hasAttribute(GRID_ATTRIBUTE)) return;
    grid.removeAttribute(GRID_ATTRIBUTE);
    grid.style.removeProperty(ROWS_VARIABLE);
  }
}
