import type { PanelRule, RuleMatchContext } from "../types";

export const noteFields = { folder: "Folder", tag: "Tag", wikilink: "Wikilink", property: "Property", filename: "File name", path: "File path" };
export const optionFields = { value: "Value", label: "Label" };
export const modes = { all: "All conditions", any: "Any condition", none: "None of the conditions" };
const equality = { is: "Is", not: "Is not" };
const text = { ...equality, contains: "Contains", excludes: "Does not contain", starts: "Starts with", ends: "Ends with", oneOf: "Is any of", notOneOf: "Is none of", empty: "Is empty", filled: "Is not empty" };
const operators = { ...text, gt: "Greater than", lt: "Less than" };
export type Field = keyof typeof noteFields | keyof typeof optionFields;
export type Condition = { field: Field; op: keyof typeof operators; value: string; property?: string; currentProperty?: string; recursive?: boolean };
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
    if (row.currentProperty !== undefined && (scope === "rule" || typeof row.currentProperty !== "string" ||
        !needsValue(row.op as Condition["op"]))) return invalid;
    conditions.push({ field: row.field as Field, op: row.op as Condition["op"], value: row.value,
      ...(typeof row.currentProperty === "string" ? { currentProperty: row.currentProperty.trim() } : {}),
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
    if (c.currentProperty !== undefined) return needsValue(c.op) && !!c.currentProperty.trim();
    if (c.field === "folder" || !needsValue(c.op)) return true;
    if (c.op === "oneOf" || c.op === "notOneOf") return c.value.split(",").some(s => norm(s, c.field));
    return !!norm(c.value, c.field) && (!(c.op === "gt" || c.op === "lt") || Number.isFinite(Number(c.value)));
  });
}
export function propertyValues(properties: Record<string, unknown> | undefined, name: string): string[] {
  const key = name.trim();
  const raw = properties && own(properties, key) ? properties[key] : undefined;
  const entries: unknown[] = Array.isArray(raw) ? raw : [raw];
  return entries.flatMap(v => typeof v === "string" || typeof v === "boolean" || typeof v === "number" ? [String(v).trim()] : []).filter(Boolean);
}

function values(c: Condition, target: Target): string[] {
  switch (c.field) {
    case "property": return propertyValues(target.properties, c.property ?? "");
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
type Predicate = (target: Target) => boolean;
type ResolveLink = (link: string, from: string) => string | undefined;
export interface FilterContext {
  path: string;
  properties: Record<string, unknown>;
  resolveLink?: ResolveLink;
}

// Resolve equality between two links in their respective source notes.
// Plain text stays comparable with a wikilink by its unaliased target.
function linkPath(raw: string, from: string, resolve?: ResolveLink): string | undefined {
  if (!resolve || !raw.startsWith("[[") || !raw.endsWith("]]")) return undefined;
  const link = raw.slice(2, -2).split(/[|#]/, 1)[0]?.trim();
  return link ? resolve(link, from) : undefined;
}

function prepareCondition(c: Condition, context?: FilterContext): Predicate | undefined {
  const dynamic = c.currentProperty !== undefined;
  const equalityOp = c.op === "is" || c.op === "not" || c.op === "oneOf" || c.op === "notOneOf";
  const negative = c.op === "not" || c.op === "notOneOf" || c.op === "excludes";
  // Only literal multi-value inputs use commas as delimiters.
  const raw = c.currentProperty !== undefined ? propertyValues(context?.properties, c.currentProperty)
    : c.op === "oneOf" || c.op === "notOneOf" ? c.value.split(",") : [c.value];
  if (c.field === "folder") {
    if (!raw.length) return undefined;
    return target => raw.some(value => inFolder({ ...c, value }, target.path ?? "")) !== negative;
  }
  const normalize = (s: string) => norm(s, dynamic && s.trim().startsWith("[[") ? "wikilink" : c.field);
  const queries = raw.map(value => ({
    text: normalize(value),
    path: dynamic && equalityOp && context ? linkPath(value, context.path, context.resolveLink) : undefined
  })).filter(q => q.text && (!(c.op === "gt" || c.op === "lt") || Number.isFinite(Number(q.text))));
  if (needsValue(c.op) && !queries.length) return undefined;
  return target => {
    const items = values(c, target);
    if (!needsValue(c.op)) return items.some(s => !!normalize(s)) === (c.op === "filled");
    const hit = items.some(value => {
      const text = normalize(value);
      if (!text) return false;
      const path = dynamic && equalityOp && context ? linkPath(value, target.path ?? context.path, context.resolveLink) : undefined;
      return queries.some(q => {
        switch (c.op) {
          case "is": case "not": case "oneOf": case "notOneOf":
            return path && q.path ? path === q.path : text === q.text;
          case "contains": case "excludes": return text.includes(q.text);
          case "starts": return text.startsWith(q.text);
          case "ends": return text.endsWith(q.text);
          case "gt": return Number.isFinite(Number(text)) && Number(text) > Number(q.text);
          case "lt": return Number.isFinite(Number(text)) && Number(text) < Number(q.text);
          default: return false;
        }
      });
    });
    return hit !== negative;
  };
}

export function prepareFilters(group: Filters, context?: FilterContext): Predicate {
  if (!validFilters(group)) return () => false;
  const checks = group.conditions.map(c => prepareCondition(c, context));
  // A missing parent cannot turn a negative filter into an unrestricted list.
  if (group.mode !== "any" && checks.includes(undefined)) return () => false;
  if (group.mode === "all") return target => checks.every(check => check?.(target));
  return target => checks.some(check => check?.(target)) === (group.mode === "any");
}

export function matches(group: Filters, target: Target): boolean {
  return prepareFilters(group)(target);
}
export function specificity(group: Filters, path: string): number {
  if (group.mode === "none") return 0;
  return group.conditions.reduce((depth, c) => c.field === "folder" && c.op === "is" && inFolder(c, path)
    ? Math.max(depth, pathOf(c.value).split("/").filter(Boolean).length) : depth, 0);
}
