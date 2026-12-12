import { setTimeout } from "node:timers/promises";
import { describe, expect, it, vi, beforeEach } from "vitest";
vi.mock("obsidian", () => import("./helpers/fake-obsidian"));
import { DraftModal } from "../src/settings/draft-modal";
import { SettingsPages } from "../src/settings/settings-pages";
import { renderContentEditor } from "../src/settings/content-editor";
import { renderFieldForm } from "../src/settings/field-editor";
import { createGroup } from "../src/layout/content-tree";
import { createPanel } from "../src/settings/editor-utils";
import { createField } from "../src/settings/defaults";
import { DEFAULT_SETTINGS } from "../src/settings/defaults";
import { Modal, FakeElement, control, button, settingsIn, checkbox, menuAction, elements } from "./helpers/fake-obsidian";
import type PropertyPanelsPlugin from "../src/main";
import type { App } from "obsidian";

const currentModal = () => Modal.opened.at(-1)!;
const settle = async () => { await setTimeout(0); };
beforeEach(() => { Modal.opened = []; });
describe("draft-based settings navigation", () => {
  it("isolates edits and commits only on Done", async () => {
    const original = { name: "Before" };
    const commit = vi.fn(async () => undefined);
    const modal = new DraftModal({} as App, "Test", original, (_el, draft) => { draft.name = "After"; }, commit);
    modal.open();
    expect(original.name).toBe("Before");
    await button(modal.contentEl as unknown as FakeElement, "Cancel").clicked();
    expect(commit).not.toHaveBeenCalled();
    const saved = new DraftModal({} as App, "Test", original, (_el, draft) => { draft.name = "After"; }, commit);
    saved.open();
    await button(saved.contentEl as unknown as FakeElement, "Done").clicked();
    expect(commit).toHaveBeenCalledWith({ name: "After" });
  });
  it("keeps a failed save open so the user can correct it", async () => {
    const modal = new DraftModal({} as App, "Test", {}, () => undefined, async () => { throw new Error("Try again"); });
    modal.open(); await button(modal.contentEl as unknown as FakeElement, "Done").clicked();
    expect((modal as unknown as Modal).closed).toBe(false);
  });
  it("adds panels and fields through drafts, reparents fields, and deletes a group", async () => {
    const settings = structuredClone(DEFAULT_SETTINGS);
    const save = vi.fn(async () => undefined);
    const plugin = { settings, app: {}, saveSettingsAndApply: save } as unknown as PropertyPanelsPlugin;
    const parent = new FakeElement();
    let pages: SettingsPages;
    const render = () => { parent.empty(); pages.render(parent as unknown as HTMLElement); };
    pages = new SettingsPages(plugin, parent as unknown as HTMLElement, render, () => undefined, () => undefined, () => undefined);
    pages.open({ type: "panels" });
    await button(parent, "Add panel").clicked();
    await control(currentModal().contentEl, "Name").change("Books");
    await button(currentModal().contentEl, "Cancel").clicked();
    expect(settings.defaultConfig.panels).toHaveLength(0);
    await button(parent, "Add panel").clicked();
    await control(currentModal().contentEl, "Name").change("Books");
    await button(currentModal().contentEl, "Done").clicked();
    const panel = settings.defaultConfig.panels[0]!;
    expect(panel.name).toBe("Books");
    await button(parent, "Add field").clicked();
    await control(currentModal().contentEl, "Property").change("author");
    expect(panel.fields).toHaveLength(0);
    await button(currentModal().contentEl, "Done").clicked();
    expect(panel.fields[0]!.property).toBe("author");
    await button(parent, "Add group").clicked();
    await button(currentModal().contentEl, "Done").clicked();
    const group = panel.content!.find(node => node.kind === "group")!;
    if (group.kind !== "group") throw new Error("Group expected");
    const row = settingsIn(parent).find(setting => setting.name === "property" && setting.desc === "Text")!;
    await menuAction(row.settingEl, "More actions", "Move to…");
    await control(currentModal().contentEl, "Move to").change(group.id);
    await button(currentModal().contentEl, "Move").clicked();
    await settle();
    expect(group.children).toEqual([{ kind: "field", fieldId: panel.fields[0]!.id }]);
    const groupRow = settingsIn(parent).find(setting => setting.name === group.name && setting.desc.includes("items"))!;
    await menuAction(groupRow.settingEl, "More actions", "Delete");
    expect(panel.fields).toHaveLength(1);
    await button(currentModal().contentEl, "Cancel").clicked();
    expect(panel.fields).toHaveLength(1);
    await menuAction(groupRow.settingEl, "More actions", "Delete");
    await button(currentModal().contentEl, "Delete").clicked();
    await settle();
    expect(panel.fields).toHaveLength(0);
    expect(panel.content).toHaveLength(0);
    expect(save).toHaveBeenCalled();
  });
  it("wraps group headings and children together at every level while keeping contents lazy", () => {
    const leaf = createField("title", "title");
    const inner = { ...createGroup(), name: "Inner", children: [{ kind: "field" as const, fieldId: leaf.id }] };
    const outer = { ...createGroup(), name: "Outer", children: [inner] };
    const panel = { ...createPanel(), fields: [leaf], content: [outer] };
    const plugin = { app: {}, saveSettingsAndApply: async () => undefined } as unknown as PropertyPanelsPlugin;
    const parent = new FakeElement();
    renderContentEditor(parent as unknown as HTMLElement, panel, plugin, () => undefined, () => undefined, () => undefined);
    const nodes = (element: FakeElement): FakeElement[] => [element, ...element.children.flatMap(nodes)];
    const wrapper = nodes(parent).find(element => element.classNames.has("property-panels-content-group-node"))!;
    expect(wrapper.children.some(element => element.setting?.name === "Outer")).toBe(true);
    expect(settingsIn(parent).some(setting => setting.name === "Inner")).toBe(false);
    const toggle = settingsIn(wrapper)[0]!.nameEl.children[0]!;
    expect(toggle.attrs["aria-expanded"]).toBe("false");
    toggle.listeners.click!();
    expect(toggle.attrs["aria-expanded"]).toBe("true");
    const children = wrapper.children.find(element => element.classNames.has("property-panels-content-group-children"))!;
    expect(children.children.some(element => element.classNames.has("property-panels-content-group-node"))).toBe(true);
    expect(settingsIn(children).some(setting => setting.name === "Inner")).toBe(true);
    expect(settingsIn(children).some(setting => setting.name === "title")).toBe(false);
  });
  it("allows each Title to configure its own suggestion source", async () => {
    const field = createField("title", "title");
    const other = createField("subtitle", "title");
    const parent = new FakeElement();
    const persistence = { saveSettings: async () => undefined, saveSettingsAndApply: async () => undefined };
    const render = () => { parent.empty(); renderFieldForm(parent as unknown as HTMLElement, field, persistence, render, () => undefined, () => undefined); };
    render(); await control(parent, "Source type").change("file-property");
    await control(parent, "File path").change("Options.md");
    expect(field.optionSource).toMatchObject({ type: "file-property", path: "Options.md" });
    expect(other.optionSource).toBeUndefined();
    await control(parent, "Source type").change("folder");
    expect(field.optionSource).toMatchObject({ type: "folder", wikilink: false });
  });

});

