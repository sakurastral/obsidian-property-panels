import { describe, expect, it, vi } from "vitest";
import { parseSettings } from "../src/transfer/configuration";
import type { App } from "obsidian";
import { button, control, FakeElement, Modal, Platform } from "./helpers/fake-obsidian";
import type PropertyPanelsPlugin from "../src/main";
import { DEFAULT_SETTINGS } from "../src/settings/defaults";
import { defaultDestination, rememberDestination, saveExport } from "../src/transfer/destination";
import { quickExport } from "../src/transfer/storage";
import { renderTransfer } from "../src/transfer/transfer-page";
import { nothing } from "../src/transfer/scope";

const folder = "Assets/設定備份";
const pluginFolder = { kind: "plugin", folder: "" } as const;
const dir = ".custom/plugins/obsidian-property-panels";
function fixture(initial?: string) {
  let local: unknown = initial;
  const disk = new Map<string, string>();
  const directories = new Set([dir]);
  const adapter = {
    exists: async (path: string) => directories.has(path) || disk.has(path),
    write: vi.fn(async (path: string, text: string) => { disk.set(path, text); })
  };
  const paths: string[] = [];
  const files: string[] = [];
  const folders = new Set([folder]);
  const app = {
    loadLocalStorage: () => local,
    saveLocalStorage: (_key: string, value: unknown) => { local = value; },
    vault: {
      configDir: ".custom", adapter,
      getFolderByPath: (path: string) => folders.has(path) ? { path } : null,
      create: async (path: string, text: string) => { paths.push(path); files.push(text); }
    }
  } as unknown as App;
  const plugin = { app, manifest: { dir, id: "property-panels" }, settings: structuredClone(DEFAULT_SETTINGS) } as unknown as PropertyPanelsPlugin;
  const root = new FakeElement();
  const render = () => {
    root.empty();
    renderTransfer(root as unknown as HTMLElement, plugin, render, () => undefined, () => undefined);
  };
  return { disk, adapter, directories, app, plugin, paths, files, folders, render, root };
}
const last = () => Modal.opened.at(-1)!;

