import { displayName } from "./actions";
import { renderFilters } from "./filter-editor";
import { Setting } from "obsidian";
import type PropertyPanelsPlugin from "../main";
export type EditorPersistence = Pick<PropertyPanelsPlugin, "saveSettings" | "saveSettingsAndApply">;
import type { OptionItem, OptionSourceConfig, PropertyFieldConfig, PropertyFieldType } from "../types";
import { cloneField, moveItem, parseOptionalNumber, sourceForType } from "./editor-utils";
import type { FolderSuggestAttacher } from "./folder-path-suggest";
import type { IconSuggestAttacher } from "./icon-suggest";
import { renderLazyDetailsContent, type EditorOpenResolver } from "./lazy-details";
import { mountLocalEditor, type LocalEditorRenderContext } from "./local-editor-renderer";

const FIELD_TYPES: PropertyFieldType[] = ["text", "textarea", "number", "toggle", "select", "multi-select", "date", "datetime", "progress", "rating", "readonly", "link", "divider", "image", "title"];
const SOURCE_TYPES: OptionSourceConfig["type"][] = ["static", "file-property", "markdown-list", "folder"];

export function renderFieldEditor(
  parent: HTMLElement,
  fields: PropertyFieldConfig[],
  plugin: EditorPersistence,
  attachFolderSuggest: FolderSuggestAttacher,
  attachIconSuggest: IconSuggestAttacher,
  scope: string,
  inheritedOpen: EditorOpenResolver,
  beforeRerender: () => void
): LocalEditorRenderContext {
  const list = parent.createDiv({ cls: "property-panels-editor-list property-panels-field-editor-list" });
  return mountLocalEditor(list, inheritedOpen, beforeRerender, ({ rerender, resolveOpen }) => {
  fields.forEach((field, index) => {
    const divider = field.type === "divider";
    const card = list.createEl("details", { cls: "property-panels-editor-card property-panels-field-editor" });
    const editorKey = `${scope}:field:${field.id}`;
    card.dataset.propertyPanelsEditorKey = editorKey;
    const header = card.createEl("summary", { cls: "property-panels-editor-card-header" });
    header.createEl("strong", { text: divider ? "Horizontal divider" : field.label || field.property || "Unnamed field" });
    const actions = header.createDiv({ cls: "property-panels-editor-actions" });
    actionButton(actions, "↑", "Move field up", index === 0, async () => { moveItem(fields, index, -1); await persist(plugin, rerender); });
    actionButton(actions, "↓", "Move field down", index === fields.length - 1, async () => { moveItem(fields, index, 1); await persist(plugin, rerender); });
    actionButton(actions, "Copy", "Duplicate field", false, async () => { fields.splice(index + 1, 0, cloneField(field)); await persist(plugin, rerender); });
    actionButton(actions, "Delete", "Delete field", false, async () => { fields.splice(index, 1); await persist(plugin, rerender); }, true);

    renderLazyDetailsContent(card, resolveOpen(editorKey, true), () => {
      renderFieldForm(card, field, plugin, rerender, attachFolderSuggest, attachIconSuggest);

    });
  });
  });
}

