import { App, Modal, Notice, Setting } from "obsidian";

/** All form changes are isolated until Done. Rejection leaves the draft open. */
export class DraftModal<T> extends Modal {
  readonly draft: T;
  private saving = false;
  constructor(app: App, private readonly title: string, value: T,
    private readonly renderForm: (parent: HTMLElement, draft: T, rerender: () => void) => void,
    private readonly commit: (draft: T) => Promise<void>, private readonly cleanup: () => void = () => undefined) {
    super(app); this.draft = structuredClone(value);
  }
  onOpen(): void {
    this.modalEl.addClass("property-panels-edit-modal");
    this.render();
  }
  private render = (): void => {
    this.cleanup();
    const scroll = this.contentEl.scrollTop;
    this.contentEl.empty();
    this.setTitle(this.title);
    const form = this.contentEl.createDiv();
    this.renderForm(form, this.draft, this.render);
    new Setting(this.contentEl).addButton(button => button.setButtonText("Done").setCta().onClick(async () => {
      if (this.saving) return;
      this.saving = true; button.setDisabled(true);
      try { await this.commit(this.draft); this.close(); }
      catch (error) { new Notice(error instanceof Error ? error.message : "Unable to save settings."); }
      finally { this.saving = false; button.setDisabled(false); }
    })).addButton(button => button.setButtonText("Cancel").onClick(() => this.close()));
    this.contentEl.scrollTop = scroll;
  };
  onClose(): void { this.cleanup(); this.contentEl.empty(); }
}
