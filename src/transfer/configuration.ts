import { validFilters } from "../filters/filters";
import { DEFAULT_SETTINGS } from "../settings/defaults";
import { normalizeSettings, POSITIONS } from "../settings/settings-normalizer";
import type { PanelConfig, PanelRule, PluginSettings } from "../types";
import { checkPanels, decode } from "./validation";
import { allSections, distinct, everything, hasSelection, identifier, includesPanel, list, missingReferences, nothing, object, readProfiles, rulePanels, sections, type Selection } from "./scope";

export const modes = {
  merge: "Merge · add missing items",
  overwrite: "Overwrite · update matching IDs",
  replace: "Replace selected sections",
  reset: "Replace all settings"
};
export type Mode = keyof typeof modes;
export interface Incoming {
  settings: PluginSettings;
  available: Selection;
  partial: Set<string>;
}
function pick(settings: PluginSettings, selection: Selection, partial = new Set<string>()) {
  if (!hasSelection(selection)) throw new Error("Select at least one item.");
  if (missingReferences(settings, selection).length) throw new Error("Some selected IDs no longer exist. Edit this selection first.");
  const chosen = new Set(selection.sections);
  const panels = settings.defaultConfig.panels.filter(p => includesPanel(selection.panels, p.id));
  const partialRules: string[] = [];
  const rules: PanelRule[] = [];
  for (const rule of settings.rules) {
    const ids = rulePanels(selection, rule.id);
    if (!ids) continue;
    if (ids !== "all" || partial.has(rule.id)) partialRules.push(rule.id);
    rules.push(ids === "all" ? rule : { ...rule, config: { ...rule.config,
      panels: (rule.config.panels ?? []).filter(panel => ids.includes(panel.id)) } });
  }
  const data = {
    schemaVersion: 2,
    defaultConfig: {
      ...(chosen.has("layout") ? { layout: settings.defaultConfig.layout } : {}),
      ...(selection.panels.length ? { panels } : {})
    },
    ...(selection.rules.length ? { rules } : {}),
    ...(chosen.has("behavior") ? { behavior: settings.behavior } : {}),
    ...(chosen.has("fieldDefaults") ? { fieldDefaults: settings.fieldDefaults ?? DEFAULT_SETTINGS.fieldDefaults } : {}),
    ...(chosen.has("panelOrder") ? { panelOrder: settings.panelOrder ?? {} } : {}),
    ...(chosen.has("profiles") ? { exportProfiles: settings.exportProfiles ?? { items: [] } } : {})
  };
  return { format: "property-panels/settings", version: 1, partialRules, data };
}
export function exportText(settings: PluginSettings, selection = everything()): string {
  return JSON.stringify(pick(settings, selection), null, 2);
}
function checkRule(value: unknown): string {
  if (!object(value) || !object(value.config) || typeof value.name !== "string" || typeof value.enabled !== "boolean" ||
      !["folder", "tag", "wikilink"].includes(String(value.matchType)) || typeof value.value !== "string" ||
      !["extend", "replace"].includes(String(value.inheritance))) throw new Error("Invalid rule.");
  if (value.config.panels !== undefined) checkPanels(value.config.panels);
  return identifier(value.id);
}
function checkBlock(value: unknown, expected: object): void {
  if (!object(value) || !Object.entries(expected).every(([key, sample]) => typeof value[key] === typeof sample)) {
    throw new Error("Incomplete or invalid settings section.");
  }
}
export function parseSettings(text: string): Incoming {
  const input = decode(text);
  const raw = input.format === undefined;
  if (!raw && (input.format !== "property-panels/settings" || input.version !== 1)) throw new Error("Unsupported settings file or format version.");
  const data = raw ? input : input.data;
  if (!object(data) || data.schemaVersion !== 2 || !object(data.defaultConfig) ||
      (raw && (!Array.isArray(data.defaultConfig.panels) || !Array.isArray(data.rules) || !object(data.behavior)))) {
    throw new Error("Expected a Property Panels export or schema 2 data.json.");
  }
  const available = nothing();
  const base = data.defaultConfig;
  if (base.panels !== undefined) { checkPanels(base.panels); available.panels = "all"; }
  if (data.rules !== undefined) { distinct(list(data.rules).map(checkRule), id => id); available.rules = "all"; }
  if (data.behavior !== undefined) { checkBlock(data.behavior, DEFAULT_SETTINGS.behavior); available.sections.push("behavior"); }
  if (data.fieldDefaults !== undefined) {
    checkBlock(data.fieldDefaults, DEFAULT_SETTINGS.fieldDefaults!);
    available.sections.push("fieldDefaults");
  }
  if (base.layout !== undefined) {
    checkBlock(base.layout, { columns: 1, density: "", labelPosition: "" });
    available.sections.push("layout");
  }
  if (data.panelOrder !== undefined) {
    if (!object(data.panelOrder)) throw new Error("Invalid panel order.");
    for (const [position, ids] of Object.entries(data.panelOrder)) {
      if (!POSITIONS.includes(position as PanelConfig["position"])) throw new Error("Unknown panel position.");
      distinct(list(ids).map(identifier), id => id);
    }
    available.sections.push("panelOrder");
  }
  if (data.exportProfiles !== undefined) { readProfiles(data.exportProfiles); available.sections.push("profiles"); }
  if (!hasSelection(available)) throw new Error("No settings in this file.");
  const settings = normalizeSettings(data);
  // Reject bad global values instead of replacing them with normalized defaults.
  for (const [original, clean] of [[data.behavior, settings.behavior], [data.fieldDefaults, settings.fieldDefaults],
    [base.layout, settings.defaultConfig.layout]] as const) {
    if (object(original) && clean && Object.entries(clean).some(([key, value]) =>
      key in original && original[key] !== value)) throw new Error("Invalid setting in behavior, field defaults or layout.");
  }
  const partial = new Set(raw ? [] : list(input.partialRules).map(identifier));
  if ([...partial].some(id => !settings.rules.some(r => r.id === id))) throw new Error("Missing rule for partial panel selection.");
  if (settings.rules.some(r => r.filters && !validFilters(r.filters))) throw new Error("Invalid rule filters.");
  return { settings, available, partial };
}

