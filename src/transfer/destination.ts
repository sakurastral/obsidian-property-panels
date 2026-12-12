import { Notice, Setting, type App } from "obsidian";
import type PropertyPanelsPlugin from "../main";
import type { FolderSuggestAttacher } from "../settings/folder-path-suggest";

const key = "property-panels:export-location";
const chooseLocation = "Computer export was removed. Choose a new default in Import and export.";
export interface Destination {
  kind: "root" | "folder" | "plugin" | "choose";
  folder: string;
}

export function defaultDestination(app: App): Destination {
  const value: unknown = app.loadLocalStorage?.(key);
  // A former Save As preference must never silently create a file in a synced vault.
  if (value === "computer") return { kind: "choose", folder: "" };
  if (value === "plugin") return { kind: "plugin", folder: "" };
  if (typeof value === "string" && value.startsWith("folder/")) return { kind: "folder", folder: value.slice(7) };
  return { kind: "root", folder: "" };
}

export function pluginDirectory(plugin: PropertyPanelsPlugin): string {
  const path = (plugin.manifest.dir ?? plugin.app.vault.configDir + "/plugins/" + plugin.manifest.id)
    .replace(/\\/g, "/").replace(/\/+$/, "");
  if (!path || path.includes(":") || path.split("/").some(part => !part || part === "." || part === "..")) {
    throw new Error("Invalid plugin folder.");
  }
  return path;
}

export function destinationLabel(plugin: PropertyPanelsPlugin, destination: Destination): string {
  if (destination.kind === "choose") return chooseLocation;
  if (destination.kind === "plugin") return "Plugin folder · " + pluginDirectory(plugin);
  return destination.kind === "folder" ? destination.folder : "Vault root";
}

function folderPath(app: App, destination: Destination): string {
  if (destination.kind === "root") return "";
  if (destination.kind !== "folder") throw new Error(chooseLocation);
  const path = destination.folder.replace(/\\/g, "/").replace(/\/+$/, "");
  if (!path.trim() || path.includes(":") || path.split("/").some(part => !part || part === "." || part === "..")) {
    throw new Error("Choose an existing folder inside this vault.");
  }
  const folder = app.vault.getFolderByPath(path);
  if (!folder || folder.path !== path) throw new Error("Export folder not found. Select an existing vault folder.");
  return folder.path;
}

export function rememberDestination(app: App, destination: Destination): void {
  if (destination.kind === "plugin") {
    app.saveLocalStorage(key, "plugin");
    return;
  }
  const path = folderPath(app, destination);
  app.saveLocalStorage(key, path ? "folder/" + path : null);
}

export function renderDestination(plugin: PropertyPanelsPlugin, body: HTMLElement, destination: Destination,
  redraw: () => void, attach: FolderSuggestAttacher): void {
  const row = new Setting(body).setName("Save to");
  if (destination.kind === "choose") row.setDesc(chooseLocation);
  if (destination.kind === "plugin") {
    row.setDesc(pluginDirectory(plugin) + " · Uninstalling the plugin may delete these exports.");
  }
  row.addDropdown(d => {
    if (destination.kind === "choose") d.addOption("choose", "Choose a location");
    d.addOption("root", "Vault root").addOption("folder", "Vault folder").addOption("plugin", "Plugin folder");
    d.setValue(destination.kind).onChange(value => {
      if (value !== "root" && value !== "folder" && value !== "plugin") return;
      destination.kind = value;
      redraw();
    });
  });
  if (destination.kind === "folder") {
    new Setting(body).setName("Vault folder").setDesc("Type to find an existing folder. Choose vault root above for the top level.")
      .addText(t => {
        t.setPlaceholder("Backups/exports").setValue(destination.folder).onChange(path => { destination.folder = path; });
        attach(t.inputEl, path => { destination.folder = path; });
      });
  }
}

export async function saveExport(plugin: PropertyPanelsPlugin, text: string, name: string, destination: Destination): Promise<void> {
  const { vault } = plugin.app;
  const safeName = name.replace(/[^\p{L}\p{N}_ -]/gu, "-").slice(0, 48).trim() || "Settings";
  const stem = "Property Panels - " + safeName + " - " + new Date().toISOString().replace(/[:.]/g, "-");
  if (destination.kind === "plugin") {
    // Hidden config folders are outside Vault.create's file index.
    const dir = pluginDirectory(plugin);
    const adapter = vault.adapter;
    if (!await adapter.exists(dir)) throw new Error("Plugin folder not found. Choose another location.");
    const path = dir + "/" + stem + "-" + crypto.randomUUID().slice(0, 8) + ".json";
    if (await adapter.exists(path)) throw new Error("Export file already exists. Try again.");
    await adapter.write(path, text);
    new Notice("Exported to " + path);
    return;
  }
  const folder = folderPath(plugin.app, destination);
  const path = (folder ? folder + "/" : "") + stem + ".json";
  await vault.create(path, text);
  new Notice("Exported to " + path);
}
