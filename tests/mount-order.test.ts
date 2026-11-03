import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
vi.mock("obsidian", () => ({ Keymap: {}, Menu: class {}, Notice: class {}, setIcon: () => undefined }));
const roots = vi.hoisted(() => [] as Array<{ render: ReturnType<typeof vi.fn>; unmount: ReturnType<typeof vi.fn> }>);
vi.mock("react-dom/client", () => ({ createRoot: () => {
  const root = { render: vi.fn(), unmount: vi.fn() }; roots.push(root); return root;
} }));
import { PanelMountManager } from "../src/panels/panel-mount-manager";
import { ConfigResolver } from "../src/config/config-resolver";
import { normalizeSettings } from "../src/settings/settings-normalizer";
import { PositionResolver } from "../src/placement/position-resolver";
import type { PropertyRepository } from "../src/properties/property-repository";
import type { OptionService } from "../src/options/option-service";
import type { MarkdownView } from "obsidian";
class Node {
  children: Node[] = []; parentElement: Node | null = null; dataset: Record<string, string> = {};
  style = { setProperty: () => undefined }; mutations = 0;
  get isConnected(): boolean { return !!this.parentElement; }
  get firstElementChild(): Node | null { return this.children[0] ?? null; }
  get lastElementChild(): Node | null { return this.children.at(-1) ?? null; }
  get nextElementSibling(): Node | null { return this.parentElement?.children[(this.parentElement?.children.indexOf(this) ?? -1) + 1] ?? null; }
  get previousElementSibling(): Node | null { return this.parentElement?.children[(this.parentElement?.children.indexOf(this) ?? -1) - 1] ?? null; }
  matches(): boolean { return true; }
  querySelector(): null { return null; }
  remove(): void { if (this.parentElement) { this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1); this.parentElement = null; } }
  append(child: Node): void { child.remove(); this.children.push(child); child.parentElement = this; this.mutations++; }
  after(child: Node): void { const parent = this.parentElement!; child.remove(); parent.children.splice(parent.children.indexOf(this) + 1, 0, child); child.parentElement = parent; parent.mutations++; }
}
beforeEach(() => {
  roots.length = 0;
  vi.stubGlobal("createDiv", () => new Node());
  vi.stubGlobal("MutationObserver", class { observe(): void {} disconnect(): void {} });
  vi.stubGlobal("window", { clearTimeout: () => undefined });
});
afterEach(() => vi.unstubAllGlobals());
describe("mounted panel order", () => {
  it("reorders existing containers and becomes stable on subsequent refreshes", () => {
    const settings = normalizeSettings({ defaultConfig: { panels: ["a", "b", "c"].map(id => ({ id, fields: [] })) } });
    const config = new ConfigResolver(settings), host = new Node();
    const resolver = new PositionResolver(() => undefined);
    vi.spyOn(resolver, "resolve").mockImplementation(() => ({ parent: host as unknown as HTMLElement, reference: null, where: "append", resolvedBy: "test" }));
    const manager = new PanelMountManager(config, {} as PropertyRepository, {} as OptionService, resolver, () => 500, () => false, () => settings.fieldDefaults);
    const view = { file: { path: "Note.md" }, containerEl: host, getMode: () => "preview" } as unknown as MarkdownView;
    manager.refresh(view);
    expect(host.children.map(el => el.dataset.propertyPanelId)).toEqual(["a", "b", "c"]);
    settings.panelOrder = { "after-properties": ["c", "a", "b"] }; config.update(settings);
    manager.refresh(view);
    expect(host.children.map(el => el.dataset.propertyPanelId)).toEqual(["c", "a", "b"]);
    const mutations = host.mutations;
    manager.refresh(view); expect(host.mutations).toBe(mutations);
    manager.destroy(); expect(host.children).toHaveLength(0);
  });
  it("preserves the React root after metadata redraws and filename title saves", () => {
    const settings = normalizeSettings({ defaultConfig: { panels: [{ id: "collapsed-panel", defaultCollapsed: true, fields: [] }] } });
    const config = new ConfigResolver(settings), host = new Node();
    const resolver = new PositionResolver(() => undefined);
    vi.spyOn(resolver, "resolve").mockImplementation(() => ({ parent: host as unknown as HTMLElement, reference: null, where: "append", resolvedBy: "test" }));
    const manager = new PanelMountManager(config, {} as PropertyRepository, {} as OptionService, resolver, () => 500, () => false, () => settings.fieldDefaults);
    const file = { path: "Note.md" };
    const view = { file, containerEl: host, getMode: () => "preview" } as unknown as MarkdownView;
    manager.refresh(view);
    const container = host.children[0]!, root = roots[0]!;
    // Obsidian removes the host's panel container when rebuilding the note DOM.
    container.remove(); config.clear(); manager.refresh(view);
    expect(host.children).toEqual([container]); expect(roots).toHaveLength(1); expect(root.unmount).not.toHaveBeenCalled();
    file.path = "Renamed.md"; config.clear(); manager.refresh(view);
    expect(host.children).toEqual([container]); expect(roots).toHaveLength(1); expect(root.unmount).not.toHaveBeenCalled();
    // A different file must get its own initial state, even at the old path.
    Object.assign(view, { file: { path: "Note.md" } }); manager.refresh(view);
    expect(roots).toHaveLength(2); expect(root.unmount).toHaveBeenCalledOnce();
    expect(host.children[0]).not.toBe(container);
    manager.destroy(); expect(roots[1]!.unmount).toHaveBeenCalledOnce();
  });
});
