import { Setting } from "obsidian";
import type PropertyPanelsPlugin from "../main";
import type { LayoutConfig, PanelConfig, PanelPosition, PanelRule } from "../types";
import { clonePanel, createPanel, moveItem } from "./editor-utils";
import { DraftModal } from "./draft-modal";
import { renderContentEditor } from "./content-editor";
import type { FolderSuggestAttacher } from "./folder-path-suggest";
import type { IconSuggestAttacher } from "./icon-suggest";

export const POSITIONS: PanelPosition[] = ["before-properties", "after-properties", "before-content", "after-content", "before-linked-mentions", "after-linked-mentions"];
type Route = { type: "panels" } | { type: "rules" } | { type: "rule"; rule: PanelRule } | { type: "panel"; panel: PanelConfig } | { type: "order" };

export class SettingsPages {
  private history: Route[] = [];
  private scroll = new Map<Route | undefined, number>();
  constructor(private readonly plugin: PropertyPanelsPlugin, private readonly host: HTMLElement,
    private readonly redraw: () => void, private readonly folder: FolderSuggestAttacher,
    private readonly icon: IconSuggestAttacher, private readonly cleanup: () => void) {}
  get active(): boolean { return this.history.length > 0; }
  open(route: Route): void { this.scroll.set(this.history.at(-1), this.host.scrollTop); this.history.push(route); this.redraw(); this.host.scrollTop = 0; }
  private back = (): void => { this.history.pop(); this.redraw(); this.host.scrollTop = this.scroll.get(this.history.at(-1)) ?? 0; };
  render(parent: HTMLElement): void {
    const route = this.history.at(-1); if (!route) return;
    const root = parent.createDiv({ cls: "property-panels-page" });
    const render = () => {
      this.cleanup(); const scroll = this.host.scrollTop; root.empty();
      const backRow = new Setting(root).addButton(button => button.setButtonText("Back").onClick(this.back));
      backRow.settingEl.addClass("property-panels-back-row");
      new Setting(root).setName(route.type === "panel" ? route.panel.name : route.type === "rule" ? route.rule.name : route.type === "panels" ? "Default panels" : route.type === "rules" ? "Note rules" : "Panel display order").setHeading();
      const body = root.createDiv({ cls: "property-panels-page-card" });
      if (route.type === "panels") this.panels(body, this.plugin.settings.defaultConfig.panels, render);
      if (route.type === "rules") this.rules(body, render);
      if (route.type === "rule") {
        new Setting(body).setName("Rule settings").setDesc(`${route.rule.matchType}: ${route.rule.value || "/"} · ${route.rule.inheritance} · priority ${route.rule.priority}`).addButton(b => b.setButtonText("Edit").onClick(() => this.editRule(route.rule, render)));
        route.rule.config.panels ??= [];
        this.panels(body, route.rule.config.panels, render);
      }
      if (route.type === "panel") {
        const panel = route.panel;
        new Setting(body).setName("Panel settings").setDesc(`${panel.position} · ${panel.enabled ? "Enabled" : "Disabled"}`).addButton(b => b.setButtonText("Edit").onClick(() => this.editPanel(panel, render)));
        renderContentEditor(body, panel, this.plugin, this.folder, this.icon, this.cleanup);
      }
      if (route.type === "order") this.order(body, render);
      this.host.scrollTop = scroll;
    };
    render();
  }
  private async save(render: () => void): Promise<void> { this.host.inert = true; try { await this.plugin.saveSettingsAndApply(); render(); } finally { this.host.inert = false; } }
  private panels(parent: HTMLElement, panels: PanelConfig[], render: () => void): void {
    new Setting(parent).setName("Panels").addButton(b => b.setButtonText("Add panel").setCta().onClick(() => {
      const panel = createPanel(); this.editPanel(panel, () => { this.open({ type: "panel", panel }); }, panels);
    }));
    if (!panels.length) parent.createEl("p", { text: "No panels configured." });
    panels.forEach((panel, index) => {
      new Setting(parent).setName(panel.name || "Unnamed panel").setDesc(`${panel.position} · ${panel.fields.length} fields${panel.enabled ? "" : " · disabled"}`)
        .addButton(b => b.setButtonText("Edit").onClick(() => this.open({ type: "panel", panel })))
        .addExtraButton(b => b.setIcon("copy").setTooltip("Duplicate panel").onClick(() => { panels.splice(index + 1, 0, clonePanel(panel)); void this.save(render); }))
        .addExtraButton(b => b.setIcon("trash").setTooltip("Delete panel").onClick(() => { panels.splice(index, 1); void this.save(render); }));
    });
  }
  private editPanel(panel: PanelConfig, render: () => void, additions?: PanelConfig[]): void {
    new DraftModal(this.plugin.app, additions ? "Add panel" : "Panel settings", panel, (parent, draft, rerender) => {
      text(parent, "Name", draft.name, value => { draft.name = value; });
      text(parent, "Panel ID", draft.id, value => { draft.id = value.trim(); }, "Use the same ID as an inherited panel to override it.");
      toggle(parent, "Enabled", draft.enabled, value => { draft.enabled = value; });
      toggle(parent, "Show panel title", draft.showTitle, value => { draft.showTitle = value; });
      toggle(parent, "Show only empty fields", draft.showOnlyEmptyFields, value => { draft.showOnlyEmptyFields = value; });
      new Setting(parent).setName("Position").addDropdown(d => { POSITIONS.forEach(position => { d.addOption(position, position); }); d.setValue(draft.position).onChange(value => { draft.position = value as PanelPosition; }); });
      toggle(parent, "Collapsible", draft.collapsible, value => { draft.collapsible = value; rerender(); });
      if (draft.collapsible) toggle(parent, "Collapsed by default", draft.defaultCollapsed, value => { draft.defaultCollapsed = value; });
      text(parent, "CSS class", draft.cssClass ?? "", value => { draft.cssClass = value; });
      layoutForm(parent, draft, rerender);
    }, async draft => {
      if (!draft.id) throw new Error("Enter a panel ID.");
      Object.assign(panel, draft); if (additions) additions.push(panel);
      await this.save(render);
    }).open();
  }
  private rules(parent: HTMLElement, render: () => void): void {
    new Setting(parent).setName("Note rules").addButton(b => b.setButtonText("Add rule").setCta().onClick(() => {
      const rule: PanelRule = { id: crypto.randomUUID(), name: "New rule", matchType: "folder", value: "", enabled: true, matchMode: "folder-and-children", inheritance: "extend", priority: 0, config: {} };
      this.editRule(rule, () => this.open({ type: "rule", rule }), true);
    }));
    this.plugin.settings.rules.forEach((rule, index, rules) => {
      new Setting(parent).setName(rule.name).setDesc(`${rule.matchType}: ${rule.value || "/"} · ${rule.inheritance}${rule.enabled ? "" : " · disabled"}`)
        .addButton(b => b.setButtonText("Edit").onClick(() => this.open({ type: "rule", rule })))
        .addExtraButton(b => b.setIcon("arrow-up").setTooltip("Move rule up").setDisabled(index === 0).onClick(() => { moveItem(rules, index, -1); void this.save(render); }))
        .addExtraButton(b => b.setIcon("arrow-down").setTooltip("Move rule down").setDisabled(index === rules.length - 1).onClick(() => { moveItem(rules, index, 1); void this.save(render); }))
        .addExtraButton(b => b.setIcon("copy").setTooltip("Duplicate rule").onClick(() => { const copy = structuredClone(rule); copy.id = crypto.randomUUID(); copy.name += " copy"; copy.config.panels = (copy.config.panels ?? []).map(clonePanel); rules.splice(index + 1, 0, copy); void this.save(render); }))
        .addExtraButton(b => b.setIcon("trash").setTooltip("Delete rule").onClick(() => { rules.splice(index, 1); void this.save(render); }));
    });
  }
  private editRule(rule: PanelRule, render: () => void, add = false): void {
    new DraftModal(this.plugin.app, add ? "Add rule" : "Rule settings", rule, (parent, draft, rerender) => {
      text(parent, "Name", draft.name, value => { draft.name = value; });
      toggle(parent, "Enabled", draft.enabled, value => { draft.enabled = value; });
      new Setting(parent).setName("Filter by").addDropdown(d => d.addOptions({ folder: "Folder", tag: "Tag", wikilink: "Wikilink" }).setValue(draft.matchType).onChange(value => { draft.matchType = value as PanelRule["matchType"]; draft.value = ""; rerender(); }));
      new Setting(parent).setName("Match value").addText(t => { t.setValue(draft.value).onChange(value => { draft.value = value; }); if (draft.matchType === "folder") this.folder(t.inputEl, value => { draft.value = value; }); });
      if (draft.matchType === "folder") toggle(parent, "Include subfolders", draft.matchMode === "folder-and-children", value => { draft.matchMode = value ? "folder-and-children" : "folder-only"; });
      new Setting(parent).setName("Inheritance").setDesc("Extend keeps inherited panels; matching panel identifiers override them. Replace uses only this rule's panels.").addDropdown(d => d.addOptions({ extend: "Extend", replace: "Replace" }).setValue(draft.inheritance).onChange(value => { draft.inheritance = value as PanelRule["inheritance"]; }));
      text(parent, "Priority", String(draft.priority), value => { if (Number.isFinite(Number(value))) draft.priority = Number(value); });
      layoutForm(parent, draft.config, rerender);
    }, async draft => { Object.assign(rule, draft); if (add) this.plugin.settings.rules.push(rule); await this.save(render); }, this.cleanup).open();
  }
  private order(parent: HTMLElement, render: () => void): void {
    parent.createEl("p", { text: "Drag panels within each position, or use the arrow buttons. Unmatched rules are skipped. Panels sharing an ID have one order entry." });
    const all = [...this.plugin.settings.defaultConfig.panels.map(panel => ({ panel, source: "Default" })), ...this.plugin.settings.rules.flatMap(rule => (rule.config.panels ?? []).map(panel => ({ panel, source: rule.name })))];
    for (const position of POSITIONS) {
      const entries = all.filter(entry => entry.panel.position === position);
      if (!entries.length) continue;
      new Setting(parent).setName(position).setHeading();
      const ids = [...new Set(entries.map(entry => entry.panel.id))];
      const configured = this.plugin.settings.panelOrder?.[position] ?? [];
      const order = [...configured.filter(id => ids.includes(id)), ...ids.filter(id => !configured.includes(id))];
      let dragged: string | undefined;
      const reorder = (from: number, to: number) => {
        const id = order[from]; if (!id || from === to) return;
        order.splice(from, 1); order.splice(to, 0, id);
        this.plugin.settings.panelOrder ??= {}; this.plugin.settings.panelOrder[position] = order; void this.save(render);
      };
      order.forEach((id, index) => {
        const matches = entries.filter(entry => entry.panel.id === id);
        const row = new Setting(parent).setName(matches[0]!.panel.name || id).setDesc(matches.map(entry => entry.source).join(" / "));
        row.settingEl.draggable = true;
        row.settingEl.addEventListener("dragstart", event => { dragged = id; event.dataTransfer?.setData("text/plain", id); });
        row.settingEl.addEventListener("dragover", event => event.preventDefault());
        row.settingEl.addEventListener("drop", event => { event.preventDefault(); if (dragged) reorder(order.indexOf(dragged), index); });
        row.addExtraButton(b => b.setIcon("arrow-up").setTooltip("Move up").setDisabled(index === 0).onClick(() => reorder(index, index - 1)));
        row.addExtraButton(b => b.setIcon("arrow-down").setTooltip("Move down").setDisabled(index === order.length - 1).onClick(() => reorder(index, index + 1)));
      });
    }
  }
}
function text(parent: HTMLElement, name: string, value: string, change: (value: string) => void, desc = ""): void { new Setting(parent).setName(name).setDesc(desc).addText(t => t.setValue(value).onChange(change)); }
function toggle(parent: HTMLElement, name: string, value: boolean, change: (value: boolean) => void): void { new Setting(parent).setName(name).addToggle(t => t.setValue(value).onChange(change)); }
function layoutForm(parent: HTMLElement, config: { layout?: Partial<LayoutConfig> }, render: () => void): void {
  toggle(parent, "Override inherited layout", config.layout !== undefined, value => { if (value) config.layout = {}; else delete config.layout; render(); });
  const layout = config.layout; if (!layout) return;
  const numeric = (name: string, key: "columns" | "fieldGap" | "panelGap", max: number, min: number) => text(parent, name, layout[key] === undefined ? "" : String(layout[key]), value => { if (!value.trim()) delete layout[key]; else if (Number.isFinite(Number(value))) layout[key] = Math.min(max, Math.max(min, Number(value))); }, "Leave blank to inherit.");
  numeric("Columns", "columns", 12, 1); numeric("Field gap", "fieldGap", 100, 0); numeric("Panel gap", "panelGap", 100, 0);
  new Setting(parent).setName("Density").addDropdown(d => d.addOptions({ "": "Inherit", compact: "Compact", normal: "Normal", comfortable: "Comfortable" }).setValue(layout.density ?? "").onChange(value => { if (value) layout.density = value as LayoutConfig["density"]; else delete layout.density; }));
  new Setting(parent).setName("Label position").addDropdown(d => d.addOptions({ "": "Inherit", top: "Top", left: "Left", "left-end": "Left, align end", inline: "Inline" }).setValue(layout.labelPosition ?? "").onChange(value => { if (value) layout.labelPosition = value as LayoutConfig["labelPosition"]; else delete layout.labelPosition; }));
}