describe("Export locations", () => {
  it("keeps the default local and allows a one-time override", async () => {
    const { app, plugin, paths, files, root, render } = fixture();
    await quickExport(plugin);
    expect(paths[0]).toMatch(/^Property Panels - Full backup - [^/]+\.json$/);
    render();
    await button(root, "Change location").clicked();
    await control(last().contentEl, "Save to").change("folder");
    await control(last().contentEl, "Vault folder").change(folder + "/");
    await button(last().contentEl, "Done").clicked();
    expect(defaultDestination(app)).toEqual({ kind: "folder", folder });
    await button(root, "Choose items").clicked();
    await control(last().contentEl, "Save to").change("root");
    await button(last().contentEl, "Save JSON").clicked();
    await quickExport(plugin);
    expect(paths[1]).toMatch(/^Property Panels - Settings/);
    expect(paths[2]?.startsWith(folder + "/Property Panels")).toBe(true);
    expect(files[2]).not.toContain(folder);
    expect(defaultDestination(fixture().app).kind).toBe("root");
    rememberDestination(app, { kind: "root", folder: "" });
    expect(defaultDestination(app).kind).toBe("root");
  });
  it("keeps a profile selection while changing its output folder", async () => {
    const { root, render, plugin, paths, files } = fixture();
    plugin.settings.exportProfiles = { items: [
      { id: "test", name: "A/B", selection: { ...nothing(), sections: ["layout"] } }
    ] };
    render();
    await button(root, "Export").clicked();
    await control(last().contentEl, "Save to").change("folder");
    await control(last().contentEl, "Vault folder").change(folder);
    await button(last().contentEl, "Save JSON").clicked();
    expect(paths[0]?.startsWith(folder + "/Property Panels - A-B - ")).toBe(true);
    expect(files[0]).toContain('"layout"');
    expect(files[0]).not.toContain('"behavior"');
  });
  it("does not write to root when the saved folder no longer exists", async () => {
    const { app, folders, plugin, paths } = fixture();
    rememberDestination(app, { kind: "folder", folder });
    folders.clear();
    await expect(quickExport(plugin)).rejects.toThrow();
    expect(paths).toHaveLength(0);
  });
  it("rejects blank, missing, absolute and traversing folders", async () => {
    const { plugin, paths } = fixture();
    for (const path of ["", " ", "/", "Missing", "/tmp", "C:\\tmp", "Assets/../Private", "A\\..\\B"]) {
      await expect(saveExport(plugin, "{}", "Test", { kind: "folder", folder: path })).rejects.toThrow();
    }
    expect(paths).toHaveLength(0);
  });
  it("offers the actual plugin directory on desktop and mobile for one-time exports", async () => {
    const original = Platform.isDesktopApp;
    try {
      for (const desktop of [true, false]) {
        Platform.isDesktopApp = desktop;
        const { root, render, disk, paths, app } = fixture();
        render();
        await button(root, "Choose items").clicked();
        const modal = last();
        const select = control(modal.contentEl, "Save to");
        expect(select.options.computer).toBeUndefined();
        expect(select.options.plugin).toBe("Plugin folder");
        await select.change("plugin");
        await button(modal.contentEl, "Save JSON").clicked();
        expect(modal.closed).toBe(true);
        expect([...disk.keys()][0]).toMatch(/^\.custom\/plugins\/obsidian-property-panels\/Property Panels - Settings - [^/]+\.json$/);
        expect(paths).toEqual([]);
        expect(defaultDestination(app).kind).toBe("root");
      }
    } finally { Platform.isDesktopApp = original; }
  });
  it("never redirects an old computer preference until the user chooses a destination", async () => {
    const { root, app, render, plugin, disk, paths } = fixture("computer");
    await expect(quickExport(plugin)).rejects.toThrow("Choose a new default");
    render();
    await button(root, "Change location").clicked();
    const modal = last();
    await button(modal.contentEl, "Done").clicked();
    expect(modal.closed).toBe(false);
    expect(paths).toHaveLength(0);
    expect(disk.size).toBe(0);
    await control(modal.contentEl, "Save to").change("plugin");
    await button(modal.contentEl, "Done").clicked();
    expect(defaultDestination(app)).toEqual(pluginFolder);
    await quickExport(plugin);
    expect(disk.size).toBe(1);
    expect(parseSettings([...disk.values()][0]!).settings.behavior).toEqual(plugin.settings.behavior);
  });
  it("uses the configured directory and manifest ID when dir is absent", async () => {
    const { plugin, disk, directories } = fixture("plugin");
    delete plugin.manifest.dir;
    directories.add(".custom/plugins/property-panels");
    await quickExport(plugin);
    expect([...disk.keys()][0]?.startsWith(".custom/plugins/property-panels/Property Panels - ")).toBe(true);
  });
  it("keeps repeated exports separate from settings and the recovery file", async () => {
    const { plugin, disk } = fixture();
    disk.set(dir + "/data.json", "original");
    disk.set(dir + "/before-import.json", "recovery");
    await Promise.all(["一", "二"].map(value => saveExport(plugin, value, "../A/B", pluginFolder)));
    expect(disk.size).toBe(4);
    expect(disk.get(dir + "/data.json")).toBe("original");
    expect(disk.get(dir + "/before-import.json")).toBe("recovery");
    expect([...disk.values()]).toEqual(expect.arrayContaining(["一", "二"]));
    for (const path of disk.keys()) expect(path.slice(0, path.lastIndexOf("/"))).toBe(dir);
  });
  it("refuses to overwrite an existing export", async () => {
    const { plugin, adapter } = fixture("plugin");
    adapter.exists = async () => true;
    await expect(quickExport(plugin)).rejects.toThrow("already exists");
    expect(adapter.write).not.toHaveBeenCalled();
  });
  it("rejects invalid or missing plugin folders without a fallback write", async () => {
    const { plugin, paths, adapter } = fixture("plugin");
    for (const path of ["", "/tmp", "../plugins", "C:\\temp", "Missing"]) {
      plugin.manifest.dir = path;
      await expect(quickExport(plugin)).rejects.toThrow();
    }
    expect(adapter.write).not.toHaveBeenCalled();
    expect(paths).toEqual([]);
  });
  it("keeps the dialog open after an adapter failure", async () => {
    const { render, root, paths, adapter } = fixture("plugin");
    adapter.write.mockRejectedValueOnce(new Error("Disk full"));
    render();
    await button(root, "Choose items").clicked();
    await button(last().contentEl, "Save JSON").clicked();
    expect(last().closed).toBe(false);
    expect(paths).toEqual([]);
  });
});
