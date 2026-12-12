// A small settings-API test double, not a browser layout substitute.
export class FakeElement {
  children: FakeElement[] = [];
  classNames = new Set<string>();
  text = "";
  open = false;
  hidden = false;
  checked = false;
  indeterminate = false;
  attrs: Record<string, string> = {};
  setAttribute(name: string, value: string): void { this.attrs[name] = value; }
  focus(): void {}
  getBoundingClientRect() { return { left: 0, bottom: 20 }; }
  querySelectorAll(selector: string): FakeElement[] {
    return elements(this).filter(el => el.tag === "details" && (selector === "details[open]" ? el.open : !!el.dataset.section));
  }
  scrollTop = 0;
  value = "";
  disabled = false;
  draggable = false;
  dataset: Record<string, string> = {};
  setting?: Setting;
  listeners: Record<string, () => void> = {};
  constructor(public tag = "div") {}
  select(): void { this.dataset.selected = "true"; }
  empty(): void { this.children = []; }
  addClass(...names: string[]): void { names.forEach(name => this.classNames.add(name)); }
  closest(): FakeElement | null { return null; }
  createEl(tag: string, options: { text?: string; cls?: string; attr?: Record<string, string> } = {}): FakeElement { const child = new FakeElement(tag); child.text = options.text ?? ""; if (options.cls) options.cls.split(" ").forEach(name => child.classNames.add(name)); this.children.push(child); return child; }
  createDiv(options = {}): FakeElement { const tag = "div"; return this.createEl(tag, options); }
  createSpan(options = {}): FakeElement { const tag = "span"; return this.createEl(tag, options); }
  addEventListener(name: string, callback: () => void): void { this.listeners[name] = callback; }
}
export class Control {
  text = ""; tooltip = ""; value = ""; disabled = false;
  inputEl = new FakeElement("input");
  extraSettingsEl = new FakeElement();
  setTitle(value: string): this { this.tooltip = value; return this; }
  setDestructive(): this { return this; }
  setWarning(): this { return this; }
  buttonEl = new FakeElement("button");
  changed: (value: never) => unknown = () => undefined;
  clicked: () => unknown = () => undefined;
  options: Record<string, string> = {};
  setButtonText(value: string): this { this.text = value; return this; }
  setTooltip(value: string): this { this.tooltip = value; return this; }
  setIcon(value: string): this { this.text = value; return this; }
  setValue(value: string | boolean): this { this.value = String(value); return this; }
  setPlaceholder(): this { return this; }
  setDisabled(value: boolean): this { this.disabled = value; return this; }
  setCta(): this { return this; }
  addOption(key: string, value: string): this { this.options[key] = value; return this; }
  addOptions(options: Record<string, string>): this { Object.assign(this.options, options); return this; }
  onChange(callback: (value: never) => unknown): this { this.changed = callback; return this; }
  onClick(callback: () => unknown): this { this.clicked = callback; return this; }
  async change(value: string | boolean): Promise<void> { this.value = String(value); await this.changed(value as never); }
}
export class Setting {
  name = ""; desc = ""; controls: Control[] = [];
  nameEl = new FakeElement();
  settingEl: FakeElement;
  constructor(parent: FakeElement) { this.settingEl = parent.createDiv(); this.settingEl.setting = this; }
  setName(value: string): this { this.name = value; return this; }
  setDesc(value: string): this { this.desc = value; return this; }
  setHeading(): this { return this; }
  addButton(callback: (control: Control) => unknown): this { const control = new Control(); this.controls.push(control); callback(control); return this; }
  addExtraButton(callback: (control: Control) => unknown): this { return this.addButton(callback); }
  addText(callback: (control: Control) => unknown): this { return this.addButton(callback); }
  addTextArea(callback: (control: Control) => unknown): this { return this.addButton(callback); }
  addDropdown(callback: (control: Control) => unknown): this { return this.addButton(callback); }
  addToggle(callback: (control: Control) => unknown): this { return this.addButton(callback); }
}
export class Modal {
  static opened: Modal[] = [];
  contentEl = new FakeElement(); modalEl = new FakeElement();
  closed = false;
  constructor(public app: unknown) {}
  setTitle(): void {}
  onOpen(): void {}
  onClose(): void {}
  open(): void { Modal.opened.push(this); this.onOpen(); }
  close(): void { this.closed = true; this.onClose(); }
}
export class Notice { constructor(public message: string) {} }
export const settingsIn = (el: FakeElement): Setting[] => [...(el.setting ? [el.setting] : []), ...el.children.flatMap(settingsIn)];
export function control(el: FakeElement, name: string): Control { const result = settingsIn(el).find(setting => setting.name === name)?.controls[0]; if (!result) throw new Error(`No setting: ${name}`); return result; }
export function button(el: FakeElement, label: string): Control { const result = settingsIn(el).flatMap(setting => setting.controls).find(control => control.text === label || control.tooltip === label); if (!result) throw new Error(`No button: ${label}`); return result; }

export const Platform = { isDesktopApp: true };

export class Menu {
  static latest: Menu;
  items: Control[] = [];
  addSeparator(): void {}
  addItem(build: (item: Control) => void): void {
    const item = new Control();
    build(item);
    this.items.push(item);
  }
  showAtPosition(): void { Menu.latest = this; }
}
export class SettingPage {
  containerEl = new FakeElement();
  title = "";
  hide(): void {}
}
export function elements(root: FakeElement): FakeElement[] {
  return [root, ...root.children.flatMap(elements)];
}
export function checkbox(root: FakeElement, name: string): FakeElement {
  const line = elements(root).find(el => el.tag === "label" && el.children.some(child => child.text === name));
  const input = line?.children.find(el => el.tag === "input");
  if (!input) throw new Error("No checkbox for " + name);
  return input;
}
export async function menuAction(container: FakeElement, trigger: string, action: string): Promise<void> {
  await button(container, trigger).clicked();
  const item = Menu.latest.items.find(i => i.tooltip === action);
  if (!item || item.disabled) throw new Error("No enabled menu action " + action);
  await item.clicked();
}

export class PluginSettingTab { containerEl = new FakeElement(); hide(): void {} }
export class AbstractInputSuggest {}