export function renderFieldForm(card: HTMLElement, field: PropertyFieldConfig, plugin: EditorPersistence, rerender: () => void, attachFolderSuggest: FolderSuggestAttacher, attachIconSuggest: IconSuggestAttacher, defaultLayout = "wrap"): void {
  const divider = field.type === "divider";
      const grid = card.createDiv({ cls: "property-panels-editor-grid" });
      new Setting(grid).setName("General").setHeading();
      if (!divider && !(field.type === "title" && field.title?.source === "filename")) {
      new Setting(grid).setName("Property").addText((text) => text.setValue(field.property).setPlaceholder("Description").onChange(async (value) => {
        field.property = value.trim(); await plugin.saveSettings();
      }));
      new Setting(grid).setName("Label").addText((text) => text.setValue(field.label ?? "").setPlaceholder(field.property).onChange(async (value) => {
        if (value.trim()) field.label = value; else delete field.label;
        await plugin.saveSettingsAndApply();
      }));
      }
      new Setting(grid).setName("Type").addDropdown((dropdown) => {
      FIELD_TYPES.forEach((type) => { dropdown.addOption(type, displayName(type)); });
      dropdown.setValue(field.type).onChange(async (value) => {
        const wasDivider = field.type === "divider";
        field.type = value as PropertyFieldType;
        field.editable = field.type !== "readonly" && field.type !== "link" && field.type !== "divider";
        if (field.type === "divider") {
          field.property = "";
          field.labelDisplay = "hidden";
          field.columnSpan = 12;
          delete field.label;
          delete field.placeholder;
        } else if (wasDivider) {
          field.property = "property";
          field.labelDisplay = "visible";
          field.columnSpan = 1;
        }
        await persist(plugin, rerender);
      });
      });
      if (!divider) {
      new Setting(grid).setName("Appearance").setHeading();
      new Setting(grid).setName("Label display").addDropdown((dropdown) => dropdown
        .addOptions({ "icon-label": "Icon and label", visible: "Label only", "icon-only": "Icon only", hidden: "Hidden" })
        .setValue(field.labelDisplay).onChange(async (value) => { field.labelDisplay = value as PropertyFieldConfig["labelDisplay"]; await persist(plugin, rerender); }));
      if (field.labelDisplay === "icon-label" || field.labelDisplay === "icon-only") {
        new Setting(grid).setName("Label icon").setDesc("Start typing to choose an icon registered in Obsidian.").addText((text) => {
          text.setValue(field.icon ?? "circle").onChange(async (value) => {
            if (value.trim()) field.icon = value.trim(); else delete field.icon;
        await plugin.saveSettingsAndApply();
          });
          attachIconSuggest(text.inputEl, (icon) => {
            field.icon = icon;
            void plugin.saveSettings();
          });
        });
      }
      }
      if (!divider) new Setting(grid).setName("Input style").addDropdown(dropdown => dropdown.addOptions({ inherit: "Inherit default", theme: "Theme", borderless: "Borderless" }).setValue(field.inputStyle ?? "inherit").onChange(async value => { field.inputStyle = value as PropertyFieldConfig["inputStyle"] & string; await plugin.saveSettings(); }));
      new Setting(grid).setName("Behavior").setHeading();
      new Setting(grid).setName("Visible").addToggle((toggle) => toggle.setValue(field.visible).onChange(async (value) => { field.visible = value; await persist(plugin, rerender); }));
      if (!divider) {
      if (field.visible) new Setting(grid).setName("Show when empty").setDesc("Keep this field visible when its frontmatter value is empty.")
        .addToggle((toggle) => toggle.setValue(field.showWhenEmpty).onChange(async (value) => { field.showWhenEmpty = value; await plugin.saveSettings(); }));
      new Setting(grid).setName("Editable").addToggle((toggle) => toggle.setValue(field.editable).setDisabled(field.type === "readonly" || field.type === "link").onChange(async (value) => { field.editable = value; await plugin.saveSettings(); }));
      }
      const layout = grid.createEl("details", { cls: "property-panels-disclosure" });
      layout.dataset.section = "field-layout";
      layout.createEl("summary", { text: "Layout" });
      new Setting(layout)
      .setName("Column span")
      .setDesc("Number of panel grid columns occupied. Limited by the panel's column count.")
      .addText((text) => {
        text.inputEl.type = "number";
        text.inputEl.min = "1";
        text.inputEl.max = "12";
        text.inputEl.step = "1";
        text.setValue(String(field.columnSpan)).onChange(async (value) => {
          const parsed = Number(value);
          if (Number.isFinite(parsed)) {
            field.columnSpan = Math.max(1, Math.min(12, Math.round(parsed)));
        await plugin.saveSettingsAndApply();
          }
        });
      });
      if (!divider) {
      new Setting(layout).setName("Long value display").addDropdown((dropdown) => dropdown
        .addOptions({ inherit: "Inherit default", wrap: "Wrap long words", truncate: "Truncate with ellipsis", scroll: "Single line, scroll" })
        .setValue(field.longText)
        .onChange(async (value) => {
          field.longText = value as PropertyFieldConfig["longText"];
        await plugin.saveSettingsAndApply();
        }));
      }
      if (field.type === "text" || field.type === "textarea") {
      new Setting(grid).setName("Placeholder").addText((text) => text.setValue(field.placeholder ?? "").onChange(async (value) => {
        if (value) field.placeholder = value; else delete field.placeholder;
        await plugin.saveSettingsAndApply();
      }));
      }
      if (field.type === "multi-select") {
        new Setting(grid).setName("Multi-select").setHeading();
        new Setting(grid).setName("Multi-select layout").addDropdown(dropdown => dropdown.addOptions({ inherit: "Inherit default", wrap: "Multiple lines", "single-line": "Single line" }).setValue(field.multiSelectLayout ?? "inherit").onChange(async value => { field.multiSelectLayout = value as "inherit" | "wrap" | "single-line"; await persist(plugin, rerender); }));
        if ((field.multiSelectLayout === "inherit" || !field.multiSelectLayout ? defaultLayout : field.multiSelectLayout) === "single-line") new Setting(grid).setName("Single-line add control").addDropdown(dropdown => dropdown.addOptions({ inherit: "Inherit default", search: "Always show search", button: "Expand with plus button" }).setValue(field.multiSelectEntry ?? "inherit").onChange(async value => { field.multiSelectEntry = value as "inherit" | "search" | "button"; await plugin.saveSettings(); }));
      }
      if (field.type === "image") {
        new Setting(grid).setName("Image").setHeading();
        field.image ??= { fit: "contain", height: 240 };
        new Setting(grid).setName("Image fit").addDropdown(dropdown => dropdown.addOptions({ contain: "Contain", cover: "Cover" }).setValue(field.image!.fit).onChange(async value => { field.image!.fit = value as "contain" | "cover"; await plugin.saveSettings(); }));
        numberSetting(grid, "Image height (0 follows group height)", field.image.height, async value => { field.image!.height = Math.max(0, Math.min(1200, value ?? 240)); await plugin.saveSettings(); });
      }
      if (field.type === "title") {
        new Setting(grid).setName("Title").setHeading();
        field.title ??= { source: "property", level: 1 };
        new Setting(grid).setName("Title source").addDropdown(dropdown => dropdown.addOptions({ property: "Property", filename: "File name (renames note)" }).setValue(field.title!.source).onChange(async value => { field.title!.source = value as "property" | "filename"; await persist(plugin, rerender); }));
        new Setting(grid).setName("Heading size").addDropdown(dropdown => dropdown.addOptions({ "1": "H1", "2": "H2", "3": "H3", "4": "H4", "5": "H5", "6": "H6" }).setValue(String(field.title!.level)).onChange(async value => { field.title!.level = Number(value); await plugin.saveSettings(); }));
      }
      if (!divider) renderTypeSettings(card, field, plugin, rerender, attachFolderSuggest);
}

