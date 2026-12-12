import { describe, expect, it, vi } from "vitest";
import { button, control, FakeElement, Modal, checkbox, menuAction, elements, settingsIn } from "./helpers/fake-obsidian";
import { PropertyPanelsSettingTab } from "../src/settings/settings-tab";
import { DEFAULT_SETTINGS, createField } from "../src/settings/defaults";
import { createPanel } from "../src/settings/editor-utils";
import { everything } from "../src/transfer/scope";
import { selectionEditor } from "../src/transfer/selection-editor";
import { renderContentEditor } from "../src/settings/content-editor";
import type PropertyPanelsPlugin from "../src/main";
import type { PanelRule } from "../src/types";
vi.mock("obsidian", () => import("./helpers/fake-obsidian"));

const last = () => Modal.opened.at(-1)!;
function fixture() {
  const settings = structuredClone(DEFAULT_SETTINGS);
  const panel = createPanel("Cover");
  panel.fields = [createField("categories", "multi-select")];
  settings.defaultConfig.panels = [panel, createPanel("Connections")];
  const rule: PanelRule = {
    id: "example", enabled: true, name: "Books", priority: 1, matchType: "folder",
    matchMode: "folder-only", value: "Book", inheritance: "extend", config: { panels: [createPanel("Author"), createPanel("Genre")] }
  };
  settings.rules = [rule];
  const saveSettingsAndApply = vi.fn(async () => undefined);
  const plugin = { app: {}, settings, saveSettingsAndApply } as unknown as PropertyPanelsPlugin;
  const tab = new PropertyPanelsSettingTab(plugin.app, plugin);
  const open = (name: string) => {
    for (const group of tab.getSettingDefinitions()) {
      if (!("type" in group) || group.type !== "group") continue;
      for (const item of group.items ?? []) {
        if ("type" in item && item.type === "page" && item.name === name && item.page) {
          const page = item.page();
          page.display();
          return page.containerEl as unknown as FakeElement;
        }
      }
    }
    throw new Error("Missing page " + name);
  };
  return { settings, panel, plugin, saveSettingsAndApply, tab, open };
}
describe("Settings UI", () => {
  it("starts with panel configuration and opens all four native pages", () => {
    const { tab, open } = fixture();
    expect(tab.getSettingDefinitions()[0]).toMatchObject({ heading: "Panel configuration" });
    expect(button(open("Default panels"), "Add panel")).toBeDefined();
    expect(button(open("Note rules"), "Add rule")).toBeDefined();
    expect(button(open("Panel display order"), "Move down")).toBeDefined();
    expect(button(open("Import and export"), "Choose items")).toBeDefined();
  });
  it("returns from nested rule panels one level at a time", async () => {
    const page = fixture().open("Note rules");
    await button(page, "Edit").clicked();
    const row = settingsIn(page).find(s => s.name === "Author")!;
    await button(row.settingEl, "Edit").clicked();
    await button(page, "‹ Books").clicked();
    expect(button(page, "Add panel")).toBeDefined();
    await button(page, "‹ Note rules").clicked();
    expect(button(page, "Add rule")).toBeDefined();
  });
  it("retains a panel if confirmation is cancelled or saving fails", async () => {
    const { settings, plugin, saveSettingsAndApply, open } = fixture();
    const page = open("Default panels");
    await menuAction(page, "Panel actions", "Delete");
    await button(last().contentEl, "Cancel").clicked();
    expect(saveSettingsAndApply).not.toHaveBeenCalled();
    plugin.saveSettingsAndApply = async () => { throw new Error("Write failed"); };
    await menuAction(page, "Panel actions", "Delete");
    await button(last().contentEl, "Delete").clicked();
    expect(last().closed).toBe(false);
    expect(settings.defaultConfig.panels.map(p => p.name)).toEqual(["Cover", "Connections"]);
  });
  it("requires rule deletion confirmation with panel and field counts", async () => {
    const { settings, open } = fixture();
    const page = open("Note rules");
    await menuAction(page, "Rule actions", "Delete");
    expect(elements(last().contentEl).some(el => el.text.includes("2 panels and 0 fields"))).toBe(true);
    expect(settings.rules).toHaveLength(1);
    await button(last().contentEl, "Delete").clicked();
    expect(settings.rules).toHaveLength(0);
  });
  it("shows single-line options only when relevant and discards cancelled drafts", async () => {
    const { panel, plugin } = fixture();
    const root = new FakeElement();
    renderContentEditor(root as unknown as HTMLElement, panel, plugin, () => undefined, () => undefined, () => undefined);
    await button(root, "Edit").clicked();
    const editor = last().contentEl;
    expect(settingsIn(editor).some(s => s.name === "Single-line add control")).toBe(false);
    await control(editor, "Multi-select layout").change("single-line");
    expect(control(editor, "Single-line add control")).toBeDefined();
    await button(editor, "Cancel").clicked();
    expect(panel.fields[0]?.multiSelectLayout).toBeUndefined();
  });
  it("restores a field after a failed delete and lets the user retry", async () => {
    const { panel, plugin } = fixture();
    const root = new FakeElement();
    renderContentEditor(root as unknown as HTMLElement, panel, plugin, () => undefined, () => undefined, () => undefined);
    await menuAction(root, "More actions", "Delete");
    plugin.saveSettingsAndApply = async () => { throw new Error("Disk full"); };
    await button(last().contentEl, "Delete").clicked();
    expect(panel.fields[0]?.property).toBe("categories");
    expect(last().closed).toBe(false);
    plugin.saveSettingsAndApply = async () => undefined;
    await button(last().contentEl, "Delete").clicked();
    expect(panel.content).toEqual([]);
    expect(panel.fields).toEqual([]);
  });
  it("keeps the advanced section open on redraw and clears a layout override", async () => {
    const { panel, open } = fixture();
    panel.layout = { columns: 2 };
    const root = open("Default panels");
    await button(root, "Edit").clicked();
    await button(root, "Edit").clicked();
    const editor = last().contentEl;
    const advanced = () => elements(editor).find(el => el.dataset.section === "panel-advanced")!;
    expect(advanced().open).toBe(false);
    advanced().open = true;
    await control(editor, "Override inherited layout").change(false);
    expect(advanced().open).toBe(true);
    await button(editor, "Done").clicked();
    expect(panel.layout).toBeUndefined();
  });
  it("retains selection during search and shows partial parents", () => {
    const { settings } = fixture();
    const root = new FakeElement();
    const selected = everything();
    const render = () => {
      root.empty();
      selectionEditor(root as unknown as HTMLElement, settings, selected, render);
    };
    render();
    const box = checkbox(root, "Genre");
    box.checked = false;
    box.listeners.change!();
    expect(checkbox(root, "All note rules").indeterminate).toBe(true);
    expect(checkbox(root, "Books").indeterminate).toBe(true);
    const search = elements(root).find(el => el.listeners.input)!;
    search.value = "author";
    search.listeners.input!();
    expect(checkbox(root, "Author").checked).toBe(true);
    expect(() => checkbox(root, "Genre")).toThrow();
    elements(root).find(el => el.text === "Collapse all")!.listeners.click!();
    expect(() => checkbox(root, "Author")).toThrow();
    elements(root).find(el => el.text === "Expand all")!.listeners.click!();
    expect(checkbox(root, "Genre").checked).toBe(false);
    expect(checkbox(root, "Cover").checked).toBe(true);
  });
});
