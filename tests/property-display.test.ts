import { describe, expect, it, vi } from "vitest";
import type { App } from "obsidian";
import { PropertyRepository } from "../src/properties/property-repository";

function fixture() {
  const renameFile = vi.fn(async () => undefined);
  const file = { path: "Books/Old.md", basename: "Old", extension: "md" };
  const cover = { path: "Assets/Cover.png", extension: "png" };
  const app = { metadataCache: { getFirstLinkpathDest: vi.fn((path: string) => path === "Cover.png" ? cover : null) }, vault: { getResourcePath: vi.fn(() => "app://local/Cover.png"), getAbstractFileByPath: vi.fn((path: string) => path === "Books/Existing.md" ? file : null) }, fileManager: { renameFile } };
  return { file, app, repository: new PropertyRepository(app as unknown as App, () => false), renameFile };
}
describe("image and file-title data access", () => {
  it("resolves wikilink images relative to the note", () => {
    const { file, app, repository } = fixture();
    expect(repository.imageSource(file as Parameters<PropertyRepository["imageSource"]>[0], "[[Cover.png|200]]")).toBe("app://local/Cover.png");
    expect(app.metadataCache.getFirstLinkpathDest).toHaveBeenCalledWith("Cover.png", file.path);
  });
  it("does not render unsupported or missing image sources", () => {
    const { file, repository } = fixture();
    expect(repository.imageSource(file as Parameters<PropertyRepository["imageSource"]>[0], "Missing.png")).toBeUndefined();
    expect(repository.imageSource(file as Parameters<PropertyRepository["imageSource"]>[0], "https://example.com/image.png")).toBeUndefined();
    expect(repository.imageSource(file as Parameters<PropertyRepository["imageSource"]>[0], null)).toBeUndefined();
  });
  it("renames through FileManager and avoids duplicate paths", async () => {
    const { file, renameFile, repository } = fixture();
    await repository.rename(file as Parameters<PropertyRepository["rename"]>[0], "New");
    expect(renameFile).toHaveBeenCalledWith(file, "Books/New.md");
    await expect(repository.rename(file as Parameters<PropertyRepository["rename"]>[0], "Existing")).rejects.toThrow("already exists");
    await expect(repository.rename(file as Parameters<PropertyRepository["rename"]>[0], "../Unsafe")).rejects.toThrow("valid file name");
    expect(renameFile).toHaveBeenCalledTimes(1);
  });
  it("does not rename when unchanged", async () => {
    const { file, renameFile, repository } = fixture();
    await repository.rename(file as Parameters<PropertyRepository["rename"]>[0], "Old"); expect(renameFile).not.toHaveBeenCalled();
  });
});