function renderTypeSettings(card: HTMLElement, field: PropertyFieldConfig, plugin: EditorPersistence, rerender: () => void, attachFolderSuggest: FolderSuggestAttacher): void {
  if (field.type === "number") {
    field.number ??= {};
    const advanced = card.createDiv({ cls: "property-panels-editor-subsection" });
    new Setting(advanced).setName("Number settings").setHeading();
    numberSetting(advanced, "Minimum", field.number.min, async (value) => { if (value === undefined) delete field.number?.min; else field.number!.min = value; await plugin.saveSettings(); });
    numberSetting(advanced, "Maximum", field.number.max, async (value) => { if (value === undefined) delete field.number?.max; else field.number!.max = value; await plugin.saveSettings(); });
    numberSetting(advanced, "Step", field.number.step, async (value) => { if (value === undefined) delete field.number?.step; else field.number!.step = value; await plugin.saveSettings(); });
  }
  if (field.type === "progress") {
    field.progress ??= { min: 0, max: 100, step: 1, display: "percent", showValue: true };
    const progress = field.progress;
    const advanced = card.createDiv({ cls: "property-panels-editor-subsection" });
    new Setting(advanced).setName("Progress settings").setHeading();
    numberSetting(advanced, "Minimum", progress.min, async (value) => { progress.min = value ?? 0; await plugin.saveSettings(); });
    numberSetting(advanced, "Maximum", progress.max, async (value) => { progress.max = value ?? 100; await plugin.saveSettings(); });
    numberSetting(advanced, "Step", progress.step, async (value) => { progress.step = value ?? 1; await plugin.saveSettings(); });
    new Setting(advanced).setName("Display").addDropdown((dropdown) => dropdown.addOptions({ percent: "Percent", value: "Raw value" }).setValue(progress.display).onChange(async (value) => { progress.display = value as "percent" | "value"; await plugin.saveSettings(); }));
    new Setting(advanced).setName("Show value").addToggle((toggle) => toggle.setValue(progress.showValue).onChange(async (value) => { progress.showValue = value; await plugin.saveSettings(); }));
  }
  if (field.type === "rating") {
    field.rating ??= { max: 5, allowClear: true };
    const rating = field.rating;
    const advanced = card.createDiv({ cls: "property-panels-editor-subsection" });
    new Setting(advanced).setName("Rating settings").setHeading();
    numberSetting(advanced, "Maximum rating", rating.max, async (value) => { rating.max = Math.max(1, Math.round(value ?? 5)); await plugin.saveSettings(); });
    new Setting(advanced).setName("Allow clear").addToggle((toggle) => toggle.setValue(rating.allowClear).onChange(async (value) => { rating.allowClear = value; await plugin.saveSettings(); }));
  }
  if (field.type === "select" || field.type === "multi-select" || field.type === "title") renderOptionSource(card, field, plugin, rerender, attachFolderSuggest);
}

