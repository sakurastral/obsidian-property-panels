import { Setting } from "obsidian";
import type { PanelConfig, PluginSettings } from "../types";
import { everything, includesPanel, nothing, panelIds, rulePanels, sections, type PanelSelection, type Selection } from "./scope";

interface View { query: string; closed: Set<string>; focus?: string }
const views = new WeakMap<Selection, View>();

function togglePanel(panels: PanelConfig[], selection: PanelSelection, id: string, on: boolean): string[] {
  const current = selection === "all" ? panelIds(panels) : selection;
  return on ? [...current, id] : current.filter(key => key !== id);
}

export function selectionEditor(parent: HTMLElement, settings: PluginSettings, selected: Selection,
  render: () => void, available = everything()): void {
  const state: View = views.get(selected) ?? { query: "", closed: new Set<string>() };
  views.set(selected, state);
  const defaults = settings.defaultConfig.panels;
  const rules = settings.rules;
  const chosen = rules.filter(rule => rulePanels(selected, rule.id) !== undefined);
  const count = defaults.filter(p => includesPanel(selected.panels, p.id)).length +
    chosen.reduce((n, rule) => n + (rule.config.panels ?? []).filter(p =>
      includesPanel(rulePanels(selected, rule.id) ?? [], p.id)).length, 0);
  const choose = (value: Selection) => { Object.assign(selected, structuredClone(value)); render(); };
  const header = new Setting(parent).setName("Include").setHeading()
    .setDesc(selected.sections.length + " sections · " + count + " panels · " + chosen.length + " rules")
    .addButton(b => b.setButtonText("Select all").onClick(() => choose(available)))
    .addButton(b => b.setButtonText("Clear").onClick(() => choose(nothing())));
  header.settingEl.addClass("property-panels-include");
  const tools = parent.createDiv({ cls: "property-panels-search-tools" });
  const search = tools.createEl("input", { attr: { type: "search", placeholder: "Find panels or rules", "aria-label": "Find panels or rules" } });
  search.value = state.query;
  const tree = parent.createDiv({ cls: "property-panels-selection" });
  const draw = () => {
    tree.empty();
    const q = state.query.trim().toLocaleLowerCase();
    const matches = (value: string) => value.toLocaleLowerCase().includes(q);
    if (q) tree.createEl("small", { text: "Search only changes visibility. Group selections include hidden items." });
    let found = false;
    const row = (box: HTMLElement, id: string, title: string, checked: boolean, mixed: boolean,
      change: (on: boolean) => void, branch = false): HTMLElement | undefined => {
      found = true;
      const line = box.createDiv({ cls: "property-panels-choice" });
      const open = !!q || !state.closed.has(id);
      if (branch && !q) {
        const arrow = line.createEl("button", { text: open ? "▾" : "▸", attr: {
          "aria-label": (open ? "Collapse " : "Expand ") + title, "aria-expanded": String(open)
        } });
        arrow.addEventListener("click", () => {
          if (open) state.closed.add(id); else state.closed.delete(id);
          state.focus = "arrow-" + id; draw();
        });
        if (state.focus === "arrow-" + id) { delete state.focus; arrow.focus({ preventScroll: true }); }
      }
      const label = line.createEl("label");
      const input = label.createEl("input", { attr: { type: "checkbox" } });
      input.checked = checked;
      input.indeterminate = mixed;
      label.createSpan({ text: title });
      if (mixed) label.createSpan({ text: "Partial", cls: "property-panels-partial" });
      input.addEventListener("change", () => { state.focus = id; change(input.checked); render(); });
      if (state.focus === id) { delete state.focus; input.focus({ preventScroll: true }); }
      return branch && open ? box.createDiv({ cls: "property-panels-transfer-indent" }) : undefined;
    };
    if (!q) for (const key of available.sections) {
      row(tree, key, sections[key], selected.sections.includes(key), false, on => {
        selected.sections = on ? [...selected.sections, key] : selected.sections.filter(k => k !== key);
      });
    }
    const name = (panel: PanelConfig) => panel.name || panel.id;
    const visibleDefaults = defaults.filter(p => matches(name(p)));
    if (available.panels.length && (!q || visibleDefaults.length)) {
      const children = row(tree, "defaults", "All default panels", selected.panels === "all",
        selected.panels !== "all" && !!selected.panels.length, on => { selected.panels = on ? "all" : []; }, !!defaults.length);
      if (children) for (const panel of visibleDefaults) {
        row(children, "panel-" + panel.id, name(panel), includesPanel(selected.panels, panel.id), false,
          on => { selected.panels = togglePanel(defaults, selected.panels, panel.id, on); });
      }
    }
    const visible = rules.filter(r => matches(r.name) || r.config.panels?.some(p => matches(name(p))));
    if (available.rules.length && (!q || visible.length)) {
      const group = row(tree, "rules", "All note rules", selected.rules === "all",
        selected.rules !== "all" && !!selected.rules.length, on => { selected.rules = on ? "all" : []; }, !!rules.length);
      if (group) for (const rule of visible) {
        const panels = rule.config.panels ?? [];
        const choice = rulePanels(selected, rule.id) ?? [];
        const update = (ids: PanelSelection) => {
          const prior = selected.rules === "all" ? rules.map(r => ({ id: r.id, panels: "all" as const })) : selected.rules;
          const next: { id: string; panels: PanelSelection }[] = prior.filter(r => r.id !== rule.id);
          if (ids.length) next.push({ id: rule.id, panels: ids });
          selected.rules = next;
        };
        const children = row(group, "rule-" + rule.id, rule.name, choice === "all", choice !== "all" && !!choice.length,
          on => update(on ? "all" : []), !!panels.length);
        if (children) for (const panel of panels) {
          if (!matches(rule.name) && !matches(name(panel))) continue;
          row(children, JSON.stringify([rule.id, panel.id]), name(panel), includesPanel(choice, panel.id), false,
            on => update(togglePanel(panels, choice, panel.id, on)));
        }
      }
    }
    if (!found) tree.createEl("p", { text: "No matching panels or rules." });
  };
  search.addEventListener("input", () => { state.query = search.value; draw(); });
  for (const expand of [true, false]) {
    const button = tools.createEl("button", { text: expand ? "Expand all" : "Collapse all" });
    button.addEventListener("click", () => {
      state.query = ""; search.value = "";
      state.closed = new Set(expand ? [] : ["defaults", "rules", ...rules.map(r => "rule-" + r.id)]);
      draw();
    });
  }
  draw();
}
