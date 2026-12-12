import type { PanelRule, RuleMatchContext } from "../types";

export const noteFields = { folder: "Folder", tag: "Tag", wikilink: "Wikilink", property: "Property", filename: "File name", path: "File path" };
export const optionFields = { value: "Value", label: "Label" };
export const modes = { all: "All conditions", any: "Any condition", none: "None of the conditions" };
const equality = { is: "Is", not: "Is not" };
const text = { ...equality, contains: "Contains", excludes: "Does not contain", starts: "Starts with", ends: "Ends with", oneOf: "Is any of", notOneOf: "Is none of", empty: "Is empty", filled: "Is not empty" };
const operators = { ...text, gt: "Greater than", lt: "Less than" };
export type Field = keyof typeof noteFields | keyof typeof optionFields;
export type Condition = { field: Field; op: keyof typeof operators; value: string; property?: string; recursive?: boolean };
export type Filters = { mode: keyof typeof modes; conditions: Condition[] };
export type Scope = "rule" | "folder" | "option";
type Target = Partial<RuleMatchContext> & { value?: string; label?: string };
export const fieldsFor = (scope: Scope) => scope === "rule" ? noteFields : scope === "option" ? optionFields : { ...noteFields, ...optionFields };
export const operatorsFor = (field: Field) => field === "folder" ? equality : field === "property" || field === "value" ? operators : text;
export const needsValue = (op: Condition["op"]) => op !== "empty" && op !== "filled";
const own = (obj: object, key: string) => Object.prototype.hasOwnProperty.call(obj, key);
const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export function readFilters(input: unknown, scope: Scope): Filters {
  const invalid: Filters = { mode: "all", conditions: [] };
  if (!record(input) || typeof input.mode !== "string" || !own(modes, input.mode) || !Array.isArray(input.conditions)) return invalid;
  const conditions: Condition[] = [];
  for (const row of input.conditions as unknown[]) {
    if (!record(row) || typeof row.field !== "string" || !own(fieldsFor(scope), row.field) ||
        typeof row.op !== "string" || !own(operatorsFor(row.field as Field), row.op) || typeof row.value !== "string") return invalid;
    conditions.push({ field: row.field as Field, op: row.op as Condition["op"], value: row.value,
      ...(typeof row.property === "string" ? { property: row.property } : {}),
      ...(row.field === "folder" ? { recursive: row.recursive !== false } : {}) });
  }
  return { mode: input.mode as Filters["mode"], conditions };
}
export function ruleFilters(rule: PanelRule): Filters {
  return rule.filters ?? { mode: "all", conditions: [{ field: rule.matchType, op: "is", value: rule.value, recursive: rule.matchMode === "folder-and-children" }] };
}
export function summary(rule: PanelRule): string {
  const { mode, conditions } = ruleFilters(rule);
  const first = conditions[0];
  if (!first || conditions.length > 1 || mode !== "all") return modes[mode] + " · " + conditions.length;
  const value = needsValue(first.op) ? first.value || (first.field === "folder" ? "/" : "") : "";
  return [first.property || first.field, operators[first.op], value].join(" ").trim();
}
const pathOf = (s: string) => s.trim().replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/|\/$/g, "");
const norm = (s: string, field: Field) => {
  const value = s.trim().toLowerCase();
  if (field === "tag") return value.replace(/^#+/, "");
  if (field === "wikilink" || (field === "property" && value.startsWith("[["))) {
    return (value.replace(/^\[\[|\]\]$/g, "").split("|")[0] ?? "").trim().replace(/\.md$/, "").replace(/^\/+/, "");
  }
  return value;
};
export function validFilters(group: Filters): boolean {
  return group.conditions.length > 0 && group.conditions.every(c => {
    if (c.field === "property" && !c.property?.trim()) return false;
    if (c.field === "folder" || !needsValue(c.op)) return true;
    if (c.op === "oneOf" || c.op === "notOneOf") return c.value.split(",").some(s => norm(s, c.field));
    return !!norm(c.value, c.field) && (!(c.op === "gt" || c.op === "lt") || Number.isFinite(Number(c.value)));
  });
}
function values(c: Condition, target: Target): string[] {
  switch (c.field) {
    case "property": {
      const key = c.property?.trim() ?? "";
      const raw = target.properties && own(target.properties, key) ? target.properties[key] : undefined;
      return (Array.isArray(raw) ? raw as unknown[] : [raw]).flatMap(v =>
        typeof v === "string" || typeof v === "boolean" || typeof v === "number" ? [String(v)] : []);
    }
    case "tag": return target.tags ?? [];
    case "wikilink": return target.links ?? [];
    case "filename": return [(target.path?.split("/").pop() ?? "").replace(/\.md$/i, "")];
    case "folder": return [];
    default: return [target[c.field] ?? ""];
  }
}
function inFolder(c: Condition, path: string): boolean {
  const folder = pathOf(path).split("/").slice(0, -1).join("/");
  const root = pathOf(c.value);
  return folder === root || (c.recursive !== false && (!root || folder.startsWith(root + "/")));
}
function check(c: Condition, target: Target): boolean {
  if (c.field === "folder") return inFolder(c, target.path ?? "") === (c.op === "is");
  const items = values(c, target).map(v => norm(v, c.field)).filter(Boolean);
  const q = norm(c.value, c.field);
  switch (c.op) {
    case "is": return items.includes(q);
    case "not": return !items.includes(q);
    case "contains": return items.some(s => s.includes(q));
    case "excludes": return !items.some(s => s.includes(q));
    case "starts": return items.some(s => s.startsWith(q));
    case "ends": return items.some(s => s.endsWith(q));
    case "empty": return !items.length;
    case "filled": return !!items.length;
    case "oneOf":
    case "notOneOf": return c.value.split(",").some(v => items.includes(norm(v, c.field))) === (c.op === "oneOf");
    case "gt": return items.some(s => Number.isFinite(Number(s)) && Number(s) > Number(q));
    case "lt": return items.some(s => Number.isFinite(Number(s)) && Number(s) < Number(q));
  }
}
export function matches(group: Filters, target: Target): boolean {
  if (!validFilters(group)) return false;
  if (group.mode === "all") return group.conditions.every(c => check(c, target));
  return group.conditions.some(c => check(c, target)) === (group.mode === "any");
}
export function specificity(group: Filters, path: string): number {
  if (group.mode === "none") return 0;
  return group.conditions.reduce((depth, c) => c.field === "folder" && c.op === "is" && inFolder(c, path)
    ? Math.max(depth, pathOf(c.value).split("/").filter(Boolean).length) : depth, 0);
}
