import { describe, expect, it, vi } from "vitest";
import type { App } from "obsidian";
import { button, control, FakeElement, Modal, Platform } from "./helpers/fake-obsidian";
import type PropertyPanelsPlugin from "../src/main";
import { DEFAULT_SETTINGS } from "../src/settings/defaults";
import { defaultDestination, rememberDestination, saveExport } from "../src/transfer/destination";
import { quickExport } from "../src/transfer/storage";
import { renderTransfer } from "../src/transfer/transfer-page";
import { saveOnComputer, type SaveHost } from "../src/transfer/desktop-save";
import { nothing } from "../src/transfer/scope";
vi.mock("obsidian", () => import("./helpers/fake-obsidian"));

const folder = "Assets/設定備份";
const computer = { kind: "computer", folder: "" } as const;
function fixture() {
  let local: unknown;
  const paths: string[] = [];
  const files: string[] = [];
  const folders = new Set([folder]);
  const app = {
    loadLocalStorage: () => local,
    saveLocalStorage: (_key: string, value: unknown) => { local = value; },
    vault: {
      getFolderByPath: (path: string) => folders.has(path) ? { path } : null,
      create: async (path: string, text: string) => { paths.push(path); files.push(text); }
    }
  } as unknown as App;
  const plugin = { app, settings: structuredClone(DEFAULT_SETTINGS) } as unknown as PropertyPanelsPlugin;
  const root = new FakeElement();
  const render = () => {
    root.empty();
    renderTransfer(root as unknown as HTMLElement, plugin, render, () => undefined, () => undefined);
  };
  return { app, plugin, paths, files, folders, render, root };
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
    const { app, paths } = fixture();
    for (const path of ["", " ", "/", "Missing", "/tmp", "C:\\tmp", "Assets/../Private", "A\\..\\B"]) {
      await expect(saveExport(app, "{}", "Test", { kind: "folder", folder: path })).rejects.toThrow();
    }
    expect(paths).toHaveLength(0);
  });
  it("does not offer desktop saving on mobile", async () => {
    const { root, render, app } = fixture();
    Platform.isDesktopApp = false;
    try {
      render();
      await button(root, "Choose items").clicked();
      expect(control(last().contentEl, "Save to").options.computer).toBeUndefined();
      await expect(saveExport(app, "{}", "Test", computer, {})).rejects.toThrow();
    } finally { Platform.isDesktopApp = true; }
  });
});

describe("Save As", () => {
  it("writes UTF-8 JSON to the selected handle and closes the stream", async () => {
    const { app, paths } = fixture();
    const events: string[] = [];
    const host: SaveHost = { showSaveFilePicker: async options => {
      expect(options.suggestedName).toMatch(/\.json$/);
      return { name: "設定.json", createWritable: async () => ({
        write: async value => { events.push(value); }, close: async () => { events.push("closed"); },
        abort: async () => { events.push("aborted"); }
      }) };
    } };
    expect(await saveExport(app, '{"值":1}', "Test", computer, host)).toBe(true);
    expect(events).toEqual(['{"值":1}', "closed"]);
    expect(paths).toHaveLength(0);
  });
  it("keeps the selection open after cancelling without a second dialog or vault write", async () => {
    const { root, render, paths } = fixture();
    const load = vi.fn();
    render();
    await button(root, "Choose items").clicked();
    const modal = last();
    const host = { showSaveFilePicker: async () => { throw new DOMException("Cancelled", "AbortError"); }, require: load };
    Object.assign(modal.contentEl, { ownerDocument: { defaultView: host } });
    await control(modal.contentEl, "Save to").change("computer");
    await button(modal.contentEl, "Save JSON").clicked();
    expect(modal.closed).toBe(false);
    expect(load).not.toHaveBeenCalled();
    expect(paths).toHaveLength(0);
    await control(modal.contentEl, "Save to").change("root");
    await button(modal.contentEl, "Save JSON").clicked();
    expect(paths).toHaveLength(1);
  });
  it("aborts on a write failure without opening the fallback dialog", async () => {
    const abort = vi.fn(async () => undefined);
    const load = vi.fn();
    const host = { require: load, showSaveFilePicker: async () => ({
      name: "settings.json", createWritable: async () => ({
        write: async () => { throw new Error("Disk full"); }, close: async () => undefined, abort
      })
    }) };
    await expect(saveOnComputer(host, "x.json", "{}")).rejects.toThrow();
    expect(abort).toHaveBeenCalledTimes(1);
    expect(load).not.toHaveBeenCalled();
  });
  it("uses only the selected desktop JSON path when the web picker is unavailable", async () => {
    const writeFile = vi.fn(async () => undefined);
    const result = { canceled: true, filePath: "D:\\Downloads\\test.json" };
    const host: SaveHost = { require: name => name === "electron"
      ? { remote: { dialog: { showSaveDialog: async () => result } } }
      : { promises: { writeFile } } };
    expect(await saveOnComputer(host, "x.json", "{}")).toBe(false);
    expect(writeFile).not.toHaveBeenCalled();
    result.canceled = false;
    expect(await saveOnComputer(host, "x.json", "{}")).toBe(true);
    expect(writeFile).toHaveBeenCalledWith(result.filePath, "{}", "utf8");
    result.filePath = "note.md";
    await expect(saveOnComputer(host, "x.json", "{}")).rejects.toThrow();
    expect(writeFile).toHaveBeenCalledTimes(1);
  });
  it("reports an unavailable dialog without creating a vault file", async () => {
    const { app, paths } = fixture();
    await expect(saveExport(app, "{}", "Test", computer, {})).rejects.toThrow();
    expect(paths).toHaveLength(0);
  });
});
