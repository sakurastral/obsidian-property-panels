import { describe, expect, it } from "vitest";
import { normalizeSettings } from "../src/settings/settings-normalizer";
import { createField } from "../src/settings/defaults";
import { clonePanel, createPanel } from "../src/settings/editor-utils";
import { createGroup, groupColumns, normalizeContent, contentFieldIds, panelContent } from "../src/layout/content-tree";
import { effectiveField, renamePath } from "../src/components/field-display";
import { migrateStyleDefaults } from "../src/settings/style-migration";
import { ConfigResolver } from "../src/config/config-resolver";

const field = (id: string) => ({ ...createField(id, "text"), id });
describe("1.2 field defaults and migration", () => {
  it("retains old explicit long-value modes and creates inheriting fields", () => {
    const result = normalizeSettings({ defaultConfig: { panels: [{ fields: [{ id: "old", longText: "truncate" }] }] } });
    expect(result.defaultConfig.panels[0]!.fields[0]!.longText).toBe("truncate");
    expect(createField().longText).toBe("inherit");
  });
  it("applies defaults only to inheriting fields", () => {
    const defaults = { multiSelectLayout: "single-line" as const, multiSelectEntry: "button" as const, longText: "scroll" as const, inputStyle: "borderless" as const };
    expect(effectiveField(field("x"), defaults)).toMatchObject({ multiSelectLayout: "single-line", longText: "scroll", inputStyle: "borderless" });
    expect(effectiveField({ ...field("x"), multiSelectLayout: "wrap", longText: "truncate", inputStyle: "theme" }, defaults)).toMatchObject({ multiSelectLayout: "wrap", longText: "truncate", inputStyle: "theme" });
  });
  it("migrates the two old Style Settings behavioral choices", () => {
    expect(migrateStyleDefaults({ "property-panels@@property-panels-multiselect-layout": "property-panels-multiselect-nowrap", "property-panels@@property-panels-field-input-style": "property-panels-input-borderless" })).toEqual({ multiSelectLayout: "single-line", inputStyle: "borderless" });
    expect(migrateStyleDefaults(null)).toEqual({});
  });
  it("round-trips image, title, groups and defaults", () => {
    const result = normalizeSettings({ fieldDefaults: { longText: "scroll" }, defaultConfig: { panels: [{ fields: [{ id: "cover", type: "image", image: { fit: "cover", height: 0 } }, { id: "title", type: "title", title: { source: "filename", level: 2 } }], content: [{ ...createGroup(), children: [{ kind: "field", fieldId: "cover" }, { kind: "field", fieldId: "title" }] }] }] } });
    expect(normalizeSettings(result)).toEqual(result);
    expect(result.defaultConfig.panels[0]!.fields[0]!.image).toEqual({ fit: "cover", height: 0 });
    expect(result.defaultConfig.panels[0]!.fields[1]!.title).toEqual({ source: "filename", level: 2 });
  });
});
describe("nested content layout", () => {
  it("retains flat legacy panels", () => { const panel = { ...createPanel(), fields: [field("a"), field("b")] }; expect(contentFieldIds(panelContent(panel))).toEqual(["a", "b"]); expect(panel.content).toBeUndefined(); });
  it("supports both reference arrangements without a spanning row count", () => {
    const info = { ...createGroup(), direction: "vertical" as const, children: [{ kind: "field" as const, fieldId: "a" }, { kind: "field" as const, fieldId: "b" }] };
    const main = { ...createGroup(), weights: [2, 3], children: [{ kind: "field" as const, fieldId: "cover" }, info] };
    expect(groupColumns(main)).toBe("minmax(0, 2fr) minmax(0, 3fr)");
    expect(contentFieldIds([{ kind: "field", fieldId: "title" }, main])).toEqual(["title", "cover", "a", "b"]);
    expect(contentFieldIds([main, { ...createGroup(), children: [{ kind: "field", fieldId: "c" }, { kind: "field", fieldId: "d" }] }])).toEqual(["cover", "a", "b", "c", "d"]);
  });
  it("drops duplicates and dangling references while preserving unplaced fields", () => {
    const result = normalizeContent([{ kind: "field", fieldId: "a" }, { kind: "field", fieldId: "a" }, { kind: "field", fieldId: "missing" }], [field("a"), field("b")]);
    expect(contentFieldIds(result)).toEqual(["a", "b"]);
  });
  it("limits imported nesting and keeps the field", () => {
    let node = { kind: "field", fieldId: "a" } as import("../src/types").ContentNode;
    for (let index = 0; index < 30; index++) node = { ...createGroup(), children: [node] };
    expect(contentFieldIds(normalizeContent([node], [field("a")]))).toEqual(["a"]);
  });
  it("duplicates group and field identities together", () => {
    const panel = { ...createPanel(), fields: [field("a")], content: [{ ...createGroup(), children: [{ kind: "field" as const, fieldId: "a" }] }] };
    const copy = clonePanel(panel);
    expect(copy.fields[0]!.id).not.toBe("a");
    expect(contentFieldIds(copy.content!)).toEqual([copy.fields[0]!.id]);
    expect(copy.content![0]).not.toMatchObject({ id: panel.content[0]!.id });
  });
});
describe("panel order after rules", () => {
  it("interleaves matching rule panels and keeps unranked panels stable", () => {
    const a = { ...createPanel("A"), id: "a" }, b = { ...createPanel("B"), id: "b" }, c = { ...createPanel("C"), id: "c" };
    const settings = normalizeSettings({ defaultConfig: { panels: [a, b] }, rules: [{ matchType: "tag", value: "book", config: { panels: [c] } }], panelOrder: { "after-properties": ["c", "a"] } });
    const resolver = new ConfigResolver(settings);
    expect(resolver.resolveContext({ path: "Book.md", tags: ["book"], links: [] }).panels.map(p => p.id)).toEqual(["c", "a", "b"]);
    expect(resolver.resolve("Other.md").panels.map(p => p.id)).toEqual(["a", "b"]);
  });
  it("applies replace semantics before ordering", () => {
    const settings = normalizeSettings({ defaultConfig: { panels: [{ id: "a" }] }, rules: [{ matchType: "tag", value: "x", inheritance: "replace", config: { panels: [{ id: "b" }] } }], panelOrder: { "after-properties": ["a", "b"] } });
    expect(new ConfigResolver(settings).resolveContext({ path: "n.md", tags: ["x"], links: [] }).panels.map(p => p.id)).toEqual(["b"]);
  });
});
describe("filename title validation", () => {
  it("keeps the note folder and Markdown extension", () => { expect(renamePath("Books/Old.md", "New title")).toBe("Books/New title.md"); });
  it.each(["", "../Other", "a/b", "a\\b", "CON", "bad?", "Trailing.", " leading", "a\u0001b"])("rejects unsafe names: %j", name => { expect(() => renamePath("n.md", name)).toThrow(); });
});
