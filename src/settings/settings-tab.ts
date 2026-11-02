import { SettingsPages } from "./settings-pages";
import { App, PluginSettingTab, type SettingDefinitionItem, type SettingDefinitionRender } from "obsidian";
import type PropertyPanelsPlugin from "../main";
import { FolderPathSuggest } from "./folder-path-suggest";
import { IconSuggest, type IconSuggestAttacher } from "./icon-suggest";

type PropertyPanelsSettingKey =
  | "behavior.textSaveDelay"
  | "behavior.deleteEmptyValues"
  | "behavior.showInSourceView"
  | "behavior.debugLogging"
  | "layout.columns"
  | "layout.density"
  | "layout.labelPosition"
  | "layout.fieldGap"
  | "layout.panelGap"
  | "fieldDefaults.multiSelectLayout" | "fieldDefaults.multiSelectEntry" | "fieldDefaults.longText" | "fieldDefaults.inputStyle";

export class PropertyPanelsSettingTab extends PluginSettingTab {
  private readonly pages: SettingsPages;
  private readonly folderSuggests = new Set<FolderPathSuggest>();
  private readonly iconSuggests = new Set<IconSuggest>();
  constructor(app: App, private readonly plugin: PropertyPanelsPlugin) {
    super(app, plugin);
    this.containerEl.addClass("property-panels-settings");
    this.pages = new SettingsPages(plugin, this.containerEl, () => { this.closeSuggests(); this.update(); }, this.attachFolderSuggest, this.attachIconSuggest, () => this.closeSuggests());
  }

  getSettingDefinitions(): SettingDefinitionItem<PropertyPanelsSettingKey>[] {
    if (this.pages.active) return [this.customDefinition("Panel editor", "", [], container => this.pages.render(container))];

    return [
      {
        type: "group",
        heading: "Behavior",
        cls: "property-panels-editor-section",
        items: [
          {
            name: "Text save delay",
            desc: "Milliseconds to wait before saving text and textarea fields.",
            aliases: ["debounce", "save interval"],
            control: { type: "number", key: "behavior.textSaveDelay", min: 100, max: 5000, step: 100, defaultValue: 500 }
          },
          {
            name: "Delete empty values",
            desc: "Remove the frontmatter key when a field is cleared.",
            aliases: ["frontmatter", "clear property"],
            control: { type: "toggle", key: "behavior.deleteEmptyValues", defaultValue: false }
          },
          {
            name: "Show in source mode",
            desc: "Display panels in plain Markdown source mode. Live preview is not affected.",
            aliases: ["source view", "live preview"],
            control: { type: "toggle", key: "behavior.showInSourceView", defaultValue: false }
          },
          {
            name: "Debug logging",
            desc: "Log placement fallbacks to the developer console.",
            aliases: ["diagnostics", "developer console"],
            control: { type: "toggle", key: "behavior.debugLogging", defaultValue: false }
          }
        ]
      },
      {
        type: "group",
        heading: "Default layout",
        cls: "property-panels-editor-section",
        items: [
          {
            name: "Columns",
            aliases: ["grid"],
            control: { type: "dropdown", key: "layout.columns", options: { "1": "1", "2": "2", "3": "3", "4": "4" }, defaultValue: "1" }
          },
          {
            name: "Density",
            aliases: ["spacing"],
            control: { type: "dropdown", key: "layout.density", options: { compact: "Compact", normal: "Normal", comfortable: "Comfortable" }, defaultValue: "normal" }
          },
          {
            name: "Label position",
            aliases: ["field label", "inline label"],
            control: { type: "dropdown", key: "layout.labelPosition", options: { top: "Top", left: "Left", "left-end": "Left, align end", inline: "Inline" }, defaultValue: "top" }
          },
          {
            name: "Field gap",
            desc: "Space between fields in pixels.",
            control: { type: "number", key: "layout.fieldGap", min: 0, step: 1, defaultValue: 10 }
          },
          {
            name: "Panel gap",
            desc: "Space between panels in pixels.",
            control: { type: "number", key: "layout.panelGap", min: 0, step: 1, defaultValue: 12 }
          }
        ]
      },
      {
        type: "group", heading: "Field defaults", items: [
          { name: "Multi-select layout", control: { type: "dropdown", key: "fieldDefaults.multiSelectLayout", options: { wrap: "Multiple lines", "single-line": "Single line" }, defaultValue: "wrap" } },
          { name: "Single-line add control", control: { type: "dropdown", key: "fieldDefaults.multiSelectEntry", options: { search: "Always show search", button: "Expand with plus button" }, defaultValue: "button" } },
          { name: "Long value display", control: { type: "dropdown", key: "fieldDefaults.longText", options: { wrap: "Wrap", truncate: "Truncate", scroll: "Single line, scroll" }, defaultValue: "wrap" } },
          { name: "Input style", control: { type: "dropdown", key: "fieldDefaults.inputStyle", options: { theme: "Theme", borderless: "Borderless" }, defaultValue: "theme" } }
        ]
      },
      {
        type: "group",
        heading: "Panel configuration",
        items: [
          this.navigationDefinition("Default panels", `${this.plugin.settings.defaultConfig.panels.length} panels`, "panels", ["fields", "properties", "icons"]),
          this.navigationDefinition("Note rules", `${this.plugin.settings.rules.length} rules`, "rules", ["folder rule", "tag rule", "wikilink rule"]),
          this.navigationDefinition("Panel display order", "Arrange default and rule panels together within each position.", "order", ["sort panels", "position"])
        ]
      }
    ];
  }

