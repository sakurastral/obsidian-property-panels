import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readProjectFile = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("settings performance architecture", () => {
  it("uses local editor rerenders for structural changes", () => {
    const panelEditor = readProjectFile("src/settings/panel-editor.ts");
    const ruleEditor = readProjectFile("src/settings/folder-rule-editor.ts");

    expect(panelEditor).toContain("mountLocalEditor");
    expect(panelEditor).toContain("rerenderFields()");
    expect(ruleEditor).toContain("mountLocalEditor");
    expect(panelEditor).not.toContain("this.update()");
    expect(ruleEditor).not.toContain("this.update()");
  });

  it("keeps persistence separate from applying live settings", () => {
    const main = readProjectFile("src/main.ts");
    const settingsTab = readProjectFile("src/settings/settings-tab.ts");

    expect(main).toMatch(/async persistSettings\(\)[\s\S]*?saveData\(this\.settings\)/);
    expect(main).toMatch(/applySettings[\s\S]*?configResolver\.update\(this\.settings\)/);
    expect(settingsTab).toContain("this.plugin.persistSettings()");
    expect(settingsTab).toContain("this.plugin.saveSettingsAndApply()");
  });
});