function combine<T extends { id: string }>(before: T[], incoming: T[], overwrite: boolean): T[] {
  const result = [...before];
  for (const item of incoming) {
    const index = result.findIndex(current => current.id === item.id);
    if (index < 0) result.push(item);
    else if (overwrite) result[index] = item;
  }
  return result;
}
export function planImport(current: PluginSettings, source: Incoming, selection: Selection, mode: Mode): PluginSettings {
  if (selection.sections.some(key => !source.available.sections.includes(key)) ||
    (selection.panels.length && !source.available.panels.length) || (selection.rules.length && !source.available.rules.length)) {
    throw new Error("Selection is outside this file.");
  }
  const { data, partialRules } = pick(source.settings, selection, source.partial);
  const next = structuredClone(mode === "reset" ? DEFAULT_SETTINGS : current);
  const overwrite = mode !== "merge";
  if (overwrite) {
    if (data.behavior) next.behavior = data.behavior;
    if (data.fieldDefaults) next.fieldDefaults = data.fieldDefaults;
    if (data.defaultConfig.layout) next.defaultConfig.layout = data.defaultConfig.layout;
  }
  if (data.defaultConfig.panels) {
    next.defaultConfig.panels = mode === "replace" && selection.panels === "all" ? data.defaultConfig.panels
      : combine(next.defaultConfig.panels, data.defaultConfig.panels, overwrite);
  }
  if (data.rules) {
    const replaceRules = mode === "replace" && selection.rules === "all";
    const rules = data.rules.map(rule => {
      const existing = next.rules.find(r => r.id === rule.id);
      if (!existing || (!partialRules.includes(rule.id) && overwrite)) return rule;
      // A panel-only update must never erase sibling panels or change its host rule.
      const panels = combine(existing.config.panels ?? [], rule.config.panels ?? [], overwrite);
      return { ...existing, config: { ...existing.config, panels } };
    });
    next.rules = replaceRules ? rules : combine(next.rules, rules, true);
  }
  if (data.exportProfiles) {
    const old: NonNullable<PluginSettings["exportProfiles"]> = next.exportProfiles ?? { items: [] };
    if (mode === "reset" || mode === "replace" || !old.items.length) next.exportProfiles = data.exportProfiles;
    else {
      const defaultId = overwrite ? data.exportProfiles.defaultId ?? old.defaultId : old.defaultId;
      next.exportProfiles = { items: combine(old.items, data.exportProfiles.items, overwrite),
        ...(defaultId ? { defaultId } : {}) };
    }
  }
  if (data.panelOrder) {
    const order = next.panelOrder ?? {};
    next.panelOrder = Object.fromEntries(POSITIONS.map(position => {
      const a = order[position] ?? [], b = data.panelOrder?.[position] ?? [];
      return [position, mode === "replace" || mode === "reset" ? b : [...new Set(overwrite ? [...b, ...a] : [...a, ...b])]];
    }));
  }
  return structuredClone(next);
}
export function changes(before: PluginSettings, after: PluginSettings): string[] {
  const lines: string[] = [];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  for (const key of allSections) {
    const value = (s: PluginSettings) => key === "layout" ? s.defaultConfig.layout : key === "profiles" ? s.exportProfiles ?? { items: [] } : s[key];
    if (!same(value(before), value(after))) lines.push("Update · " + sections[key]);
  }
  const compare = (scope: string, a: {id: string; name: string}[], b: {id: string; name: string}[]) => {
    if (a.length === b.length && a.every(x => b.some(y => y.id === x.id)) && !same(a.map(x => x.id), b.map(x => x.id))) lines.push("Order changed · " + scope);
    for (const old of a) if (!b.some(item => item.id === old.id)) lines.push("Remove · " + scope + " / " + old.name);
    for (const item of b) {
      const old = a.find(o => o.id === item.id);
      if (!same(old, item)) lines.push((old ? "Update" : "Add") + " · " + scope + " / " + item.name);
    }
  };
  compare("Default panels", before.defaultConfig.panels, after.defaultConfig.panels);
  compare("Rules", before.rules, after.rules);
  for (const id of new Set([...before.rules, ...after.rules].map(r => r.id))) {
    const a = before.rules.find(r => r.id === id), b = after.rules.find(r => r.id === id);
    compare(b?.name ?? a?.name ?? id, a?.config.panels ?? [], b?.config.panels ?? []);
  }
  return lines;
}
export function warnings(settings: PluginSettings, exists: (path: string) => boolean): string[] {
  const result = new Set<string>();
  for (const panel of [...settings.defaultConfig.panels, ...settings.rules.flatMap(rule => rule.config.panels ?? [])]) {
    for (const field of panel.fields) {
      const source = field.optionSource;
      if (source && source.type !== "static" && source.path && !exists(source.path)) result.add("Missing option source · " + source.path);
    }
  }
  for (const rule of settings.rules) {
    const conditions = rule.filters?.conditions ?? [{ field: rule.matchType, value: rule.value }];
    for (const condition of conditions) {
      if (condition.field === "folder" && condition.value && condition.value !== "/" && !exists(condition.value)) {
        result.add("Missing rule folder · " + condition.value);
      }
    }
  }
  for (const profile of settings.exportProfiles?.items ?? []) {
    if (missingReferences(settings, profile.selection).length) result.add("Missing references in profile · " + profile.name);
  }
  return [...result];
}
