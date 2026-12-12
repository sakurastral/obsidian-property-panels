import { Notice } from "obsidian";
import type PropertyPanelsPlugin from "../main";
import type { PluginSettings } from "../types";
import { defaultDestination, saveExport } from "./destination";
import { exportText, parseSettings } from "./configuration";
import { everything, type ExportProfile } from "./scope";

export function report(error: unknown): void {
  new Notice(error instanceof Error ? error.message : "Unable to complete the operation.");
}
export function defaultProfile(settings: PluginSettings): ExportProfile | undefined {
  return settings.exportProfiles?.items.find(p => p.id === settings.exportProfiles?.defaultId);
}
export async function quickExport(plugin: PropertyPanelsPlugin, profile = defaultProfile(plugin.settings)): Promise<void> {
  const text = exportText(plugin.settings, profile?.selection ?? everything());
  await saveExport(plugin.app, text, profile?.name ?? "Full backup", defaultDestination(plugin.app));
}
function backupPath(plugin: PropertyPanelsPlugin): string {
  return (plugin.manifest.dir ?? plugin.app.vault.configDir + "/plugins/" + plugin.manifest.id) + "/before-import.json";
}
export async function readBackup(plugin: PropertyPanelsPlugin): Promise<string> {
  const adapter = plugin.app.vault.adapter;
  const path = backupPath(plugin);
  if (!await adapter.exists(path)) throw new Error("No import backup is available yet.");
  const text = await adapter.read(path);
  const { available, partial } = parseSettings(text);
  if (partial.size || available.sections.length !== everything().sections.length ||
    available.panels !== "all" || available.rules !== "all") throw new Error("Incomplete backup. Restore cancelled.");
  return text;
}

const importing = new WeakSet<PropertyPanelsPlugin>();
export async function applyImport(plugin: PropertyPanelsPlugin, original: string, next: PluginSettings): Promise<void> {
  if (importing.has(plugin)) throw new Error("An import is already running.");
  const check = () => {
    if (JSON.stringify(plugin.settings) !== original) throw new Error("Settings changed. Reopen the import preview.");
  };
  check();
  importing.add(plugin);
  try {
    const backup = exportText(plugin.settings);
    parseSettings(backup);
    const adapter = plugin.app.vault.adapter;
    const path = backupPath(plugin);
    const previous = await adapter.exists(path) ? await adapter.read(path) : undefined;
    try {
      await adapter.write(path, backup);
      if (await adapter.read(path) !== backup) throw new Error("Backup verification failed. Import cancelled.");
      check();
      await plugin.saveData(next);
    } catch (error) {
      // A failed restore should leave its original recovery file available.
      if (previous !== undefined) await adapter.write(path, previous);
      throw error;
    }
    plugin.settings = next;
    plugin.applySettings({ clearOptions: true });
  } finally { importing.delete(plugin); }
}
