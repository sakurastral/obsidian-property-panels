import type { PanelConfig, PluginSettings } from "../types";

export const sections = {
  behavior: "Behavior", fieldDefaults: "Field defaults", layout: "Default layout",
  panelOrder: "Panel display order", profiles: "Export profiles"
};
export type Section = keyof typeof sections;
export type PanelSelection = "all" | string[];
export interface Selection {
  sections: Section[];
  panels: PanelSelection;
  rules: "all" | { id: string; panels: PanelSelection }[];
}
export interface ExportProfile { id: string; name: string; selection: Selection }
export interface Profiles { items: ExportProfile[]; defaultId?: string }
export const allSections = Object.keys(sections) as Section[];
export const everything = (): Selection => ({ sections: [...allSections], panels: "all", rules: "all" });
export const nothing = (): Selection => ({ sections: [], panels: [], rules: [] });
export const hasSelection = (s: Selection) => !!(s.sections.length || s.panels.length || s.rules.length);
export const panelIds = (items: PanelConfig[]) => items.map(p => p.id);
export const includesPanel = (ids: PanelSelection, id: string) => ids === "all" || ids.includes(id);
export function rulePanels(s: Selection, id: string): PanelSelection | undefined {
  return s.rules === "all" ? "all" : s.rules.find(item => item.id === id)?.panels;
}
export function missingReferences(settings: PluginSettings, selection: Selection): string[] {
  const missing: string[] = [];
  const check = (panels: PanelConfig[], ids: PanelSelection) => {
    if (ids !== "all") for (const id of ids) if (!panels.some(panel => panel.id === id)) missing.push(id);
  };
  check(settings.defaultConfig.panels, selection.panels);
  if (selection.rules !== "all") for (const item of selection.rules) {
    const rule = settings.rules.find(r => r.id === item.id);
    if (!rule) missing.push(item.id);
    else check(rule.config.panels ?? [], item.panels);
  }
  return missing;
}
export function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
export function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("Expected a list.");
  return value;
}
export function identifier(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value !== value.trim()) throw new Error("Invalid or missing ID.");
  return value;
}
export function distinct<T>(items: T[], key: (item: T) => string): T[] {
  if (new Set(items.map(key)).size !== items.length) throw new Error("Duplicate ID in the same section.");
  return items;
}
function ids(input: unknown): PanelSelection {
  return input === "all" ? "all" : distinct(list(input).map(identifier), id => id);
}
function readSelection(input: unknown): Selection {
  if (!object(input)) throw new Error("Invalid export selection.");
  const keys = list(input.sections).map(k => {
    if (!allSections.includes(k as Section)) throw new Error("Unknown section.");
    return k as Section;
  });
  const rules = input.rules === "all" ? "all" : distinct(list(input.rules).map(item => {
    if (!object(item)) throw new Error("Invalid rule selection.");
    const panels = ids(item.panels);
    if (!panels.length) throw new Error("Empty rule selection.");
    return { id: identifier(item.id), panels };
  }), item => item.id);
  const result: Selection = { sections: distinct(keys, k => k), panels: ids(input.panels), rules };
  if (!hasSelection(result)) throw new Error("Select at least one item.");
  return result;
}
export function readProfiles(value: unknown): Profiles {
  if (!object(value)) throw new Error("Invalid export profiles.");
  const items = distinct(list(value.items).map(item => {
    if (!object(item) || typeof item.name !== "string" || !item.name.trim()) throw new Error("Invalid profile.");
    return { id: identifier(item.id), name: item.name.trim(), selection: readSelection(item.selection) };
  }), item => item.id);
  if (value.defaultId === undefined) return { items };
  const defaultId = identifier(value.defaultId);
  if (!items.some(item => item.id === defaultId)) throw new Error("Missing default profile.");
  return { items, defaultId };
}
export function storedProfiles(input: unknown): { exportProfiles?: Profiles } {
  if (input === undefined) return {};
  try { return { exportProfiles: readProfiles(input) }; }
  catch { return {}; }
}
