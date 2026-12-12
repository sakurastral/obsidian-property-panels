import { actions, displayName, confirmDelete, removeItem } from "./actions";
import { copyText, pasteText } from "../transfer/clipboard";
import { copyNode, readNode } from "../transfer/validation";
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
  const paste = (depth: number, target?: ContentNode[]) => {
    pasteText(plugin, "Paste into " + panel.name, async text => {
      const { node, fields } = readNode(text, depth);
      const previous = panel.content;
      panel.content ??= panelContent(panel);
      const nodes = target ?? panel.content;
      const start = panel.fields.length;
      nodes.push(node);
      panel.fields.push(...fields);
      try {
        await plugin.saveSettingsAndApply();
      } catch (error) {
        nodes.pop();
        panel.fields.splice(start);
        if (!previous) delete panel.content;
        throw error;
      }
      if (node.kind === "group") expanded.add(node.id);
      render();
    });
  };
  const fieldModal = (fieldId?: string, nodes?: ContentNode[]) => {
    const existing = panel.fields.find(field => field.id === fieldId);
    const field = existing ?? createField("property", "text");
    new DraftModal(plugin.app, existing ? "Edit field" : "Add field", field, (container, draft, rerender) => {
      const persistence: EditorPersistence = { saveSettings: async () => undefined, saveSettingsAndApply: async () => undefined };
      renderFieldForm(container, draft, persistence, rerender, folder, icon, plugin.settings?.fieldDefaults?.multiSelectLayout);
    }, async draft => {
      if (draft.optionSource?.filters && !validFilters(draft.optionSource.filters)) throw new Error("Complete every option filter before saving.");
      if (draft.type !== "divider" && !(draft.type === "title" && draft.title?.source === "filename") && !draft.property.trim()) throw new Error("Enter a property name.");
      if (existing) {
        const index = panel.fields.indexOf(existing);
        panel.fields[index] = draft;
        try { await save(); } catch (error) { panel.fields[index] = existing; throw error; }
      } else {
        const previous = panel.content;
        panel.content ??= panelContent(panel);
        const target = nodes ?? panel.content;
        panel.fields.push(draft);
        target.push({ kind: "field", fieldId: draft.id });
        try { await save(); }
        catch (error) {
          target.pop(); panel.fields.pop();
          if (!previous) delete panel.content;
          throw error;
        }
      }
    }, cleanup).open();
  };
  const groupModal = (group?: ContentGroup, nodes?: ContentNode[]) => {
    new DraftModal(plugin.app, group ? "Edit group" : "Add group", group ?? createGroup(), (container, draft) => {
      new Setting(container).setName("Name").addText(text => text.setValue(draft.name).onChange(value => { draft.name = value; }));
      new Setting(container).setName("Layout").setHeading();
      new Setting(container).setName("Column span").setDesc("Columns occupied in the panel grid. Nested groups occupy one slot in their parent group.").addDropdown(dropdown => {
        dropdown.addOption("full", "Full row");
        for (let count = 1; count <= 12; count++) dropdown.addOption(String(count), String(count));
        dropdown.setValue(String(draft.columnSpan ?? "full")).onChange(value => { draft.columnSpan = value === "full" ? "full" : Number(value); });
      });
      new Setting(container).setName("Direction").addDropdown(dropdown => dropdown.addOptions({ horizontal: "Horizontal", vertical: "Vertical" }).setValue(draft.direction).onChange(value => { draft.direction = value as ContentGroup["direction"]; }));
      new Setting(container).setName("Alignment").addDropdown(dropdown => dropdown.addOptions({ start: "Top", stretch: "Equal height" }).setValue(draft.align).onChange(value => { draft.align = value as ContentGroup["align"]; }));
      new Setting(container).setName("Column sizing").setHeading();
      new Setting(container).setName("Column proportions").setDesc("One number per child, such as 2, 3. Missing values use 1.").addText(text => text.setValue(draft.weights.join(", ")).onChange(value => { draft.weights = value.split(",").map(v => Math.max(0.1, Math.min(100, Number(v) || 1))); }));
      new Setting(container).setName("Fixed column widths").setDesc("Pixels per child, separated by commas. Use 0 for proportional width.").addText(text => text.setValue((draft.fixedWidths ?? []).join(", ")).onChange(value => { draft.fixedWidths = value.split(",").map(v => Math.max(0, Math.min(1200, Number(v) || 0))); }));
      new Setting(container).setName("Gap").addText(text => text.setValue(String(draft.gap)).onChange(value => { draft.gap = Math.max(0, Math.min(100, Number(value) || 0)); }));
      new Setting(container).setName("Stack on narrow screens").addToggle(toggle => toggle.setValue(draft.stackOnNarrow).onChange(value => { draft.stackOnNarrow = value; }));
    }, async draft => {
      const previous = panel.content;
      panel.content ??= panelContent(panel);
      const target = nodes ?? panel.content;
      const old = group && { ...group };
      if (group) Object.assign(group, draft); else target.push(draft);
      expanded.add(draft.id);
      try { await save(); }
      catch (error) {
        if (group) Object.assign(group, old); else target.pop();
        if (!previous) delete panel.content;
        throw error;
      }
    }).open();
  };
  const render = () => {
    const scroll = root.closest(".property-panels-settings")?.scrollTop;
    cleanup(); root.empty();
    const toolbar = new Setting(root).setName("Content").setHeading();
    toolbar.addButton(b => b.setButtonText("Add field").onClick(() => fieldModal()));
    toolbar.addButton(b => b.setButtonText("Add group").onClick(() => groupModal()));
    toolbar.addButton(b => b.setButtonText("Paste").onClick(() => paste(0)));
    if (panel.content?.some(n => n.kind === "group")) toolbar.addExtraButton(b => b.setIcon("chevrons-down-up").setTooltip("Collapse all").onClick(() => { expanded.clear(); render(); }));
    const renderNodes = (container: HTMLElement, nodes: ContentNode[], depth: number) => {
      nodes.forEach((node, index) => {
        const field = node.kind === "field" ? panel.fields.find(item => item.id === node.fieldId) : undefined;
        const nodeContainer = node.kind === "group" ? container.createDiv({ cls: "property-panels-content-group-node" }) : container;
        const name = node.kind === "group" ? node.name || "Group" : field?.label || field?.property || "Divider";
        const row = new Setting(nodeContainer).setName(name).setDesc(node.kind === "group"
          ? displayName(node.direction) + " · " + node.children.length + " items" : displayName(field?.type ?? "field"));
        row.settingEl.addClass("property-panels-content-row");
        row.addButton(b => b.setButtonText("Edit").onClick(() => node.kind === "group" ? groupModal(node) : fieldModal(node.fieldId)));
        if (node.kind === "group") {
          const reveal = (fn: () => void) => { expanded.add(node.id); fn(); };
          actions(row, "Add to group", () => [
            { label: "Add field", icon: "plus", run: () => reveal(() => fieldModal(undefined, node.children)) },
            ...(depth < 7 ? [{ label: "Add group", icon: "folder-plus", run: () => reveal(() => groupModal(undefined, node.children)) }] : []),
            { label: "Paste", icon: "clipboard-paste", run: () => reveal(() => paste(depth + 1, node.children)) }
          ], "plus");
        }
        const duplicate = async () => {
          const previous = panel.content;
          const start = panel.fields.length;
          panel.content ??= nodes;
          const clone = (n: ContentNode): ContentNode => {
            if (n.kind === "field") {
              const original = panel.fields.find(f => f.id === n.fieldId)!;
              const copy = cloneField(original); panel.fields.push(copy); return { kind: "field", fieldId: copy.id };
            }
            return { ...structuredClone(n), id: crypto.randomUUID(), children: n.children.map(clone) };
          };
          nodes.splice(index + 1, 0, clone(node));
          try { await save(); }
          catch (error) {
            nodes.splice(index + 1, 1);
            panel.fields.splice(start);
            if (!previous) delete panel.content;
            throw error;
          }
        };
        const remove = () => {
          const ids = new Set(contentFieldIds([node]));
          const impact = node.kind === "group" ? "This removes all nested groups and " + ids.size + " fields." : "This removes one field.";
          confirmDelete(plugin.app, node.kind, name, impact, async () => {
            const original = panel.fields;
            const previous = panel.content;
            panel.content ??= nodes;
            panel.fields = original.filter(f => !ids.has(f.id));
            try { await removeItem(nodes, node, save); }
            catch (error) {
              panel.fields = original;
              if (!previous) delete panel.content;
              throw error;
            }
          });
        };
        // Compute paths only when a move is requested. Descendants cannot be destinations.
        const move = () => {
          const targets = [{ id: "root", label: "Panel root", nodes: panel.content ?? nodes }];
          const collect = (items: ContentNode[], level: number, path: string) => {
            for (const item of items) {
              if (item.kind !== "group" || item === node || level + 1 + contentDepth(node) > 8) continue;
              const label = path + item.name;
              targets.push({ id: item.id, label, nodes: item.children });
              collect(item.children, level + 1, label + " / ");
            }
          };
          collect(panel.content ?? nodes, 0, "");
          const options = targets.filter(target => target.nodes !== nodes);
          new DraftModal(plugin.app, "Move " + name, { id: "" }, (body, draft) => {
            if (!options.length) { body.createEl("p", { text: "No other group is available at this depth." }); return; }
            new Setting(body).setName("Move to").addDropdown(d => {
              d.addOption("", "Choose destination");
              for (const target of options) d.addOption(target.id, target.label);
              d.onChange(value => { draft.id = value; });
            });
          }, async draft => {
            const target = options.find(item => item.id === draft.id);
            if (!target) throw new Error("Choose a destination.");
            panel.content ??= nodes;
            nodes.splice(index, 1); target.nodes.push(node);
            try { await save(); }
            catch (error) { target.nodes.pop(); nodes.splice(index, 0, node); throw error; }
          }, undefined, "Move").open();
        };
        const shift = async (delta: -1 | 1) => {
          const previous = panel.content;
          panel.content ??= nodes;
          moveItem(nodes, index, delta);
          try { await save(); }
          catch (error) {
            moveItem(nodes, index + delta, delta === 1 ? -1 : 1);
            if (!previous) delete panel.content;
            throw error;
          }
        };
        actions(row, "More actions", () => [
          { label: "Copy to clipboard", icon: "clipboard-copy", run: () => copyText(plugin, root, copyNode(panel, node)) },
          { label: "Duplicate", icon: "copy", run: duplicate },
          { label: "Move to…", icon: "folder-input", divider: true, run: move },
          { label: "Move up", icon: "arrow-up", disabled: index === 0, run: () => shift(-1) },
          { label: "Move down", icon: "arrow-down", disabled: index === nodes.length - 1, run: () => shift(1) },
          { label: "Delete", icon: "trash", divider: true, run: remove }
        ]);
        if (node.kind === "group") {
          row.nameEl.empty();
          const toggle = row.nameEl.createEl("button", { cls: "property-panels-group-toggle", text: name });
          const children = nodeContainer.createDiv({ cls: "property-panels-content-group-children" });
          let built = false;
          const sync = () => {
            const open = expanded.has(node.id);
            toggle.setAttribute("aria-expanded", String(open));
            children.hidden = !open;
            if (open && !built) { built = true; renderNodes(children, node.children, depth + 1); }
          };
          sync();
          toggle.addEventListener("click", () => {
            if (expanded.has(node.id)) expanded.delete(node.id); else expanded.add(node.id);
            sync();
          });
        }
      });
    };
    renderNodes(root, panel.content ?? panelContent(panel), 0);
    if (scroll !== undefined) { const host = root.closest(".property-panels-settings"); if (host) host.scrollTop = scroll; }
  };
  render();
}
