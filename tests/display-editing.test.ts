import { setTimeout } from "node:timers/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
const menus = vi.hoisted(() => [] as Array<{ entries: Array<{ title: string; warning: boolean; disabled: boolean; run: () => void }>; mouse: unknown; position: unknown }>);
vi.mock("react", async importOriginal => ({ ...await importOriginal<typeof import("react")>(), ...await import("./helpers/react-hooks") }));
vi.mock("obsidian", () => ({ Notice: class {}, Menu: class {
  state = { entries: [] as (typeof menus)[number]["entries"], mouse: undefined as unknown, position: undefined as unknown };
  constructor() { menus.push(this.state); }
  addItem(build: (entry: unknown) => unknown) {
    const entry = { title: "", warning: false, disabled: false, run: () => undefined as void,
      setTitle(title: string) { this.title = title; return this; }, setIcon() { return this; },
      setWarning(warning: boolean) { this.warning = warning; return this; }, setDisabled(disabled: boolean) { this.disabled = disabled; return this; },
      onClick(run: () => void) { this.run = run; return this; }
    };
    build(entry); this.state.entries.push(entry); return this;
  }
  addSeparator() { return this; }
  showAtMouseEvent(event: unknown) { this.state.mouse = event; }
  showAtPosition(position: unknown) { this.state.position = position; }
} }));
import { DisplayControl } from "../src/components/display-control";
import { beginRender, flushEffects, resetHooks } from "./helpers/react-hooks";
import { createField } from "../src/settings/defaults";
import type { PropertyFieldConfig } from "../src/types";

