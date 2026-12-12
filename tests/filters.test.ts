import { describe, it, expect } from "vitest";
import { matches, readFilters, ruleFilters, specificity, type Filters } from "../src/filters/filters";
import { ConfigResolver, matchesRule } from "../src/config/config-resolver";
import { normalizeSettings } from "../src/settings/settings-normalizer";
import { choices } from "../src/components/search-select";

const note = { path: "Knowledge/Sources/Test.md", tags: ["#Active"], links: ["Course.md"], properties: { hours: 8, archived: false, topics: ["[[AI|AI course]]", "Web"] } };
const filters: Filters = { mode: "all", conditions: [
  { field: "folder", op: "is", value: "Knowledge", recursive: true },
  { field: "property", property: "topics", op: "is", value: "AI" },
  { field: "tag", op: "is", value: "active" }
] };
describe("filters and single selection", () => {
  it("checks all, any and none with list properties and path boundaries", () => {
    expect(matches(filters, note)).toBe(true);
    const other = { ...note, path: "Knowledge2/Test.md" };
    expect(matches(filters, other)).toBe(false);
    expect(matches({ ...filters, mode: "any" }, other)).toBe(true);
    expect(matches({ ...filters, mode: "none" }, other)).toBe(false);
    expect(matches({ ...filters, mode: "none" }, { path: "A.md" })).toBe(true);
    expect(specificity(filters, other.path)).toBe(0);
    expect(specificity(filters, note.path)).toBe(1);
  });
  it("handles numeric, false, missing, negative list and link comparisons", () => {
    expect(matches({ mode: "all", conditions: [
      { field: "property", property: "hours", op: "gt", value: "6" },
      { field: "property", property: "archived", op: "is", value: "false" },
      { field: "property", property: "topics", op: "notOneOf", value: "Math, Life" },
      { field: "property", property: "missing", op: "empty", value: "" },
      { field: "wikilink", op: "is", value: "[[Course|Alias]]" },
      { field: "filename", op: "starts", value: "te" }
    ] }, note)).toBe(true);
  });
  it("fails closed on invalid filters even under none", () => {
    expect(matches(readFilters({ mode: "none", conditions: [{ field: "unsupported" }] }, "rule"), note)).toBe(false);
    expect(matches(readFilters(filters, "option"), note)).toBe(false);
    expect(matches({ mode: "none", conditions: [{ field: "tag", op: "is", value: "" }] }, note)).toBe(false);
  });
  it("retains the old folder, tag and link behavior when opening a rule", () => {
    for (const rule of normalizeSettings({ rules: [{ path: "Knowledge" }, { matchType: "tag", value: "#Active" }, { matchType: "wikilink", value: "[[Course]]" }] }).rules) {
      expect(matchesRule(note, rule)).toBe(true);
      expect(matches(ruleFilters(rule), note)).toBe(true);
    }
  });
  it("updates a resolved layout when only a property changes", () => {
    const settings = normalizeSettings({ defaultConfig: { layout: { columns: 1 } }, rules: [{ filters, config: { layout: { columns: 3 } } }] });
    const resolver = new ConfigResolver(settings);
    expect(resolver.resolveContext(note).layout.columns).toBe(3);
    expect(resolver.resolveContext({ ...note, properties: {} }).layout.columns).toBe(1);
  });
  it("keeps legacy single selects strict and persists opt-in settings", () => {
    const fields = normalizeSettings({ defaultConfig: { panels: [{ fields: [
      { type: "select", allowCustom: true },
      { type: "select", selectCustom: true, searchable: true, optionSource: { type: "folder", filters } }
    ] }] } }).defaultConfig.panels[0]!.fields;
    expect(fields[0]?.selectCustom).toBeUndefined();
    expect(fields[1]).toMatchObject({ selectCustom: true, searchable: true, optionSource: { filters } });
  });
  it("preserves linked values on exact label matches and trims custom input", () => {
    const items = [{ label: "AI", value: "[[AI]]" }];
    expect(choices(items, "ai", "", true)).toEqual(items);
    expect(choices(items, " Other ", "", true)[0]?.value).toBe("Other");
    expect(choices(items, "Other", "", false)).toEqual([]);
    expect(choices([], "", "Hidden", false)[0]?.value).toBe("");
  });
});
