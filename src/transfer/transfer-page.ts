import { actions } from "../settings/actions";
import { Notice, Setting } from "obsidian";
import type PropertyPanelsPlugin from "../main";
import { DraftModal } from "../settings/draft-modal";
import type { FolderSuggestAttacher } from "../settings/folder-path-suggest";
import { defaultDestination, destinationLabel, rememberDestination, renderDestination, saveExport } from "./destination";
import type { SaveHost } from "./desktop-save";
import { copyText, pasteText } from "./clipboard";
import { changes, exportText, modes, parseSettings, planImport, warnings, type Mode } from "./configuration";
import { everything, hasSelection, missingReferences, type ExportProfile, type Profiles } from "./scope";
import { selectionEditor } from "./selection-editor";
import { applyImport, defaultProfile, quickExport, readBackup, report } from "./storage";

const explanations: Record<Mode, string> = {
  merge: "Keep current settings and matching IDs. Add new panels, rules, profiles and order entries.",
  overwrite: "Update selected settings and matching IDs. Full rules replace their panels. Partial rules update chosen panels only.",
  replace: "Replacing a whole collection removes its other entries. Select individual panels or rules to keep unrelated IDs.",
  reset: "Reset the entire plugin configuration first. Omitted settings, panels, rules and profiles revert to defaults."
};
function preview(plugin: PropertyPanelsPlugin, text: string, render: () => void, restore = false): void {
  const source = parseSettings(text);
  const before = structuredClone(plugin.settings);
  const original = JSON.stringify(before);
  const initial = { selection: source.available, mode: (restore ? "reset" : "merge") as Mode, confirmed: false };
  new DraftModal(plugin.app, restore ? "Restore previous settings" : "Import preview", initial, (body, draft, redraw) => {
    const update = () => { draft.confirmed = false; redraw(); };
    if (!restore) {
      new Setting(body).setName("Import mode").addDropdown(d => d.addOptions(modes).setValue(draft.mode)
        .onChange(value => { draft.mode = value as Mode; update(); }));
      selectionEditor(body, source.settings, draft.selection, update, source.available);
    }
    new Setting(body).setName("Preview").setHeading();
    body.createEl("p", { text: explanations[draft.mode], cls: draft.mode === "reset" || draft.mode === "replace" ? "property-panels-caution" : "" });
    if (!hasSelection(draft.selection)) { body.createEl("p", { text: "Select items above." }); return; }
    const next = planImport(before, source, draft.selection, draft.mode);
    const lines = changes(before, next);
    if (source.partial.size && draft.mode !== "reset") body.createEl("p", { text: "This file includes partial rules. Matching rules keep their existing conditions and unselected panels." });
    const counts = body.createDiv({ cls: "property-panels-change-counts" });
    const added = lines.filter(line => line.startsWith("Add")).length;
    const removed = lines.filter(line => line.startsWith("Remove")).length;
    counts.createSpan({ text: added + " added", cls: "property-panels-add" });
    counts.createSpan({ text: (lines.length - added - removed) + " changed" });
    counts.createSpan({ text: removed + " removed", cls: removed ? "property-panels-remove" : "" });
    const summary = body.createDiv({ cls: "property-panels-transfer-preview" });
    if (!lines.length) summary.createEl("p", { text: "No changes. Choose overwrite to update matching items or defaults." });
    for (const line of lines) summary.createDiv({ text: line, cls: line.startsWith("Remove") ? "property-panels-remove" : line.startsWith("Add") ? "property-panels-add" : "" });
    for (const line of warnings(next, path => !!plugin.app.vault.getAbstractFileByPath(path))) {
      body.createDiv({ cls: "property-panels-caution", text: line });
    }
    if (lines.length) new Setting(body).setName("Apply these changes")
      .setDesc("Back up current settings in the plugin folder before importing. This replaces the previous backup.")
      .addToggle(t => t.setValue(draft.confirmed).onChange(value => { draft.confirmed = value; }));
  }, async draft => {
    if (!draft.confirmed) throw new Error("Review the preview and enable Apply these changes.");
    const next = planImport(before, source, draft.selection, draft.mode);
    await applyImport(plugin, original, next);
    new Notice(restore ? "Previous settings restored." : "Settings imported.");
    render();
  }, undefined, restore ? "Restore" : "Import").open();
}