it("saves multiple note conditions together through the rule draft", async () => {
  const settings = structuredClone(DEFAULT_SETTINGS);
  const plugin = { settings, app: {}, saveSettingsAndApply: async () => undefined } as unknown as PropertyPanelsPlugin;
  const parent = new FakeElement();
  const pages = new SettingsPages(plugin, parent as unknown as HTMLElement, () => undefined, () => undefined, () => undefined, () => undefined);
  pages.open({ type: "rules" });
  pages.render(parent as unknown as HTMLElement);
  await button(parent, "Add rule").clicked();
  const form = currentModal().contentEl;
  await control(form, "Match value").change("Knowledge");
  await button(form, "Add filter").clicked();
  await control(form, "Property name").change("status");
  await settingsIn(form).filter(s => s.name === "Match value")[1]!.controls[0]!.change("Active");
  expect(settings.rules).toHaveLength(0);
  await button(form, "Done").clicked();
  expect(settings.rules[0]?.filters?.conditions.map(c => c.value)).toEqual(["Knowledge", "Active"]);
});

it("switches option operands in Select, Multi-select and Title drafts", async () => {
  for (const type of ["select", "multi-select", "title"] as const) {
    const field = createField("subcategories", type);
    const parent = new FakeElement();
    const persistence = { saveSettings: async () => undefined, saveSettingsAndApply: async () => undefined };
    const render = () => { parent.empty(); renderFieldForm(parent as unknown as HTMLElement, field, persistence, render, () => undefined, () => undefined); };
    render();
    await control(parent, "Source type").change("folder");
    await button(parent, "Add filter").clicked();
    await control(parent, "Property name").change("parent");
    await control(parent, "Match value").change("Manual");
    await control(parent, "Value source").change("current");
    await control(parent, "Current note property").change("categories");
    expect(field.optionSource?.filters?.conditions[0]).toMatchObject({ property: "parent", currentProperty: "categories" });
    expect(settingsIn(parent).some(s => s.name === "Match value")).toBe(false);
    await control(parent, "Value source").change("fixed");
    expect(control(parent, "Match value").value).toBe("Manual");
    expect(field.optionSource?.filters?.conditions[0]?.currentProperty).toBeUndefined();
    await control(parent, "Value source").change("current");
    await control(parent, "Operator").change("empty");
    expect(field.optionSource?.filters?.conditions[0]?.currentProperty).toBeUndefined();
    expect(settingsIn(parent).some(s => s.name === "Value source")).toBe(false);
  }
});

