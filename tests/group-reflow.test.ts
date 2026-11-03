import { describe, expect, it } from "vitest";
import { createGroup, visibleContent, groupColumns, normalizeContent } from "../src/layout/content-tree";
import { normalizeSettings } from "../src/settings/settings-normalizer";
import { createField } from "../src/settings/defaults";
import type { ContentGroup } from "../src/types";
const group = (): ContentGroup => ({ ...createGroup(), weights: [2, 3], fixedWidths: [200, 0], children: [{ kind: "field", fieldId: "cover" }, { kind: "field", fieldId: "title" }] });
describe("group layout and migration", () => {
  it("gives new groups one column and retains legacy full-row groups", () => {
    expect(createGroup().columnSpan).toBe(1);
    const old = group(); delete old.columnSpan;
    const result = normalizeContent([old], [createField("cover"), createField("title")]);
    expect(result[0]).toMatchObject({ columnSpan: "full" });
  });
  it("persists explicit group spans and clamps invalid spans", () => {
    const settings = normalizeSettings({ defaultConfig: { panels: [{ content: [{ ...group(), columnSpan: 2 }], fields: [] }] } });
    expect(settings.defaultConfig.panels[0]!.content![0]).toMatchObject({ columnSpan: 2 });
    expect(normalizeContent([{ ...group(), columnSpan: 99 }], [])[0]).toMatchObject({ columnSpan: 12 });
    expect(normalizeSettings(settings)).toEqual(settings);
  });
  it("removes hidden tracks while retaining the visible child's proportional sizing", () => {
    const original = group();
    const visible = visibleContent([original], new Set(["title"]))[0] as ContentGroup;
    expect(visible.children).toEqual([{ kind: "field", fieldId: "title" }]);
    expect(visible.weights).toEqual([3]);
    expect(visible.fixedWidths).toEqual([0]);
    expect(groupColumns(visible)).toBe("minmax(0, 1fr)");
    expect(original.children).toHaveLength(2);
  });
  it("expands a sole surviving child even when it had a fixed width", () => {
    const visible = visibleContent([group()], new Set(["cover"]))[0] as ContentGroup;
    expect(groupColumns(visible)).toBe("minmax(0, 1fr)");
  });
  it("prunes empty nested groups and recalculates the surviving parent's track", () => {
    const parent = { ...group(), children: [group(), { kind: "field" as const, fieldId: "other" }] };
    const result = visibleContent([parent], new Set(["other"]))[0] as ContentGroup;
    expect(result.children).toEqual([{ kind: "field", fieldId: "other" }]);
    expect(groupColumns(result)).toBe("minmax(0, 1fr)");
    expect(visibleContent([parent], new Set())).toEqual([]);
  });
  it("retains visible empty-value fields when their display preference allows them", () => {
    // Visibility is decided by the existing field filter; group layout must not reinterpret values.
    expect((visibleContent([group()], new Set(["cover", "title"]))[0] as ContentGroup).children).toHaveLength(2);
  });
});
