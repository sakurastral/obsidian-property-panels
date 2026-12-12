import { describe, expect, it, vi } from "vitest";
vi.mock("obsidian", () => import("./helpers/fake-obsidian"));
import { createField, DEFAULT_SETTINGS } from "../src/settings/defaults";
import { createPanel } from "../src/settings/editor-utils";
import { createGroup, contentFieldIds } from "../src/layout/content-tree";
import { normalizeSettings } from "../src/settings/settings-normalizer";
import { changes, exportText, parseSettings, planImport, warnings } from "../src/transfer/configuration";
import { everything, nothing, missingReferences, readProfiles, type Selection } from "../src/transfer/scope";
import { copyNode, readNode } from "../src/transfer/validation";
import { applyImport, defaultProfile, quickExport, readBackup } from "../src/transfer/storage";
import type PropertyPanelsPlugin from "../src/main";
import type { PluginSettings } from "../src/types";

function fixture() {
  const settings = structuredClone(DEFAULT_SETTINGS);
  const cover = createPanel("Cover");
  const field = createField("topic", "select");
  field.optionSource = { type: "folder", recursive: true, value: "basename", wikilink: true, path: "Topics", sort: true,
    filters: { mode: "all", conditions: [{ field: "property", property: "parent", op: "is", value: "", currentProperty: "categories" }] } };
  const group = createGroup();
  const inner = createGroup();
  group.weights = [2, 1];
  group.fixedWidths = [0, 60];
  inner.children = [{ kind: "field", fieldId: field.id }];
  const other = createField("status");
  group.children = [inner, { kind: "field", fieldId: other.id }];
  cover.content = [group];
  cover.fields = [field, other];
  const info = createPanel("Simple Info");
  const extra = createPanel("Extra");
  settings.defaultConfig.panels = [cover, info];
  settings.rules = [{ id: "course", name: "Course", enabled: true, matchType: "tag", value: "course",
    matchMode: "folder-only", inheritance: "extend", priority: 8,
    config: { panels: [{ ...cover, name: "Override" }, extra] } }];
  settings.panelOrder = { "after-properties": [info.id, cover.id] };
  const selected: Selection = { sections: [], panels: [cover.id], rules: [{ id: "course", panels: [cover.id] }] };
  settings.exportProfiles = { defaultId: "one", items: [{ id: "one", name: "Cover", selection: selected }] };
  return { settings: normalizeSettings(settings), group, cover, field, info, extra, selected };
}
describe("portable content", () => {
  it("remaps nested references on each paste and keeps filters and sizing", () => {
    const { cover, group, field } = fixture();
    const text = copyNode(cover, group);
    const first = readNode(text, 0);
    const second = readNode(text, 6);
    expect(first.node).toMatchObject({ kind: "group", weights: [2, 1], fixedWidths: [0, 60] });
    expect(first.fields[0]?.optionSource).toEqual(field.optionSource);
    expect(contentFieldIds([first.node])).toEqual(first.fields.map(f => f.id));
    expect(first.fields[0]?.id).not.toBe(field.id);
    expect(first.fields[0]?.id).not.toBe(second.fields[0]?.id);
    if (first.node.kind !== "group" || second.node.kind !== "group") throw new Error("Missing group");
    expect(first.node.id).not.toBe(second.node.id);
    expect(first.node.children[0]).not.toEqual(second.node.children[0]);
    expect(() => readNode(text, 7)).toThrow();
  });
  it("exports only the selected field and rejects dangling references and unrelated data", () => {
    const { field, cover } = fixture();
    const text = copyNode(cover, { kind: "field", fieldId: field.id });
    expect(readNode(text, 8).fields).toHaveLength(1);
    expect(text).not.toContain("status");
    expect(() => readNode(text.replace(field.id, "wrong"), 0)).toThrow();
    expect(() => readNode(exportText(DEFAULT_SETTINGS), 0)).toThrow();
  });
});
describe("portable settings", () => {
  it("round trips settings and raw schema 2, preserving override IDs and order", () => {
    const { settings } = fixture();
    for (const text of [exportText(settings), JSON.stringify(settings)]) {
      const incoming = parseSettings(text);
      const after = planImport(DEFAULT_SETTINGS, incoming, incoming.available, "reset");
      expect(after).toEqual(settings);
      expect(changes(settings, after)).toEqual([]);
    }
  });
  it("limits output and keeps the target rule and unrelated panels during partial overwrite", () => {
    const { settings, selected } = fixture();
    const text = exportText(settings, selected);
    expect(text).not.toContain("Simple Info");
    expect(text).not.toContain("Extra");
    expect(text).not.toContain("exportProfiles");
    const source = parseSettings(text);
    settings.rules[0]!.priority = 77;
    settings.rules[0]!.config.panels![0]!.name = "Old";
    const after = planImport(settings, source, source.available, "overwrite");
    expect(after.rules[0]?.priority).toBe(77);
    expect(after.rules[0]?.config.panels?.map(p => p.name)).toEqual(["Override", "Extra"]);
    expect(settings.rules[0]?.config.panels?.[0]?.name).toBe("Old");
    expect(after.defaultConfig.panels).toHaveLength(2);
  });
  it("uses IDs for collisions, even if another panel has the same name", () => {
    const { settings } = fixture();
    const incoming = parseSettings(exportText(settings));
    const local = structuredClone(settings);
    local.defaultConfig.panels[0]!.name = "Local";
    local.defaultConfig.panels.push(createPanel("Cover"));
    local.behavior.textSaveDelay = 900;
    const merge = planImport(local, incoming, incoming.available, "merge");
    expect(merge.defaultConfig.panels.map(p => p.name)).toEqual(["Local", "Simple Info", "Cover"]);
    expect(merge.behavior.textSaveDelay).toBe(900);
    const overwrite = planImport(local, incoming, incoming.available, "overwrite");
    expect(overwrite.defaultConfig.panels.map(p => p.name)).toEqual(["Cover", "Simple Info", "Cover"]);
    const replace = planImport(local, incoming, incoming.available, "replace");
    expect(replace.defaultConfig.panels).toHaveLength(2);
    expect(changes(local, replace).some(line => line.includes("Remove"))).toBe(true);
  });
  it("lets a full file be narrowed at import and resets omitted sections only for Replace all", () => {
    const { settings, cover } = fixture();
    const source = parseSettings(exportText(settings));
    const subset = { ...nothing(), panels: [cover.id] };
    const partial = planImport(settings, source, subset, "replace");
    expect(partial.rules).toHaveLength(1);
    expect(partial.defaultConfig.panels).toHaveLength(2);
    const reset = planImport(settings, source, subset, "reset");
    expect(reset.rules).toHaveLength(0);
    expect(reset.defaultConfig.panels).toHaveLength(1);
    expect(reset.exportProfiles).toBeUndefined();
    expect(() => planImport(settings, source, nothing(), "reset")).toThrow();
  });
  it("tracks live all vs fixed IDs and reports missing dependencies", () => {
    const { settings, selected } = fixture();
    settings.defaultConfig.panels.push(createPanel("Added later"));
    expect(exportText(settings, everything())).toContain("Added later");
    expect(exportText(settings, selected)).not.toContain("Added later");
    expect(warnings(settings, () => false)).toContain("Missing option source · Topics");
    settings.defaultConfig.panels.shift();
    expect(missingReferences(settings, selected)).toHaveLength(1);
    expect(() => exportText(settings, selected)).toThrow();
    expect(defaultProfile(settings)?.name).toBe("Cover");
  });
  it("blocks invalid schemas, malformed profiles, duplicate panels and broken content", () => {
    const { settings, cover } = fixture();
    expect(() => parseSettings("{}")).toThrow();
    expect(() => parseSettings(JSON.stringify({ ...settings, schemaVersion: 42 }))).toThrow();
    expect(() => readProfiles({ defaultId: "missing", items: [] })).toThrow();
    settings.defaultConfig.panels.push(cover);
    expect(() => parseSettings(JSON.stringify(settings))).toThrow();
    settings.defaultConfig.panels = [cover];
    cover.content = [];
    expect(() => parseSettings(JSON.stringify(settings))).toThrow();
  });
});
function storageFixture() {
  let disk = "";
  let exported = "";
  const adapter = { exists: async () => !!disk, read: async () => disk, write: async (_path: string, text: string) => { disk = text; } };
  const saveData = vi.fn(async (_value: PluginSettings) => undefined);
  const plugin = {
    manifest: { dir: ".test-config/plugins/property-panels" },
    app: { vault: { adapter, create: async (_path: string, text: string) => { exported = text; } } },
    settings: fixture().settings, applySettings: vi.fn(), saveData
  } as unknown as PropertyPanelsPlugin;
  return { plugin, adapter, saveData, exported: () => exported };
}
describe("backup and quick export", () => {
  it("backs up before saving, can restore, and checks stale previews", async () => {
    const { plugin } = storageFixture();
    const before = plugin.settings;
    await applyImport(plugin, JSON.stringify(before), structuredClone(DEFAULT_SETTINGS));
    const backup = parseSettings(await readBackup(plugin));
    expect(backup.settings).toEqual(before);
    expect(plugin.settings.rules).toHaveLength(0);
    await expect(applyImport(plugin, JSON.stringify(before), before)).rejects.toThrow();
    await applyImport(plugin, JSON.stringify(plugin.settings), backup.settings);
    expect(plugin.settings).toEqual(before);
  });
  it("leaves live settings alone when backup verification or persistence fails", async () => {
    const { plugin, adapter, saveData } = storageFixture();
    const before = plugin.settings;
    const read = adapter.read;
    adapter.read = async () => "corrupt";
    await expect(applyImport(plugin, JSON.stringify(before), DEFAULT_SETTINGS)).rejects.toThrow();
    expect(saveData).not.toHaveBeenCalled();
    adapter.read = read;
    plugin.saveData = async () => { throw new Error("disk full"); };
    await expect(applyImport(plugin, JSON.stringify(before), DEFAULT_SETTINGS)).rejects.toThrow();
    expect(plugin.settings).toBe(before);
  });
  it("exports the latest selection through the default profile", async () => {
    const { plugin, exported } = storageFixture();
    plugin.settings.defaultConfig.panels[0]!.name = "Updated cover";
    await quickExport(plugin);
    expect(exported()).toContain("Updated cover");
    expect(exported()).not.toContain("Simple Info");
  });
});

it("keeps the previous restore point if saving a restore fails", async () => {
  const { plugin } = storageFixture();
  const old = plugin.settings;
  await applyImport(plugin, JSON.stringify(old), structuredClone(DEFAULT_SETTINGS));
  const backup = await readBackup(plugin);
  plugin.saveData = async () => { throw new Error("Cannot persist"); };
  await expect(applyImport(plugin, JSON.stringify(plugin.settings), old)).rejects.toThrow();
  expect(await readBackup(plugin)).toBe(backup);
  expect(plugin.settings.rules).toHaveLength(0);
});

it("does not treat a partial export as a full restore point", async () => {
  const { plugin, adapter } = storageFixture();
  await adapter.write("before-import.json", exportText(plugin.settings, { ...nothing(), sections: ["layout"] }));
  await expect(readBackup(plugin)).rejects.toThrow();
});
