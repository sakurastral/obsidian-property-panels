import { SearchSelect } from "../src/components/search-select";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("react", () => import("./helpers/react-hooks"));
vi.mock("obsidian", () => ({ Keymap: {}, Menu: class {}, Notice: class {}, setIcon: () => undefined }));
import { MultiSelect, OptionControl } from "../src/components/property-panel";
import { beginRender, flushEffects, resetHooks } from "./helpers/react-hooks";
import { createField } from "../src/settings/defaults";

interface Tree { type: unknown; ref?: { current: unknown }; props: Record<string, unknown> }
function elements(node: unknown): Tree[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Tree;
  return [element, ...elements(element.props.children)];
}
function callback<T>(element: Tree, name: string): (event: T) => void { return element.props[name] as (event: T) => void; }
function fixture(singleLine = true) {
  resetHooks();
  let selected: string[] = [];
  const listeners = new Set<(event: PointerEvent) => void>();
  const inside = {}, outside = {};
  const document = {
    addEventListener: (_type: string, handler: (event: PointerEvent) => void) => listeners.add(handler),
    removeEventListener: (_type: string, handler: (event: PointerEvent) => void) => listeners.delete(handler)
  };
  const container = { ownerDocument: document, contains: (target: unknown) => target === inside || target === container };
  const field = { ...createField("tags", "multi-select"), multiSelectLayout: singleLine ? "single-line" as const : "wrap" as const, multiSelectEntry: "button" as const };
  const props: Parameters<typeof MultiSelect>[0] = { id: "tags", field, file: {} as Parameters<typeof MultiSelect>[0]["file"], options: {} as Parameters<typeof MultiSelect>[0]["options"], items: [{ value: "first", label: "first" }, { value: "second", label: "second" }], selected, status: "ready", error: "", write: value => { selected = Array.isArray(value) ? value : []; } };
  let tree: Tree[] = [];
  const render = () => {
    beginRender(); props.selected = selected;
    const output = MultiSelect(props) as unknown as Tree;
    tree = elements(output);
    if (output.ref) output.ref.current = container;
    tree.filter(element => element.type === "input").forEach(element => {
      if (element.ref) element.ref.current = { focus: () => { callback<undefined>(element, "onFocus")(undefined); } };
    });
    flushEffects();
  };
  const byRole = (role: string) => tree.find(element => element.props.role === role);
  const pointer = (isInside: boolean) => {
    const event = { target: isInside ? inside : outside, composedPath: () => isInside ? [inside, container] : [outside] } as unknown as PointerEvent;
    [...listeners].forEach(listener => listener(event));
    render();
  };
  render();
  return { render, byRole, pointer, listeners, get tree() { return tree; }, get selected() { return selected; } };
}
afterEach(resetHooks);
describe("multi-select dismissal", () => {
  it("keeps the initial search mounted after the first selection and dismisses on a blank-area pointer", () => {
    const ui = fixture();
    callback<undefined>(ui.byRole("combobox")!, "onFocus")(undefined); ui.render();
    callback<undefined>(ui.byRole("option")!, "onClick")(undefined); ui.render();
    expect(ui.selected).toEqual(["first"]);
    expect(ui.byRole("combobox")).toBeDefined();
    expect(ui.byRole("listbox")).toBeDefined();
    // No blur event is fired: clicks on unfocusable blank areas must still close it.
    ui.pointer(false);
    expect(ui.byRole("listbox")).toBeUndefined();
    expect(ui.byRole("combobox")).toBeUndefined();
    expect(ui.listeners.size).toBe(0);
    expect(ui.tree.some(element => element.props["aria-label"] === "Add value")).toBe(true);
  });
  it("allows further additions, ignores inside pointers and supports Escape", () => {
    const ui = fixture();
    callback<undefined>(ui.byRole("combobox")!, "onFocus")(undefined); ui.render();
    callback<undefined>(ui.byRole("option")!, "onClick")(undefined); ui.render();
    ui.pointer(true);
    expect(ui.byRole("listbox")).toBeDefined();
    callback<undefined>(ui.byRole("option")!, "onClick")(undefined); ui.render();
    expect(ui.selected).toEqual(["first", "second"]);
    callback<{ key: string; nativeEvent: { isComposing: boolean }; preventDefault: () => void }>(ui.byRole("combobox")!, "onKeyDown")({ key: "Escape", nativeEvent: { isComposing: false }, preventDefault: () => undefined });
    ui.render();
    expect(ui.byRole("listbox")).toBeUndefined();
    expect(ui.byRole("combobox")).toBeUndefined();
    expect(ui.listeners.size).toBe(0);
  });
  it("keeps the search visible in wrap mode while dismissing the list and cleaning up listeners", () => {
    const ui = fixture(false);
    callback<undefined>(ui.byRole("combobox")!, "onFocus")(undefined); ui.render();
    expect(ui.listeners.size).toBe(1);
    ui.pointer(false);
    expect(ui.byRole("combobox")).toBeDefined();
    expect(ui.byRole("listbox")).toBeUndefined();
    callback<undefined>(ui.byRole("combobox")!, "onFocus")(undefined); ui.render();
    expect(ui.listeners.size).toBe(1);
    resetHooks(); expect(ui.listeners.size).toBe(0);
  });
});


