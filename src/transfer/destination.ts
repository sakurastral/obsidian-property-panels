import { Notice, Platform, Setting, type App } from "obsidian";
import type { FolderSuggestAttacher } from "../settings/folder-path-suggest";
import { saveOnComputer, type SaveHost } from "./desktop-save";

const key = "property-panels:export-location";
export interface Destination {
  kind: "root" | "folder" | "computer";
  folder: string;
}

export function defaultDestination(app: App): Destination {
  const value: unknown = app.loadLocalStorage?.(key);
  if (value === "computer") return { kind: "computer", folder: "" };
  if (typeof value === "string" && value.startsWith("folder/")) return { kind: "folder", folder: value.slice(7) };
  return { kind: "root", folder: "" };
}
export function destinationLabel(destination: Destination): string {
  if (destination.kind === "computer") return "Computer · Ask each time";
  return destination.kind === "folder" ? destination.folder : "Vault root";
}

function folderPath(app: App, destination: Destination): string {
  if (destination.kind === "root") return "";
  const path = destination.folder.replace(/\\/g, "/").replace(/\/+$/, "");
  if (!path.trim() || path.includes(":") || path.split("/").some(part => !part || part === "." || part === "..")) {
    throw new Error("Choose an existing folder inside this vault.");
  }
  const folder = app.vault.getFolderByPath(path);
  if (!folder || folder.path !== path) throw new Error("Export folder not found. Select an existing vault folder.");
  return folder.path;
}

export function rememberDestination(app: App, destination: Destination): void {
  if (destination.kind === "computer") {
    if (!Platform.isDesktopApp) throw new Error("Choose a vault folder on this device.");
    app.saveLocalStorage(key, "computer");
  } else {
    const path = folderPath(app, destination);
    app.saveLocalStorage(key, path ? "folder/" + path : null);
  }
}

export function renderDestination(body: HTMLElement, destination: Destination, redraw: () => void,
  attach: FolderSuggestAttacher): void {
  new Setting(body).setName("Save to").addDropdown(d => {
    d.addOption("root", "Vault root").addOption("folder", "Vault folder");
    if (Platform.isDesktopApp) d.addOption("computer", "Computer · save as…");
    d.setValue(destination.kind).onChange(value => {
      if (value !== "root" && value !== "folder" && value !== "computer") return;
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

export async function saveExport(app: App, text: string, name: string, destination: Destination,
  host?: SaveHost): Promise<boolean> {
  const safeName = name.replace(/[^\p{L}\p{N}_ -]/gu, "-").slice(0, 64).trim() || "Settings";
  const file = "Property Panels - " + safeName + " - " + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
  if (destination.kind === "computer") {
    if (!Platform.isDesktopApp) throw new Error("Choose a vault folder on this device.");
    // Settings may live in a separate window. Keep the picker in the clicked window
    // and use the main desktop bridge only if the child has none.
    const main: SaveHost = typeof window === "undefined" ? {} : window;
    const view = host ?? (typeof activeWindow === "undefined" ? main : activeWindow as unknown as SaveHost);
    const desktop: SaveHost = {};
    if (view.showSaveFilePicker) desktop.showSaveFilePicker = view.showSaveFilePicker.bind(view);
    if (view.require) desktop.require = view.require.bind(view);
    else if (main.require) desktop.require = main.require.bind(main);
    if (!await saveOnComputer(desktop, file, text)) return false;
    new Notice("Settings exported to your computer.");
    return true;
  }
  const folder = folderPath(app, destination);
  const path = folder ? folder + "/" + file : file;
  await app.vault.create(path, text);
  new Notice("Exported to " + path);
  return true;
}