function textarea(root: FakeElement): FakeElement {
  const walk = (node: FakeElement): FakeElement[] => [node, ...node.children.flatMap(walk)];
  return walk(root).find(n => n.tag === "textarea")!;
}
it("copies a field into a different panel and into an expanded group with fresh IDs", async () => {
  const source = createPanel("Source");
  source.fields.push(createField("title"));
  const group = createGroup();
  const target = { ...createPanel("Target"), content: [group] };
  const parent = new FakeElement();
  const plugin = { app: {}, saveSettingsAndApply: async () => undefined } as unknown as PropertyPanelsPlugin;
  const openPanel = (panel: typeof source) => {
    parent.empty();
    renderContentEditor(parent as unknown as HTMLElement, panel, plugin, () => undefined, () => undefined, () => undefined);
  };
  openPanel(source);
  await menuAction(parent, "More actions", "Copy to clipboard");
  const text = textarea(currentModal().contentEl).value;
  await button(currentModal().contentEl, "Done").clicked();
  openPanel(target);
  const paste = async (container: FakeElement) => {
    if (container === parent) await button(container, "Paste").clicked();
    else await menuAction(container, "Add to group", "Paste");
    const input = textarea(currentModal().contentEl);
    input.value = text;
    input.listeners.input!();
    await button(currentModal().contentEl, "Paste").clicked();
  };
  await paste(parent);
  expect(target.fields).toHaveLength(1);
  expect(target.fields[0]?.id).not.toBe(source.fields[0]?.id);
  const wrapper = elements(parent).find(el => el.classNames.has("property-panels-content-group-node"))!;
  await paste(wrapper);
  expect(target.fields).toHaveLength(2);
  expect(group.children).toEqual([{ kind: "field", fieldId: target.fields[1]?.id }]);
  expect(target.fields[1]?.id).not.toBe(target.fields[0]?.id);
});

it("creates a partial export profile, previews a reset, requires confirmation and restores", async () => {
  const settings = structuredClone(DEFAULT_SETTINGS);
  const first = createPanel("Share");
  const other = createPanel("Private");
  settings.defaultConfig.panels = [first, other];
  let disk = "";
  let exported = "";
  const plugin = {
    settings, manifest: { dir: ".test-config/plugins/property-panels" },
    app: { vault: {
      create: async (_path: string, value: string) => { exported = value; },
      adapter: { exists: async () => !!disk, read: async () => disk, write: async (_p: string, value: string) => { disk = value; } }
    } }, persistSettings: async () => undefined, saveData: async () => undefined, applySettings: () => undefined
  } as unknown as PropertyPanelsPlugin;
  const parent = new FakeElement();
  let pages: SettingsPages;
  const render = () => { parent.empty(); pages.render(parent as unknown as HTMLElement); };
  pages = new SettingsPages(plugin, parent as unknown as HTMLElement, render, () => undefined, () => undefined, () => undefined);
  pages.open({ type: "transfer" });
  await button(parent, "New profile").clicked();
  const edit = currentModal().contentEl;
  await control(edit, "Profile name").change("Shared only");
  await button(edit, "Clear").clicked();
  const share = checkbox(edit, "Share"); share.checked = true; share.listeners.change!();
  await button(edit, "Done").clicked();
  await control(parent, "Default export profile").change(settings.exportProfiles!.items[0]!.id);
  await button(parent, "Quick export").clicked();
  expect(exported).toContain("Share");
  expect(exported).not.toContain("Private");
  await button(parent, "Import").clicked();
  const input = textarea(currentModal().contentEl);
  input.value = exported;
  input.listeners.input!();
  await button(currentModal().contentEl, "Preview").clicked();
  const preview = currentModal().contentEl;
  await control(preview, "Import mode").change("reset");
  await button(preview, "Import").clicked();
  expect(plugin.settings.defaultConfig.panels).toHaveLength(2);
  expect(elements(preview).some(el => el.text === "1 removed")).toBe(true);
  expect(disk).toBe("");
  await control(preview, "Apply these changes").change(true);
  await button(preview, "Import").clicked();
  expect(plugin.settings.defaultConfig.panels).toHaveLength(1);
  expect(disk).toContain("Private");
  await button(parent, "Restore backup").clicked();
  await control(currentModal().contentEl, "Apply these changes").change(true);
  await button(currentModal().contentEl, "Restore").clicked();
  expect(plugin.settings.defaultConfig.panels).toHaveLength(2);
  expect(plugin.settings.exportProfiles?.items[0]?.name).toBe("Shared only");
});
