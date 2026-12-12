import { expect, it, vi } from "vitest";
import { type App, TFile } from "obsidian";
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
  const context = { file: new TFile() };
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
  ] } }, { file: new TFile() })).toEqual([options[1]]);
  expect(options).toHaveLength(2);
});

it("shares one folder scan while isolating two notes and reacting to edits and clears", async () => {
  const a = Object.assign(new TFile(), { path: "Notes/A.md" });
  const b = Object.assign(new TFile(), { path: "Notes/B.md" });
  const notes: Record<string, Record<string, unknown>> = {
    "Notes/A.md": { categories: ["[[Area/Dev|開發]]"], sub: "[[Python]]" },
    "Notes/B.md": { categories: "[[Design]]" },
    "Options/Python.md": { parent: ["[[Dev]]", "[[Science]]"], status: "Active" },
    "Options/Typography.md": { parent: "[[Design]]", status: "Active" },
    "Options/Old.md": { parent: "[[Design]]", status: "Archived" }
  };
  let scans = 0;
  const service = new OptionService({
    vault: { getMarkdownFiles: () => {
      scans++;
      return ["Python", "Typography", "Old"].map(basename => ({ basename, path: "Options/" + basename + ".md" }));
    } },
    metadataCache: {
      getFileCache: (file: TFile) => ({ frontmatter: notes[file.path] }),
      getFirstLinkpathDest: (link: string) => ({ path: (link === "Dev" ? "Area/Dev" : link) + ".md" })
    }
  } as unknown as App);
  const source: OptionSourceConfig = { type: "folder", path: "Options", recursive: true, sort: true,
    value: "basename", wikilink: true, filters: { mode: "all", conditions: [
      { field: "property", property: "parent", op: "is", currentProperty: "categories", value: "" },
      { field: "property", property: "status", op: "is", value: "Active" }
    ] } };
  const load = async (file: TFile) => (await service.load(source, { file })).map(item => item.value);
  expect(await Promise.all([load(a), load(b)])).toEqual([["[[Python]]"], ["[[Typography]]"]]);
  const key = service.dependencyKey(source, a);
  const props = notes[a.path]!;
  props.title = "Updated";
  expect(service.dependencyKey(source, a)).toBe(key);
  props.categories = ["[[Design]]", "[[Science]]"];
  expect(service.dependencyKey(source, a)).not.toBe(key);
  expect(await load(a)).toEqual(["[[Python]]", "[[Typography]]"]);
  props.categories = [];
  expect(await load(a)).toEqual([]);
  expect(await load(b)).toEqual(["[[Typography]]"]);
  expect(props.sub).toBe("[[Python]]");
  expect(scans).toBe(1);
  expect(service.getCacheSize()).toBe(1);
  notes["Options/Old.md"]!.status = "Active";
  service.invalidatePath("Options/Old.md");
  expect(await load(b)).toEqual(["[[Old]]", "[[Typography]]"]);
  expect(scans).toBe(2);
});

it("filters static values from the current note without treating a comma as a delimiter", async () => {
  const properties = { selected: ["A,B", "D"] };
  const service = new OptionService({ metadataCache: { getFileCache: () => ({ frontmatter: properties }) } } as unknown as App);
  const source: OptionSourceConfig = { type: "static", options: ["A", "B", "A,B", "D"].map(value => ({ label: value, value })),
    filters: { mode: "all", conditions: [{ field: "value", op: "oneOf", currentProperty: "selected", value: "" }] } };
  const result = await service.load(source, { file: Object.assign(new TFile(), { path: "A.md" }) });
  expect(result.map(x => x.value)).toEqual(["A,B", "D"]);
});

it("shares file-property and markdown reads across parent edits", async () => {
  const optionsFile = Object.assign(new TFile(), { path: "Options.md" });
  const note = Object.assign(new TFile(), { path: "Note.md" });
  let category = "A";
  let reads = 0;
  const service = new OptionService({
    vault: {
      getAbstractFileByPath: () => optionsFile,
      cachedRead: async () => { reads++; return "## Items\n- A one\n- B two"; }
    },
    metadataCache: {
      getFileCache: (file: TFile) => ({ frontmatter: file === note ? { category } : { items: ["A one", "B two"] } })
    }
  } as unknown as App);
  const sources: OptionSourceConfig[] = [
    { type: "file-property", path: optionsFile.path, property: "items" },
    { type: "markdown-list", path: optionsFile.path, heading: "Items" }
  ];
  for (const source of sources) {
    source.filters = { mode: "all", conditions: [{ field: "label", op: "starts", currentProperty: "category", value: "" }] };
    category = "A";
    expect(await service.load(source, { file: note })).toEqual([{ label: "A one", value: "A one" }]);
    category = "B";
    expect(await service.load(source, { file: note })).toEqual([{ label: "B two", value: "B two" }]);
  }
  expect(reads).toBe(1);
});
