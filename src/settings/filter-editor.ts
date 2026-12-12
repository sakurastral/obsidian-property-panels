import { Setting } from "obsidian";
import { fieldsFor, modes, needsValue, operatorsFor, type Condition, type Filters, type Scope } from "../filters/filters";
import type { FolderSuggestAttacher } from "./folder-path-suggest";

export function renderFilters(parent: HTMLElement, owner: { filters?: Filters }, scope: Scope,
  rerender: () => void, folder: FolderSuggestAttacher): void {
  const group = owner.filters;
  const header = new Setting(parent).setName(scope === "rule" ? "Note filters" : "Option filters").setHeading();
  if (group?.conditions.length) {
    header.addDropdown(d => d.addOptions(modes).setValue(group.mode).onChange(value => { group.mode = value as Filters["mode"]; }));
  } else if (group) header.setDesc("Invalid filters. Add a condition to repair this configuration.");
  header.addButton(b => b.setButtonText("Add filter").onClick(() => {
    owner.filters ??= { mode: "all", conditions: [] };
    owner.filters.conditions.push({ field: scope === "option" ? "value" : "property", op: "is", value: "" });
    rerender();
  }));
  if (!group) return;
  group.conditions.forEach((c, index) => {
    const row = parent.createDiv({ cls: "property-panels-filter" });
    new Setting(row).setName("Filter " + (index + 1))
      .addDropdown(d => d.addOptions(fieldsFor(scope)).setValue(c.field).onChange(value => {
        group.conditions[index] = { field: value as Condition["field"], op: "is", value: "" };
        rerender();
      }))
      .addExtraButton(b => b.setIcon("trash").setTooltip("Remove filter").setDisabled(scope === "rule" && group.conditions.length === 1).onClick(() => {
        group.conditions.splice(index, 1);
        if (!group.conditions.length) delete owner.filters;
        rerender();
      }));
    if (c.field === "property") new Setting(row).setName("Property name").addText(t => t.setValue(c.property ?? "").onChange(v => { c.property = v; }));
    new Setting(row).setName("Operator").addDropdown(d => d.addOptions(operatorsFor(c.field)).setValue(c.op).onChange(v => {
      c.op = v as Condition["op"];
      if (!needsValue(c.op)) delete c.currentProperty;
      rerender();
    }));
    if (scope !== "rule" && needsValue(c.op)) {
      new Setting(row).setName("Value source").addDropdown(d => d
        .addOptions({ fixed: "Fixed value", current: "Current note property" })
        .setValue(c.currentProperty === undefined ? "fixed" : "current")
        .onChange(v => {
          if (v === "current") c.currentProperty = "";
          else delete c.currentProperty;
          rerender();
        }));
    }
    if (c.currentProperty !== undefined) {
      new Setting(row).setName("Current note property")
        .setDesc("Read this property from the open note. An exact match with any list entry counts.")
        .addText(t => t.setPlaceholder("Example: categories").setValue(c.currentProperty ?? "").onChange(v => { c.currentProperty = v; }));
    } else if (needsValue(c.op)) {
      const input = new Setting(row).setName("Match value");
      if (c.op === "oneOf" || c.op === "notOneOf") input.setDesc("Separate values with commas.");
      if (c.field === "folder") input.setDesc("Leave blank for the vault root.");
      input.addText(t => {
        t.setValue(c.value).onChange(v => { c.value = v; });
        if (c.field === "folder") folder(t.inputEl, v => { c.value = v; });
      });
    }
    if (c.field === "folder") new Setting(row).setName("Include subfolders").addToggle(t => t.setValue(c.recursive !== false).onChange(v => { c.recursive = v; }));
  });
}