  getControlValue(key: string): unknown {
    if (key.startsWith("fieldDefaults.")) return this.plugin.settings.fieldDefaults?.[key.slice(14) as keyof NonNullable<typeof this.plugin.settings.fieldDefaults>];
    const behavior = this.plugin.settings.behavior;
    const layout = this.plugin.settings.defaultConfig.layout;
    switch (key as PropertyPanelsSettingKey) {
      case "behavior.textSaveDelay": return behavior.textSaveDelay;
      case "behavior.deleteEmptyValues": return behavior.deleteEmptyValues;
      case "behavior.showInSourceView": return behavior.showInSourceView;
      case "behavior.debugLogging": return behavior.debugLogging;
      case "layout.columns": return String(layout.columns);
      case "layout.density": return layout.density;
      case "layout.labelPosition": return layout.labelPosition;
      case "layout.fieldGap": return layout.fieldGap ?? 10;
      case "layout.panelGap": return layout.panelGap ?? 12;
    }
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    const defaults = this.plugin.settings.fieldDefaults ??= { multiSelectLayout: "wrap", multiSelectEntry: "button", longText: "wrap", inputStyle: "theme" };
    if (key.startsWith("fieldDefaults.")) {
      if (key === "fieldDefaults.multiSelectLayout" && (value === "wrap" || value === "single-line")) defaults.multiSelectLayout = value;
      else if (key === "fieldDefaults.multiSelectEntry" && (value === "search" || value === "button")) defaults.multiSelectEntry = value;
      else if (key === "fieldDefaults.longText" && (value === "wrap" || value === "truncate" || value === "scroll")) defaults.longText = value;
      else if (key === "fieldDefaults.inputStyle" && (value === "theme" || value === "borderless")) defaults.inputStyle = value;
      else return;
      await this.plugin.saveSettingsAndApply(); return;
    }
    const behavior = this.plugin.settings.behavior;
    const layout = this.plugin.settings.defaultConfig.layout;
    switch (key as PropertyPanelsSettingKey) {
      case "behavior.textSaveDelay":
        if (typeof value !== "number" || !Number.isFinite(value)) return;
        behavior.textSaveDelay = Math.max(100, Math.min(5000, value));
        break;
      case "behavior.deleteEmptyValues":
        if (typeof value !== "boolean") return;
        behavior.deleteEmptyValues = value;
        break;
      case "behavior.showInSourceView":
        if (typeof value !== "boolean") return;
        behavior.showInSourceView = value;
        break;
      case "behavior.debugLogging":
        if (typeof value !== "boolean") return;
        behavior.debugLogging = value;
        break;
      case "layout.columns": {
        const columns = Number(value);
        if (!Number.isFinite(columns)) return;
        layout.columns = Math.max(1, Math.min(4, Math.round(columns)));
        break;
      }
      case "layout.density":
        if (value !== "compact" && value !== "normal" && value !== "comfortable") return;
        layout.density = value;
        break;
      case "layout.labelPosition":
        if (value !== "top" && value !== "left" && value !== "left-end" && value !== "inline") return;
        layout.labelPosition = value;
        break;
      case "layout.fieldGap":
        if (typeof value !== "number" || !Number.isFinite(value)) return;
        layout.fieldGap = Math.max(0, value);
        break;
      case "layout.panelGap":
        if (typeof value !== "number" || !Number.isFinite(value)) return;
        layout.panelGap = Math.max(0, value);
        break;
      default: return;
    }
    if (key === "behavior.deleteEmptyValues" || key === "behavior.debugLogging") await this.plugin.persistSettings();
    else await this.plugin.saveSettingsAndApply();
  }

  private navigationDefinition(name: string, desc: string, type: "panels" | "rules" | "order", aliases: string[]): SettingDefinitionRender {
    return {
      name,
      desc,
      aliases,
      render: setting => {
        setting.settingEl.addClass("property-panels-navigation-row");
        setting.addButton(button => button.setButtonText("Open →").onClick(() => this.pages.open({ type })));
      }
    };
  }

  private customDefinition(name: string, desc: string, aliases: string[], render: (container: HTMLElement) => void): SettingDefinitionRender {
    return {
      name,
      desc,
      aliases,
      render: (setting) => {
        setting.settingEl.empty();
        setting.settingEl.addClass("property-panels-custom-setting-definition");
        render(setting.settingEl);
        return () => this.closeSuggests();
      }
    };
  }

  hide(): void {
    this.closeSuggests();
    super.hide();
  }

  private readonly attachFolderSuggest = (input: HTMLInputElement, onSelect: (path: string) => void): void => {
    const suggest = new FolderPathSuggest(this.app, input, onSelect);
    this.folderSuggests.add(suggest);
    input.placeholder ||= "Start typing a vault folder…";
  };

  private readonly attachIconSuggest: IconSuggestAttacher = (input, onSelect) => {
    const suggest = new IconSuggest(this.app, input, onSelect);
    this.iconSuggests.add(suggest);
    input.placeholder ||= "Start typing an Obsidian icon…";
  };

  private closeSuggests(): void {
    for (const suggest of this.folderSuggests) suggest.close();
    for (const suggest of this.iconSuggests) suggest.close();
    this.folderSuggests.clear();
    this.iconSuggests.clear();
  }

}
