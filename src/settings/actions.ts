import { Menu, Notice, type App, type Setting } from "obsidian";
import { DraftModal } from "./draft-modal";

export function displayName(value: string): string {
  const labels: Record<string, string> = {
    "multi-select": "Multi-select", textarea: "Text area", datetime: "Date and time", readonly: "Read-only",
    "markdown-list": "Markdown list"
  };
  return labels[value] ?? (value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, " "));
}

interface Action {
  label: string;
  icon: string;
  run: () => void | Promise<void>;
  disabled?: boolean;
  divider?: boolean;
}
export function actions(row: Setting, label: string, items: () => Action[], icon = "ellipsis"): void {
  row.addExtraButton(button => button.setIcon(icon).setTooltip(label).onClick(() => {
    const menu = new Menu();
    for (const action of items()) {
      if (action.divider) menu.addSeparator();
      menu.addItem(item => item.setTitle(action.label).setIcon(action.icon)
        .setWarning(action.icon === "trash").setDisabled(!!action.disabled).onClick(async () => {
          try { await action.run(); }
          catch (error) { new Notice(error instanceof Error ? error.message : "Unable to save settings."); }
        }));
    }
    const rect = button.extraSettingsEl.getBoundingClientRect();
    menu.showAtPosition({ x: rect.left, y: rect.bottom }, button.extraSettingsEl.ownerDocument);
  }));
}

export function confirmDelete(app: App, kind: string, name: string, impact: string, remove: () => Promise<void>): void {
  new DraftModal(app, "Delete " + kind, {}, body => {
    body.createEl("p", { text: "Delete “" + name + "”?" });
    body.createEl("p", { text: impact + " This cannot be undone. Your notes will stay unchanged." });
  }, remove, undefined, "Delete").open();
}

export async function removeItem<T>(items: T[], item: T, save: () => Promise<void>): Promise<void> {
  const index = items.indexOf(item);
  if (index < 0) throw new Error("This item has already changed. Reopen the editor.");
  items.splice(index, 1);
  try { await save(); }
  catch (error) { items.splice(index, 0, item); throw error; }
}