it("commits single choices only on confirmation and respects composition and dismissal", () => {
  resetHooks();
  const writes: (string | null)[] = [];
  const render = () => {
    beginRender();
    const output = SearchSelect({ id: "category", items: [{ label: "AI", value: "[[AI]]" }], current: "Saved",
      status: "ready", editable: true, custom: true, error: "", write: v => writes.push(v) });
    flushEffects();
    return elements(output).find(el => el.type === "input")!;
  };
  const type = (value: string) => callback(render(), "onChange")({ target: { value } });
  const key = (name: string, isComposing = false) => callback(render(), "onKeyDown")({
    key: name, nativeEvent: { isComposing }, preventDefault: () => undefined, stopPropagation: () => undefined
  });
  type("自訂"); key("Enter", true);
  callback(render(), "onCompositionStart")(undefined);
  key("Enter");
  callback(render(), "onCompositionEnd")(undefined);
  expect(writes).toEqual([]);
  key("Enter"); type("取消"); key("Escape");
  expect(render().props.value).toBe("Saved");
  type("ai"); key("Enter");
  type("discard"); callback(render(), "onBlur")(undefined);
  expect(writes).toEqual(["自訂", "[[AI]]"]);
});

it("ignores a late response after the parent changes and keeps a filtered selection without writing", async () => {
  resetHooks();
  type Items = { value: string; label: string }[];
  const requests: Array<(items: Items) => void> = [];
  let parent = "A";
  const writes: unknown[] = [];
  const field = createField("child", "select");
  field.optionSource = { type: "static", options: [], filters: { mode: "all", conditions: [
    { field: "label", op: "starts", value: "", currentProperty: "parent" }
  ] } };
  const props = {
    field, file: { path: "Note.md" }, id: "child", value: "Stored", revision: 0, saveDelay: 0,
    repository: {}, write: (v: unknown) => writes.push(v),
    options: { dependencyKey: () => parent, load: () => new Promise<Items>(resolve => requests.push(resolve)) }
  } as unknown as Parameters<typeof OptionControl>[0];
  const render = () => {
    beginRender();
    const result = elements(OptionControl(props));
    flushEffects();
    return result.filter(e => e.type === "option");
  };
  render();
  parent = "B";
  render();
  requests[1]!([{ value: "B", label: "Second" }]);
  await Promise.resolve();
  requests[0]!([{ value: "A", label: "First" }]);
  await Promise.resolve();
  const rows = render();
  expect(rows.map(row => row.props.value)).toEqual(["", "Stored", "B"]);
  expect(rows[1]?.props.hidden).toBe(true);
  expect(requests).toHaveLength(2);
  expect(writes).toEqual([]);
});