function renderOptionSource(card: HTMLElement, field: PropertyFieldConfig, plugin: EditorPersistence, rerender: () => void, attachFolderSuggest: FolderSuggestAttacher): void {
  field.optionSource ??= sourceForType("static");
  const source = field.optionSource;
  const advanced = card.createDiv({ cls: "property-panels-editor-subsection" });
  new Setting(advanced).setName("Option source").setHeading();
  new Setting(advanced).setName("Source type").addDropdown((dropdown) => {
    SOURCE_TYPES.forEach((type) => { dropdown.addOption(type, displayName(type)); });
    dropdown.setValue(source.type).onChange(async (value) => { field.optionSource = sourceForType(value as OptionSourceConfig["type"]); if (field.type === "title" && field.optionSource.type === "folder") field.optionSource.wikilink = false; await persist(plugin, rerender); });
  });
  if (field.type === "select") {
    new Setting(advanced).setName("Allow custom values").setDesc("Save typed values to this note only. Enables search.")
      .addToggle(t => t.setValue(!!field.selectCustom).onChange(async value => { field.selectCustom = value; await persist(plugin, rerender); }));
    new Setting(advanced).setName("Enable search").addToggle(t => t.setValue(!!field.searchable || !!field.selectCustom)
      .setDisabled(!!field.selectCustom).onChange(async value => { field.searchable = value; await plugin.saveSettings(); }));
  }
  if (field.type === "multi-select") {
    new Setting(advanced).setName("Allow custom values").addToggle((toggle) => toggle.setValue(field.allowCustom ?? true).onChange(async (value) => { field.allowCustom = value; await plugin.saveSettings(); }));
  }
  if (source.type === "static") {
    const setting = new Setting(advanced).setName("Options").setDesc("One option per line. Use value | label for a custom label.");
    setting.addTextArea((area) => area.setValue(formatOptions(source.options)).setPlaceholder("One option per line").onChange(async (value) => {
      source.options = parseOptions(value); await plugin.saveSettings();
    }));
  } else {
    new Setting(advanced).setName(source.type === "folder" ? "Folder path" : "File path")
      .setDesc(source.type === "folder" ? "Start typing to select a folder from this Vault." : "")
      .addText((text) => {
        text.setValue(source.path).onChange(async (value) => { source.path = value.trim(); await plugin.saveSettings(); });
        if (source.type === "folder") {
          attachFolderSuggest(text.inputEl, (path) => {
            source.path = path;
            void plugin.saveSettings();
          });
        }
      });
    if (source.type === "file-property") {
      new Setting(advanced).setName("Property").addText((text) => text.setValue(source.property).onChange(async (value) => { source.property = value.trim(); await plugin.saveSettings(); }));
    } else if (source.type === "markdown-list") {
      new Setting(advanced).setName("Heading").setDesc("Leave blank to read every list in the file.").addText((text) => text.setValue(source.heading ?? "").onChange(async (value) => {
        if (value.trim()) source.heading = value.trim(); else delete source.heading;
        await plugin.saveSettingsAndApply();
      }));
    } else if (source.type === "folder") {
      new Setting(advanced).setName("Include subfolders").addToggle((toggle) => toggle.setValue(source.recursive).onChange(async (value) => { source.recursive = value; await plugin.saveSettings(); }));
      new Setting(advanced).setName("Value").addDropdown((dropdown) => dropdown.addOptions({ basename: "Basename", path: "Full path" }).setValue(source.value).onChange(async (value) => { source.value = value as "path" | "basename"; await plugin.saveSettings(); }));
      new Setting(advanced).setName("Store as wikilink").setDesc("Write selected notes as [[note]] links while displaying their labels without brackets.")
        .addToggle((toggle) => toggle.setValue(source.wikilink).onChange(async (value) => { source.wikilink = value; await plugin.saveSettings(); }));
      new Setting(advanced).setName("Label property").addText((text) => text.setValue(source.labelProperty ?? "").onChange(async (value) => {
        if (value.trim()) source.labelProperty = value.trim(); else delete source.labelProperty;
        await plugin.saveSettingsAndApply();
      }));
      new Setting(advanced).setName("Sort by label").addToggle((toggle) => toggle.setValue(source.sort).onChange(async (value) => { source.sort = value; await plugin.saveSettings(); }));
      new Setting(advanced).setName("Excluded files").setDesc("One full vault path per line.").addTextArea((area) => area.setValue((source.exclude ?? []).join("\n")).onChange(async (value) => {
        const paths = value.split("\n").map((item) => item.trim()).filter(Boolean);
        if (paths.length) source.exclude = paths; else delete source.exclude;
        await plugin.saveSettingsAndApply();
      }));
    }
  }
  renderFilters(advanced, source, source.type === "folder" ? "folder" : "option", rerender, attachFolderSuggest);
}

function actionButton(parent: HTMLElement, text: string, label: string, disabled: boolean, action: () => Promise<void>, warning = false): void {
  const button = parent.createEl("button", { text, attr: { "aria-label": label, type: "button" } });
  button.disabled = disabled;
  if (warning) button.addClass("mod-warning");
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    void action();
  });
}
function numberSetting(parent: HTMLElement, name: string, value: number | undefined, action: (value: number | undefined) => Promise<void>): void {
  new Setting(parent).setName(name).addText((text) => {
    text.inputEl.type = "number";
    text.setValue(value === undefined ? "" : String(value)).onChange((next) => void action(parseOptionalNumber(next)));
  });
}
const formatOptions = (options: OptionItem[]): string => options.map((item) => item.label === item.value ? item.value : `${item.value} | ${item.label}`).join("\n");
const parseOptions = (value: string): OptionItem[] => value.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
  const [rawValue, ...rawLabel] = line.split("|");
  const optionValue = (rawValue ?? "").trim();
  const label = rawLabel.join("|").trim() || optionValue;
  return { value: optionValue, label };
});
const persist = async (plugin: EditorPersistence, rerender: () => void): Promise<void> => { await plugin.saveSettings(); rerender(); };
