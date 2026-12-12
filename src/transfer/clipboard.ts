import { Notice, Setting } from "obsidian";
import type PropertyPanelsPlugin from "../main";
import { DraftModal } from "../settings/draft-modal";
import { report } from "./storage";

export async function copyText(plugin: PropertyPanelsPlugin, parent: HTMLElement, value: string): Promise<void> {
  try {
    const clipboard = parent.ownerDocument.defaultView?.navigator.clipboard;
    if (!clipboard) throw new Error("Clipboard unavailable.");
    await clipboard.writeText(value);
    new Notice("Copied to clipboard.");
  } catch {
    new DraftModal(plugin.app, "Copy JSON manually", {}, body => {
      const area = body.createEl("textarea", { cls: "property-panels-transfer-text" });
      area.value = value;
      area.readOnly = true;
      area.select();
    }, async () => undefined).open();
  }
}
export function pasteText(plugin: PropertyPanelsPlugin, title: string, apply: (text: string) => Promise<void>, file = false): void {
  new DraftModal(plugin.app, title, { value: "" }, (body, draft) => {
    const controls = new Setting(body).setName(file ? "Settings JSON" : "Field or group JSON")
      .setDesc("Paste below or read the clipboard.");
    const area = body.createEl("textarea", { cls: "property-panels-transfer-text", attr: { placeholder: "Paste JSON here", "aria-label": "JSON" } });
    area.value = draft.value;
    area.addEventListener("input", () => { draft.value = area.value; });
    const set = (text: string) => { draft.value = text; area.value = text; };
    controls.addButton(b => b.setButtonText("Read clipboard").onClick(async () => {
      try {
        const clipboard = body.ownerDocument.defaultView?.navigator.clipboard;
        if (!clipboard) throw new Error();
        set(await clipboard.readText());
      } catch { new Notice("Paste the JSON into the text box manually."); area.focus(); }
    }));
    if (file) {
      const input = body.createEl("input", { attr: { type: "file", accept: ".json,application/json" } });
      input.hidden = true;
      input.addEventListener("change", () => {
        const selected = input.files?.[0];
        if (!selected) return;
        if (selected.size > 40_000_000) { new Notice("File too large."); return; }
        void selected.text().then(set).catch(report);
      });
      controls.addButton(b => b.setButtonText("Choose file").onClick(() => input.click()));
    }
  }, draft => apply(draft.value), undefined, file ? "Preview" : "Paste").open();
}
