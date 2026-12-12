import { SettingPage } from "obsidian";
import type PropertyPanelsPlugin from "../main";
import { SettingsPages } from "./settings-pages";
import type { FolderSuggestAttacher } from "./folder-path-suggest";
import type { IconSuggestAttacher } from "./icon-suggest";

export type PageKind = "panels" | "rules" | "order" | "transfer";

export function createPage(plugin: PropertyPanelsPlugin, kind: PageKind, name: string,
  folder: FolderSuggestAttacher, icon: IconSuggestAttacher, cleanup: () => void): SettingPage {
  class EditorPage extends SettingPage {
    display(): void {
      const host = this.containerEl;
      host.addClass("property-panels-settings");
      const pages = new SettingsPages(plugin, host, () => {
        host.empty();
        pages.render(host);
      }, folder, icon, cleanup);
      pages.open({ type: kind });
    }
    hide(): void { cleanup(); super.hide(); }
  }
  const page = new EditorPage();
  page.title = name;
  return page;
}
