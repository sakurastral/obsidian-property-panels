import { validFilters } from "../filters/filters";
import { Setting } from "obsidian";
import type PropertyPanelsPlugin from "../main";
import type { ContentGroup, ContentNode, PanelConfig } from "../types";
import { createGroup, panelContent, contentFieldIds, contentDepth } from "../layout/content-tree";
import { cloneField, moveItem } from "./editor-utils";
import { createField } from "./defaults";
import { DraftModal } from "./draft-modal";
import { renderFieldForm, type EditorPersistence } from "./field-editor";
import type { FolderSuggestAttacher } from "./folder-path-suggest";
import type { IconSuggestAttacher } from "./icon-suggest";

export function renderContentEditor(parent: HTMLElement, panel: PanelConfig, plugin: PropertyPanelsPlugin, folder: FolderSuggestAttacher, icon: IconSuggestAttacher, cleanup: () => void): void {
  const root = parent.createDiv({ cls: "property-panels-content-editor" });
  const expanded = new Set<string>();
  const save = async () => { root.inert = true; try { await plugin.saveSettingsAndApply(); render(); } finally { root.inert = false; } };
  const fieldModal = (fieldId?: string, nodes?: ContentNode[]) => {
    const existing = panel.fields.find(field => field.id === fieldId);
    const field = existing ?? createField("property", "text");
    new DraftModal(plugin.app, existing ? "Edit field" : "Add field", field, (container, draft, rerender) => {
      const persistence: EditorPersistence = { saveSettings: async () => undefined, saveSettingsAndApply: async () => undefined };
      renderFieldForm(container, draft, persistence, rerender, folder, icon);
    }, async draft => {
      if (draft.optionSource?.filters && !validFilters(draft.optionSource.filters)) throw new Error("Complete every option filter before saving.");
      if (draft.type !== "divider" && !(draft.type === "title" && draft.title?.source === "filename") && !draft.property.trim()) throw new Error("Enter a property name.");
      if (!existing) { panel.content ??= panelContent(panel); panel.fields.push(draft); (nodes ?? panel.content).push({ kind: "field", fieldId: draft.id }); }
      else Object.assign(existing, draft);
      await save();
    }, cleanup).open();
  };
  const groupModal = (group?: ContentGroup, nodes?: ContentNode[]) => {
    new DraftModal(plugin.app, group ? "Edit group" : "Add group", group ?? createGroup(), (container, draft) => {
      new Setting(container).setName("Name").addText(text => text.setValue(draft.name).onChange(value => { draft.name = value; }));
      new Setting(container).setName("Column span").setDesc("Columns occupied in the panel grid. Nested groups occupy one slot in their parent group.").addDropdown(dropdown => {
        dropdown.addOption("full", "Full row");
        for (let count = 1; count <= 12; count++) dropdown.addOption(String(count), String(count));
        dropdown.setValue(String(draft.columnSpan ?? "full")).onChange(value => { draft.columnSpan = value === "full" ? "full" : Number(value); });
      });
      new Setting(container).setName("Direction").addDropdown(dropdown => dropdown.addOptions({ horizontal: "Horizontal", vertical: "Vertical" }).setValue(draft.direction).onChange(value => { draft.direction = value as ContentGroup["direction"]; }));
      new Setting(container).setName("Alignment").addDropdown(dropdown => dropdown.addOptions({ start: "Top", stretch: "Equal height" }).setValue(draft.align).onChange(value => { draft.align = value as ContentGroup["align"]; }));
      new Setting(container).setName("Column proportions").setDesc("One number per child, such as 2, 3. Missing values use 1.").addText(text => text.setValue(draft.weights.join(", ")).onChange(value => { draft.weights = value.split(",").map(v => Math.max(0.1, Math.min(100, Number(v) || 1))); }));
      new Setting(container).setName("Fixed column widths").setDesc("Pixels per child, separated by commas. Use 0 for proportional width.").addText(text => text.setValue((draft.fixedWidths ?? []).join(", ")).onChange(value => { draft.fixedWidths = value.split(",").map(v => Math.max(0, Math.min(1200, Number(v) || 0))); }));
      new Setting(container).setName("Gap").addText(text => text.setValue(String(draft.gap)).onChange(value => { draft.gap = Math.max(0, Math.min(100, Number(value) || 0)); }));
      new Setting(container).setName("Stack on narrow screens").addToggle(toggle => toggle.setValue(draft.stackOnNarrow).onChange(value => { draft.stackOnNarrow = value; }));
    }, async draft => {
      panel.content ??= panelContent(panel);
      if (group) Object.assign(group, draft); else (nodes ?? panel.content).push(draft);
      expanded.add(draft.id); await save();
    }).open();
  };
  const render = () => {
    const scroll = root.closest(".vertical-tab-content")?.scrollTop;
    cleanup(); root.empty();
    const toolbar = new Setting(root).setName("Content");
    toolbar.addButton(b => b.setButtonText("Add field").onClick(() => fieldModal()));
    toolbar.addButton(b => b.setButtonText("Add group").onClick(() => groupModal()));
    toolbar.addButton(b => b.setButtonText("Collapse all").onClick(() => { expanded.clear(); render(); }));
    const renderNodes = (container: HTMLElement, nodes: ContentNode[], depth: number) => {
      nodes.forEach((node, index) => {
        const field = node.kind === "field" ? panel.fields.find(item => item.id === node.fieldId) : undefined;
        const nodeContainer = node.kind === "group" ? container.createDiv({ cls: "property-panels-content-group-node" }) : container;
        const row = new Setting(nodeContainer).setName(node.kind === "group" ? node.name : field?.label || field?.property || "Divider").setDesc(node.kind === "group" ? `${node.direction} · ${node.children.length} items` : field?.type ?? "field");
        row.settingEl.addClass("property-panels-content-row");
        row.addButton(b => b.setButtonText("Edit").onClick(() => node.kind === "group" ? groupModal(node) : fieldModal(node.fieldId)));
        row.addExtraButton(b => b.setIcon("arrow-up").setTooltip("Move up").setDisabled(index === 0).onClick(() => { panel.content ??= nodes; moveItem(nodes, index, -1); void save(); }));
        row.addExtraButton(b => b.setIcon("arrow-down").setTooltip("Move down").setDisabled(index === nodes.length - 1).onClick(() => { panel.content ??= nodes; moveItem(nodes, index, 1); void save(); }));
        row.addExtraButton(b => b.setIcon("copy").setTooltip("Duplicate").onClick(() => {
          panel.content ??= nodes;
          const duplicate = (n: ContentNode): ContentNode => {
            if (n.kind === "field") {
              const original = panel.fields.find(f => f.id === n.fieldId)!;
              const copy = cloneField(original); panel.fields.push(copy); return { kind: "field", fieldId: copy.id };
            }
            return { ...structuredClone(n), id: crypto.randomUUID(), children: n.children.map(duplicate) };
          };
          nodes.splice(index + 1, 0, duplicate(node)); void save();
        }));
        row.addExtraButton(b => b.setIcon("trash").setTooltip("Delete").onClick(() => {
          panel.content ??= nodes;
          const ids = new Set(contentFieldIds([node]));
          nodes.splice(index, 1); panel.fields = panel.fields.filter(f => !ids.has(f.id)); void save();
        }));
        // Reparent without rebuilding or duplicating field definitions. Exclude own subtree.
        const destinations: Array<{ id: string; label: string; nodes: ContentNode[]; depth: number }> = [{ id: "root", label: "Panel root", nodes: panel.content ?? nodes, depth: 0 }];
        const collect = (items: ContentNode[], level = 0) => items.forEach(item => { if (item.kind === "group" && item !== node) { if (level + 1 + contentDepth(node) <= 8) destinations.push({ id: item.id, label: item.name, nodes: item.children, depth: level + 1 }); collect(item.children, level + 1); } });
        collect(panel.content ?? nodes);
        row.addDropdown(dropdown => {
          dropdown.addOption("", "Move to…");
          destinations.filter(d => d.nodes !== nodes).forEach(d => { dropdown.addOption(d.id, d.label); });
          dropdown.onChange(value => {
            const target = destinations.find(d => d.id === value); if (!target) return;
            panel.content ??= nodes; nodes.splice(index, 1); target.nodes.push(node); void save();
          });
        });
        if (node.kind === "group") {
          const details = nodeContainer.createEl("details", { cls: "property-panels-content-group" }); details.open = expanded.has(node.id);
          details.createEl("summary", { text: `${node.name} contents` });
          const children = details.createDiv({ cls: "property-panels-content-group-children" }); let built = false;
          const build = () => { if (built) return; built = true;
            const controls = new Setting(children);
            controls.addButton(b => b.setButtonText("Add field").onClick(() => fieldModal(undefined, node.children)));
            if (depth < 7) controls.addButton(b => b.setButtonText("Add group").onClick(() => groupModal(undefined, node.children)));
            renderNodes(children, node.children, depth + 1);
          };
          if (details.open) build();
          details.addEventListener("toggle", () => { if (details.open) { expanded.add(node.id); build(); } else expanded.delete(node.id); });
        }
      });
    };
    renderNodes(root, panel.content ?? panelContent(panel), 0);
    if (scroll !== undefined) { const host = root.closest(".vertical-tab-content"); if (host) host.scrollTop = scroll; }
  };
  render();
}
