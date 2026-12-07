import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { MarkdownView } from "obsidian";
import { EditorGridLayout, editorGridRows } from "../src/placement/editor-grid-layout";

describe("editor named grid rows", () => {
  it("matches the confirmed three-panel Live Preview layout", () => {
    assert.equal(editorGridRows(["panel", "panel", "panel"], 0),
      "[title] auto [properties] auto auto [text] 1fr [backlinks] auto");
  });
  it("retains the native layout when no additional tracks are needed", () => {
    assert.equal(editorGridRows([], 0), null);
    assert.equal(editorGridRows(["panel"], 0), null);
    assert.equal(editorGridRows(["panel", "panel"], 0), null);
  });
  it("grows with additional panels and preserves visible native header tracks", () => {
    assert.equal(editorGridRows(["panel", "title", "properties", "panel", "panel"], 0),
      "auto [title] auto [properties] auto auto auto [text] 1fr [backlinks] auto");
  });
  it("adds tracks between the editor body and backlinks", () => {
    assert.equal(editorGridRows(["panel", "panel", "panel"], 2),
      "[title] auto [properties] auto auto [text] 1fr auto auto [backlinks] auto");
    assert.equal(editorGridRows([], 1), "[title properties text] 1fr auto [backlinks] auto");
  });
});

describe("editor grid lifecycle", () => {
  it("ignores hidden and absolutely positioned children, recalculates and cleans up", () => {
    const variables = new Map<string, string>();
    const attributes = new Set<string>();
    const item = (className: string, display = "block", position = "static", gridRowStart = "auto") => ({
      matches: (selector: string) => selector === "." + className,
      css: { display, position, gridRowStart }
    });
    const title = item("inline-title", "none");
    const properties = item("metadata-container", "none");
    const banner = item("pixel-banner-image", "block", "absolute");
    const body = item("cm-contentContainer");
    const backlinks = item("embedded-backlinks", "block", "relative", "backlinks");
    const cover = item("property-panels-root");
    const info = item("property-panels-root");
    const connections = item("property-panels-root");
    const children = [cover, title, properties, info, connections, banner, body, backlinks];
    const grid = {
      children,
      css: { display: "grid", gridTemplateRows: "[title] 80px [properties] 264px [text] 74px [backlinks] 362px 2123px" },
      ownerDocument: { defaultView: { getComputedStyle: (value: { css: unknown }) => value.css } },
      querySelector: (selector: string) =>
        selector.includes(".cm-contentContainer") ? body :
          selector.includes(".embedded-backlinks") ? backlinks :
            children.find(child => child.matches(".property-panels-root")) ?? null,
      style: {
        getPropertyValue: (name: string) => variables.get(name) ?? "",
        setProperty: (name: string, value: string) => variables.set(name, value),
        removeProperty: (name: string) => variables.delete(name)
      },
      hasAttribute: (name: string) => attributes.has(name),
      setAttribute: (name: string) => attributes.add(name),
      removeAttribute: (name: string) => attributes.delete(name)
    };
    const view = { getMode: () => "source", containerEl: { querySelector: () => grid } } as unknown as MarkdownView;
    const original = globalThis.ResizeObserver;
    let disconnected = false;
    let resize: (() => void) | undefined;
    globalThis.ResizeObserver = class {
      constructor(callback: () => void) { resize = callback; }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void { disconnected = true; }
    } as unknown as typeof ResizeObserver;
    try {
      const layout = new EditorGridLayout();
      layout.refresh(view);
      const variable = "--property-panels-editor-grid-rows";
      assert.equal(variables.get(variable), "[title] auto [properties] auto auto [text] 1fr [backlinks] auto");
      title.css.display = "block";
      resize?.();
      assert.equal(variables.get(variable), "auto [title properties] auto auto auto [text] 1fr [backlinks] auto");
      title.css.display = "none";
      children.splice(children.indexOf(cover), 1);
      layout.refresh(view);
      assert.equal(variables.has(variable), false);
      assert.equal(attributes.has("data-property-panels-grid"), false);
      children.unshift(cover);
      layout.refresh(view);
      assert.equal(variables.has(variable), true);
      layout.clear(view);
      assert.equal(disconnected, true);
      assert.equal(variables.has(variable), false);
      assert.equal(attributes.has("data-property-panels-grid"), false);
    } finally {
      globalThis.ResizeObserver = original;
    }
  });
});