interface Tree { type: unknown; ref?: { current: unknown }; props: Record<string, unknown> }
function elements(node: unknown): Tree[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const tree = node as Tree; return [tree, ...elements(tree.props.children)];
}
function callback<T>(node: Tree, event: string): (event: T) => void { return node.props[event] as (event: T) => void; }
const click = (node: Tree) => callback<undefined>(node, "onClick")(undefined);
function fixture(image = false, filename = false, initialValue?: string) {
  resetHooks();
  const field: PropertyFieldConfig = { ...createField(image ? "cover" : "title", image ? "image" : "title"), image: { fit: "cover", height: 0 }, title: { source: filename ? "filename" : "property", level: 2 }, optionSource: { type: "static", options: [{ value: "Suggested title", label: "Suggested title" }] } };
  let value = initialValue ?? (image ? "" : "Old title");
  const write = vi.fn(async (_file: unknown, _property: string, next: string) => { value = next; });
  const rename = vi.fn(async (_file: unknown, next: string) => { value = next; });
  const imageOptions = vi.fn(() => [{ value: "[[Assets/Cover.png]]", label: "Cover.png" }]);
  const load = vi.fn(async () => field.optionSource?.type === "static" ? field.optionSource.options : []);
  const listeners = new Set<(event: PointerEvent) => void>();
  const setCssProps = vi.fn();
  const root = { contains: (target: unknown) => target === root, ownerDocument: { addEventListener: (_type: string, handler: (event: PointerEvent) => void) => listeners.add(handler), removeEventListener: (_type: string, handler: (event: PointerEvent) => void) => listeners.delete(handler) } };
  const props: Parameters<typeof DisplayControl>[0] = { id: "display", field, value, file: {} as Parameters<typeof DisplayControl>[0]["file"], repository: { write, rename, imageOptions, imageSource: (_file: unknown, value: unknown) => image && value ? "app://image.png" : undefined } as unknown as Parameters<typeof DisplayControl>[0]["repository"], options: { load } as unknown as Parameters<typeof DisplayControl>[0]["options"] };
  let tree: Tree[] = [];
  const byRole = (role: string) => tree.find(node => node.props.role === role);
  const render = () => {
    beginRender(); props.value = value;
    const output = DisplayControl(props) as unknown as Tree; tree = elements(output);
    if (output.ref) output.ref.current = root;
    tree.filter(node => node.type === "input" || node.type === "textarea").forEach(node => {
      if (node.ref) node.ref.current = { focus: () => callback<undefined>(node, "onFocus")(undefined), blur: () => undefined, scrollHeight: 84, clientWidth: 300, offsetHeight: 88, clientHeight: 86, setCssProps };
    });
    flushEffects();
  };
  const settle = async () => { await setTimeout(0); render(); await setTimeout(0); render(); };
  const key = (key: string, composing = false) => {
    callback<{ key: string; altKey: boolean; nativeEvent: { isComposing: boolean }; preventDefault: () => void }>(byRole("combobox")!, "onKeyDown")({ key, altKey: false, nativeEvent: { isComposing: composing }, preventDefault: () => undefined }); render();
  };
  const change = (value: string) => { callback<{ target: { value: string } }>(byRole("combobox")!, "onChange")({ target: { value } }); render(); };
  const outside = () => { [...listeners].forEach(listener => listener({ target: null, composedPath: () => [] } as unknown as PointerEvent)); render(); };
  const button = (label: string) => tree.find(node => node.type === "button" && (node.props.children === label || node.props["aria-label"] === label))!;
  const preview = () => tree.find(node => typeof node.props.className === "string" && node.props.className.split(" ").includes("property-panels-image-preview"))!;
  const contextMenu = () => {
    const event = { preventDefault: vi.fn(), stopPropagation: vi.fn(), nativeEvent: {} };
    callback<typeof event>(preview(), "onContextMenu")(event);
    expect(event.preventDefault).toHaveBeenCalled(); expect(event.stopPropagation).toHaveBeenCalled();
    return menus.at(-1)!;
  };
  const menuAction = (title: string) => { const item = contextMenu().entries.find(entry => entry.title === title)!; expect(item.disabled).toBe(false); item.run(); render(); };
  render();
  return { render, settle, key, change, outside, byRole, button, preview, contextMenu, menuAction, setCssProps, write, rename, imageOptions, load, props, listeners, get tree() { return tree; } };
}
afterEach(() => { resetHooks(); menus.length = 0; });
describe("Image and Title editing", () => {
  it("keeps title heading sizing, fills suggestions into the draft and commits on Enter", async () => {
    const ui = fixture();
    expect(ui.tree[0]!.props.style).toMatchObject({ "--property-panels-heading-size": "var(--h2-size, 2em)" });
    expect(ui.load).not.toHaveBeenCalled();
    click(ui.button("Edit title")); ui.render(); await ui.settle();
    expect(ui.byRole("combobox")!.type).toBe("textarea");
    expect(ui.setCssProps).toHaveBeenLastCalledWith({ height: "86px" });
    ui.change("Suggested"); await ui.settle();
    click(ui.tree.find(node => node.props.role === "option" && elements(node.props.children).some(child => child.props.children === "Suggested title"))!); ui.render();
    expect(ui.byRole("combobox")!.props.value).toBe("Suggested title");
    expect(ui.write).not.toHaveBeenCalled();
    ui.key("Enter"); await ui.settle();
    expect(ui.write).toHaveBeenCalledWith(ui.props.file, "title", "Suggested title");
    expect(ui.byRole("combobox")).toBeUndefined();
  });
  it("cancels text edits without writing or renaming, including later outside pointers", async () => {
    const ui = fixture(false, true);
    click(ui.button("Edit title")); ui.render();
    ui.change("Cancelled"); ui.key("Escape"); ui.outside(); await ui.settle();
    expect(ui.write).not.toHaveBeenCalled(); expect(ui.rename).not.toHaveBeenCalled();
    expect(ui.byRole("combobox")).toBeUndefined(); expect(ui.listeners.size).toBe(0);
  });
  it("retains invalid filename drafts and commits the corrected filename", async () => {
    const ui = fixture(false, true);
    ui.rename.mockRejectedValueOnce(new Error("Duplicate name"));
    click(ui.button("Edit title")); ui.render(); ui.change("Duplicate"); ui.key("Enter"); await ui.settle();
    expect(ui.byRole("alert")).toBeDefined(); expect(ui.byRole("combobox")!.props.value).toBe("Duplicate");
    ui.change("New name"); ui.key("Enter"); await ui.settle();
    expect(ui.rename).toHaveBeenLastCalledWith(ui.props.file, "New name");
    expect(ui.write).not.toHaveBeenCalled(); expect(ui.byRole("combobox")).toBeUndefined();
  });
  it("searches images on focus, writes a selected wikilink, and retains the preview during replacement", async () => {
    const ui = fixture(true);
    expect(ui.imageOptions).not.toHaveBeenCalled(); expect(ui.byRole("combobox")!.props.type).toBe("text");
    callback<undefined>(ui.byRole("combobox")!, "onFocus")(undefined); ui.render(); await ui.settle();
    click(ui.byRole("option")!); ui.render(); await ui.settle();
    expect(ui.write).toHaveBeenCalledWith(ui.props.file, "cover", "[[Assets/Cover.png]]");
    expect(ui.tree.find(node => node.type === "img")?.props.style).toMatchObject({ objectFit: "cover" });
    expect(ui.button("Change image")).toBeUndefined(); expect(ui.button("Clear")).toBeUndefined();
    const menu = ui.contextMenu();
    expect(menu.entries.map(entry => entry.title)).toEqual(["Change image", "Clear value"]);
    expect(menu.entries[1]!.warning).toBe(true); expect(menu.mouse).toEqual({});
    ui.menuAction("Change image");
    expect(ui.byRole("combobox")).toBeDefined(); expect(ui.tree.some(node => node.type === "img")).toBe(true);
    ui.key("Escape"); ui.menuAction("Clear value"); await ui.settle();
    expect(ui.write).toHaveBeenLastCalledWith(ui.props.file, "cover", "");
    expect(ui.byRole("combobox")).toBeDefined(); expect(ui.tree.some(node => node.type === "img")).toBe(false);
  });
  it("opens image actions from the keyboard without scanning images or saving first", () => {
    const ui = fixture(true, false, "[[Cover.png]]");
    for (const [key, shiftKey] of [["ContextMenu", false], ["F10", true]] as const) {
      const event = { key, shiftKey, preventDefault: vi.fn(), stopPropagation: vi.fn(), currentTarget: { getBoundingClientRect: () => ({ left: 10, bottom: 80 }) } };
      callback<typeof event>(ui.preview(), "onKeyDown")(event);
      expect(event.preventDefault).toHaveBeenCalled(); expect(menus.at(-1)!.position).toEqual({ x: 10, y: 80 });
    }
    expect(ui.imageOptions).not.toHaveBeenCalled(); expect(ui.write).not.toHaveBeenCalled();
    menus.at(-1)!.entries[0]!.run(); ui.render();
    expect(ui.byRole("combobox")).toBeDefined();
  });
  it("supports free titles, normalizes pasted line breaks and saves on outside pointer", async () => {
    const ui = fixture(); click(ui.button("Edit title")); ui.render();
    ui.change("Free\nTitle"); expect(ui.byRole("combobox")!.props.value).toBe("Free Title");
    ui.key("Enter", true); expect(ui.write).not.toHaveBeenCalled();
    ui.outside(); await ui.settle();
    expect(ui.write).toHaveBeenCalledWith(ui.props.file, "title", "Free Title");
  });
  it("does not scan or show editors for readonly display fields", () => {
    const ui = fixture(true); ui.props.field.editable = false; ui.render();
    expect(ui.byRole("combobox")).toBeUndefined(); expect(ui.imageOptions).not.toHaveBeenCalled();
  });
  it("keeps readonly image previews free of mutation actions", () => {
    const ui = fixture(true, false, "[[Cover.png]]"); ui.props.field.editable = false; ui.render();
    expect(ui.preview().props.onContextMenu).toBeUndefined(); expect(ui.preview().props.onKeyDown).toBeUndefined();
    expect(ui.byRole("combobox")).toBeUndefined(); expect(ui.write).not.toHaveBeenCalled();
  });
});
