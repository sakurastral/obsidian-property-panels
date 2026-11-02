import type { FieldDefaults, PropertyFieldConfig } from "../types";
export const FIELD_DEFAULTS: FieldDefaults = { multiSelectLayout: "wrap", multiSelectEntry: "button", longText: "wrap", inputStyle: "theme" };
export function effectiveField(field: PropertyFieldConfig, defaults: FieldDefaults = FIELD_DEFAULTS): PropertyFieldConfig {
  return { ...field,
    longText: field.longText === "inherit" ? defaults.longText : field.longText,
    multiSelectLayout: !field.multiSelectLayout || field.multiSelectLayout === "inherit" ? defaults.multiSelectLayout : field.multiSelectLayout,
    multiSelectEntry: !field.multiSelectEntry || field.multiSelectEntry === "inherit" ? defaults.multiSelectEntry : field.multiSelectEntry,
    inputStyle: !field.inputStyle || field.inputStyle === "inherit" ? defaults.inputStyle : field.inputStyle
  };
}
export function renamePath(path: string, name: string): string {
  if (!name.trim() || name !== name.trim() || /[\\/:*?"<>|]/.test(name) || Array.from(name).some(char => char.charCodeAt(0) < 32) || /[. ]$/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) throw new Error("Enter a valid file name without an extension or folder path.");
  const parent = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
  return `${parent}${name}.md`;
}
