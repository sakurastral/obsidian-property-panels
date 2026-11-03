import { describe, expect, it } from "vitest";
import { imageOptions } from "../src/properties/image-options";
describe("Vault image suggestions", () => {
  it("filters images, retains distinguishing paths and generates wikilinks", () => {
    expect(imageOptions([{ name: "Cover.png", path: "A/Cover.png", extension: "png" }, { name: "Cover.png", path: "B/Cover.png", extension: "PNG" }, { name: "Note.md", path: "Note.md", extension: "md" }])).toEqual([{ label: "Cover.png", value: "[[A/Cover.png]]" }, { label: "Cover.png", value: "[[B/Cover.png]]" }]);
  });
});
