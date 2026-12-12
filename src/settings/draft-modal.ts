import { App, Modal, Notice, Setting } from "obsidian";

/** All form changes are isolated until Done. Returning false or rejecting keeps the draft open. */
export class DraftModal<T> extends Modal {
  readonly draft: T;
  private saving = false;
  constructor(app: App, private readonly title: string, value: T,
    private readonly renderForm: (parent: HTMLElement, draft: T, rerender: () => void) => void,
    private readonly commit: (draft: T) => Promise<void | boolean>, private readonly cleanup: () => void = () => undefined, private readonly actionLabel = "Done") {
    super(app); this.draft = structuredClone(value);
  }
  onOpen(): void {
    this.modalEl.addClass("property-panels-edit-modal");
    if (this.actionLabel === "Delete" || this.title === "Default export location") this.modalEl.addClass("property-panels-compact");
    this.render();
  }
  private render = (): void => {
    this.cleanup();
    const scroll = this.contentEl.scrollTop;
    const opened = new Set(Array.from(this.contentEl.querySelectorAll<HTMLDetailsElement>("details[open]"), el => el.dataset.section));
    this.contentEl.empty();
    this.setTitle(this.title);
    const form = this.contentEl.createDiv();
    this.renderForm(form, this.draft, this.render);
    for (const input of form.querySelectorAll('input[type="text"], textarea')) {
      input.closest(".setting-item-control")?.addClass("property-panels-text-control");
    }
    for (const el of form.querySelectorAll<HTMLDetailsElement>("details[data-section]")) {
      if (opened.has(el.dataset.section)) el.open = true;
    }
    const footer = new Setting(this.contentEl);
    footer.settingEl.addClass("property-panels-footer");
    footer.addButton(button => button.setButtonText("Cancel").onClick(() => this.close()));
    footer.addButton(button => {
      if (this.actionLabel === "Delete") button.setDestructive().setCta();
      else button.setCta();
      button.setButtonText(this.actionLabel).onClick(async () => {
        if (this.saving) return;
        this.saving = true; button.setDisabled(true);
        try { if (await this.commit(this.draft) !== false) this.close(); }
        catch (error) { new Notice(error instanceof Error ? error.message : "Unable to save settings."); }
        finally { this.saving = false; button.setDisabled(false); }
      });
    });
    this.contentEl.scrollTop = scroll;
  };
  onClose(): void { this.cleanup(); this.contentEl.empty(); }
}