export function renderTransfer(parent: HTMLElement, plugin: PropertyPanelsPlugin, render: () => void,
  folder: FolderSuggestAttacher, cleanup: () => void): void {
  const settings = plugin.settings;
  const profiles: Profiles = settings.exportProfiles ?? { items: [] };
  const active = defaultProfile(settings);
  const persist = async (next: Profiles) => {
    const old = settings.exportProfiles;
    settings.exportProfiles = next;
    try { await plugin.persistSettings(); }
    catch (error) {
      if (old) settings.exportProfiles = old;
      else delete settings.exportProfiles;
      throw error;
    }
    render();
  };
  const edit = (profile?: ExportProfile) => {
    const initial: ExportProfile = profile ?? { id: crypto.randomUUID(), name: "", selection: everything() };
    new DraftModal(plugin.app, profile ? "Edit profile" : "New profile", initial, (body, draft, redraw) => {
      new Setting(body).setName("Profile name").addText(t => t.setValue(draft.name).onChange(v => { draft.name = v; }));
      body.createEl("p", { text: "Selecting all includes future items. Individual selections are tracked by identifier. Each export uses the latest settings." });
      if (missingReferences(settings, draft.selection).length) body.createEl("p", {
        cls: "property-panels-caution", text: "Some selected items are missing. Clear the selection or select all items again."
      });
      selectionEditor(body, settings, draft.selection, redraw);
    }, async draft => {
      draft.name = draft.name.trim();
      if (!draft.name) throw new Error("Enter a profile name.");
      if (profiles.items.some(p => p.id !== draft.id && p.name.toLowerCase() === draft.name.toLowerCase())) throw new Error("Choose a unique profile name.");
      if (!hasSelection(draft.selection) || missingReferences(settings, draft.selection).length) throw new Error("Choose valid items to export.");
      const items = profile ? profiles.items.map(p => p.id === draft.id ? draft : p) : [...profiles.items, draft];
      await persist({ ...profiles, items });
    }).open();
  };
  const location = defaultDestination(plugin.app);
  const exportDialog = (profile?: ExportProfile) => {
    const initial = { selection: (profile ?? active)?.selection ?? everything(), destination: location };
    let host: SaveHost | undefined;
    new DraftModal(plugin.app, profile ? "Export · " + profile.name : "Export settings", initial, (body, draft, redraw) => {
      host = body.ownerDocument?.defaultView as unknown as SaveHost | undefined;
      renderDestination(body, draft.destination, redraw, folder);
      new Setting(body).setName("Output").setDesc("This location applies once. Paths and configured values may be private.")
        .addButton(b => b.setButtonText("Copy JSON").onClick(async () => {
          try { await copyText(plugin, body, exportText(settings, draft.selection)); } catch (error) { report(error); }
        }));
      selectionEditor(body, settings, draft.selection, redraw);
    }, draft => saveExport(plugin.app, exportText(settings, draft.selection), profile?.name ?? "Settings",
      draft.destination, host), cleanup, "Save JSON").open();
  };
  new Setting(parent).setName("Export").setHeading();
  new Setting(parent).setName("Default export profile").addDropdown(dropdown => {
    dropdown.addOption("", "Full backup");
    for (const profile of profiles.items) dropdown.addOption(profile.id, profile.name);
    dropdown.setValue(active?.id ?? "").onChange(id =>
      persist(id ? { ...profiles, defaultId: id } : { items: profiles.items }).catch(error => { report(error); render(); }));
  });
  new Setting(parent).setName("Export settings").setDesc("Quick export · " + (active?.name ?? "Full backup"))
    .addButton(b => b.setButtonText("Choose items").onClick(() => exportDialog()))
    .addButton(b => b.setButtonText("Quick export").setCta().onClick(() => quickExport(plugin).catch(report)));
  new Setting(parent).setName("Default export location").setDesc(destinationLabel(location))
    .addButton(b => b.setButtonText("Change location").onClick(() => {
      new DraftModal(plugin.app, "Default export location", location, (body, draft, redraw) => {
        body.createEl("p", { text: "Used by quick export and the command palette. Saved only for this vault on this device." });
        renderDestination(body, draft, redraw, folder);
      }, async draft => {
        rememberDestination(plugin.app, draft);
        render();
      }, cleanup).open();
    }));
  new Setting(parent).setName("Import and recovery").setHeading();
  new Setting(parent).setName("Import settings").setDesc("Use an export or schema 2 data.json. Review changes before applying.")
    .addButton(b => b.setButtonText("Import").onClick(() => pasteText(plugin, "Import settings", async value => {
      preview(plugin, value, render);
    }, true)));
  new Setting(parent).setName("Restore previous settings").setDesc("Review the backup made before the last import.")
    .addButton(b => b.setButtonText("Restore backup").onClick(async () => {
      try { preview(plugin, await readBackup(plugin), render, true); } catch (error) { report(error); }
    }));
  new Setting(parent).setName("Export profiles").setHeading()
    .addButton(b => b.setButtonText("New profile").onClick(() => edit()));
  if (!profiles.items.length) parent.createEl("p", { text: "Save a selection to reuse it for future exports." });
  profiles.items.forEach(profile => {
    const row = new Setting(parent).setName(profile.name).setDesc(profile.id === profiles.defaultId ? "Default for quick export" : "");
    row.settingEl.addClass("property-panels-profile-row");
    row.addButton(b => b.setButtonText("Export").onClick(() => exportDialog(profile)));
    actions(row, "Profile actions", () => [
      { label: "Edit", icon: "pencil", run: () => edit(profile) },
      { label: "Duplicate", icon: "copy", run: () => {
        const copy = structuredClone(profile);
        copy.id = crypto.randomUUID();
        copy.name += " copy";
        while (profiles.items.some(p => p.name === copy.name)) copy.name += " copy";
        return persist({ ...profiles, items: [...profiles.items, copy] });
      } },
      { label: "Delete", icon: "trash", divider: true, run: () => {
        new DraftModal(plugin.app, "Delete profile", {}, body => {
          body.createEl("p", { text: "Delete “" + profile.name + "”? Previously exported files will remain." });
        }, async () => {
          const next = { ...profiles, items: profiles.items.filter(p => p.id !== profile.id) };
          if (next.defaultId === profile.id) delete next.defaultId;
          await persist(next);
        }, undefined, "Delete").open();
      } }
    ]);
  });
}
