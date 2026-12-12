import { expect, it, vi } from "vitest";
import type { App, TFile } from "obsidian";
import { OptionService } from "../src/options/option-service";
import type { OptionSourceConfig } from "../src/types";

vi.mock("obsidian", () => ({ normalizePath: (path: string) => path, getAllTags: () => [], TFile: class {} }));

it("filters folder metadata before removing duplicate basenames and reloads on change", async () => {
  const files = ["A", "B"].map(dir => ({ path: dir + "/Course.md", basename: "Course" }));
  let active = "B";
  const app = {
    vault: { getMarkdownFiles: () => files },
    metadataCache: { getFileCache: (file: TFile) => ({ frontmatter: { label: file.path, active: file.path.startsWith(active) } }) }
  } as unknown as App;
  const service = new OptionService(app);
  const source: OptionSourceConfig = { type: "folder", path: "", value: "basename", labelProperty: "label",
    recursive: true, sort: true, wikilink: false,
    filters: { mode: "all", conditions: [{ field: "property", property: "active", op: "is", value: "true" }] } };
  const context = { file: {} as TFile };
  expect(await service.load(source, context)).toEqual([{ value: "Course", label: "B/Course.md" }]);
  active = "A";
  service.invalidatePath("A/Course.md");
  expect(service.revision(source)).toBe(1);
  expect(await service.load(source, context)).toEqual([{ value: "Course", label: "A/Course.md" }]);
});

it("uses labels and values for non-folder sources without modifying the underlying options", async () => {
  const service = new OptionService({} as App);
  const options = [{ label: "Alpha", value: "1" }, { label: "Beta", value: "2" }];
  expect(await service.load({ type: "static", options, filters: { mode: "any", conditions: [
    { field: "label", op: "ends", value: "ta" }, { field: "value", op: "gt", value: "3" }
  ] } }, { file: {} as TFile })).toEqual([options[1]]);
  expect(options).toHaveLength(2);
});
