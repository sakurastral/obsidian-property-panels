import type { FieldDefaults } from "../types";
/** Read only the two former behavioral settings; theme colors stay owned by Style Settings. */
export function migrateStyleDefaults(data: unknown): Partial<FieldDefaults> {
  if (!data || typeof data !== "object") return {};
  const record = data as Record<string, unknown>;
  const settings = record.settings && typeof record.settings === "object" ? record.settings as Record<string, unknown> : record;
  return {
    ...(settings["property-panels@@property-panels-multiselect-layout"] === "property-panels-multiselect-nowrap" ? { multiSelectLayout: "single-line" as const } : {}),
    ...(settings["property-panels@@property-panels-field-input-style"] === "property-panels-input-borderless" ? { inputStyle: "borderless" as const } : {})
  };
}
