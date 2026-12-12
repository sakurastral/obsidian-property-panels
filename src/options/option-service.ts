import { prepareFilters, propertyValues, type FilterContext } from "../filters/filters";
import { getAllTags, normalizePath, TFile, type App } from "obsidian";
import type { OptionContext, OptionItem, OptionSourceConfig } from "../types";
import { fileBelongsToFolder, optionSourceDependsOnPath, optionSourceKey } from "./option-dependency";
import { folderOptionValue } from "./folder-option-value";

// The cache may contain candidates from multiple folders with the same basename.
// Keep the file until filtering is complete, then return only public option data.
type Candidate = OptionItem & { file?: TFile };
const dynamic = (source: OptionSourceConfig) => source.filters?.conditions.some(c => c.currentProperty !== undefined);

const unique = (items: OptionItem[]): OptionItem[] => {
  const seen = new Set<string>();
  return items.filter((item) => item.value !== "" && !seen.has(item.value) && seen.add(item.value));
};

export class OptionService {
  private readonly cache = new Map<string, { time: number; items: Candidate[]; source: OptionSourceConfig }>();
  constructor(private readonly app: App) {}
  private readonly pending = new Map<string, { source: OptionSourceConfig; result: Promise<Candidate[]> }>();
  private readonly revisions = new Map<string, number>();
  revision(source: OptionSourceConfig | undefined): number {
    return this.revisions.get(optionSourceKey(source)) ?? 0;
  }
  clear(): void { this.cache.clear(); this.pending.clear(); this.revisions.clear(); }
  getCacheSize(): number { return this.cache.size; }

  invalidatePath(path: string): void {
    for (const [key, cached] of [...this.cache, ...this.pending]) {
      if (optionSourceDependsOnPath(cached.source, path)) {
        this.cache.delete(key);
        this.pending.delete(key);
        this.revisions.set(key, (this.revisions.get(key) ?? 0) + 1);
      }
    }
  }

  /** Depend only on properties used by this field, even with two notes open. */
  dependencyKey(source: OptionSourceConfig | undefined, file: TFile): string {
    if (!source?.filters || !dynamic(source)) return "";
    const properties = this.app.metadataCache.getFileCache(file)?.frontmatter;
    return JSON.stringify([file.path, ...source.filters.conditions.flatMap(c =>
      c.currentProperty === undefined ? [] : [propertyValues(properties, c.currentProperty)])]);
  }

  async load(source: OptionSourceConfig | undefined, context: OptionContext): Promise<OptionItem[]> {
    if (!source) return [];
    const candidates = await this.candidates(source);
    if (!dynamic(source)) return candidates;
    const cache = this.app.metadataCache;
    return this.filter(source, candidates, {
      path: context.file.path,
      properties: cache.getFileCache(context.file)?.frontmatter ?? {},
      resolveLink: (link, from) => cache.getFirstLinkpathDest(link, from)?.path
    });
  }

  private async candidates(source: OptionSourceConfig): Promise<Candidate[]> {
    const key = optionSourceKey(source);
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.time < 30_000) return cached.items;
    const existing = this.pending.get(key);
    if (existing) return existing.result;
    this.cache.delete(key);
    const result = this.loadUncached(source).then(items =>
      dynamic(source) ? items : this.filter(source, items));
    this.pending.set(key, { source: structuredClone(source), result });
    try {
      const items = await result;
      if (this.pending.get(key)?.result === result) this.cache.set(key, { time: Date.now(), items, source: structuredClone(source) });
      return items;
    } finally {
      if (this.pending.get(key)?.result === result) this.pending.delete(key);
    }
  }

  private filter(source: OptionSourceConfig, candidates: Candidate[], context?: FilterContext): OptionItem[] {
    const filters = source.filters;
    const accept = filters && prepareFilters(filters, context);
    const needTags = filters?.conditions.some(c => c.field === "tag");
    const needLinks = filters?.conditions.some(c => c.field === "wikilink");
    const needProperties = filters?.conditions.some(c => c.field === "property");
    const items: OptionItem[] = [];
    for (const { file, ...item } of candidates) {
      if (accept) {
        const cache = file && (needTags || needLinks || needProperties) ? this.app.metadataCache.getFileCache(file) : undefined;
        const target = file ? {
          ...item, path: file.path, properties: cache?.frontmatter ?? {},
          tags: needTags && cache ? getAllTags(cache) ?? [] : [],
          links: needLinks ? [...(cache?.links ?? []), ...(cache?.frontmatterLinks ?? [])].map(link => link.link) : []
        } : source.type === "markdown-list" || source.type === "file-property" ? { ...item, path: source.path } : item;
        if (!accept(target)) continue;
      }
      items.push(item);
    }
    if (source.type === "folder" && source.sort) items.sort((a, b) => a.label.localeCompare(b.label));
    return unique(items);
  }

  private async loadUncached(source: OptionSourceConfig): Promise<Candidate[]> {
    if (source.type === "static") return source.options;
    if (source.type === "folder") {
      const excluded = new Set((source.exclude ?? []).map((path) => normalizePath(path)));
      const files = this.app.vault.getMarkdownFiles()
        .filter((file) => fileBelongsToFolder(file.path, source.path, source.recursive) && !excluded.has(normalizePath(file.path)));
      return files.map(file => {
        const frontmatter: unknown = source.labelProperty ? this.app.metadataCache.getFileCache(file)?.frontmatter : undefined;
        const labelValue = source.labelProperty && isRecord(frontmatter) ? frontmatter[source.labelProperty] : undefined;
        return {
          file,
          value: folderOptionValue(file.path, file.basename, source.value, source.wikilink),
          label: optionText(labelValue) ?? file.basename
        };
      });
    }
    const abstract = this.app.vault.getAbstractFileByPath(normalizePath(source.path));
    if (!(abstract instanceof TFile)) throw new Error(`Option source file not found: ${source.path}`);
    if (source.type === "file-property") {
      const frontmatter: unknown = this.app.metadataCache.getFileCache(abstract)?.frontmatter;
      const value = isRecord(frontmatter) ? frontmatter[source.property] : undefined;
      const values: unknown[] = Array.isArray(value) ? value : value == null ? [] : [value];
      return values.flatMap((item) => {
        const text = optionText(item);
        return text === undefined ? [] : [{ value: text, label: text }];
      });
    }
    const text = await this.app.vault.cachedRead(abstract);
    const section = source.heading ? extractHeading(text, source.heading) : text;
    return [...section.matchAll(/^\s*[-*+]\s+(.+?)\s*$/gm)].map((match) => {
      const value = (match[1] ?? "").replace(/\s+<!--.*?-->\s*$/, "");
      return { value, label: value };
    });
  }

  openLink(linktext: string, sourcePath: string, newLeaf: boolean): Promise<void> {
    return this.app.workspace.openLinkText(linktext, sourcePath, newLeaf);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return undefined;
}

function extractHeading(markdown: string, heading: string): string {
  const lines = markdown.split("\n");
  const wanted = heading.replace(/^#+\s*/, "").trim().toLowerCase();
  const start = lines.findIndex((line) => /^#{1,6}\s+/.test(line) && line.replace(/^#{1,6}\s+/, "").trim().toLowerCase() === wanted);
  if (start < 0) return "";
  const level = lines[start]!.match(/^#+/)?.[0].length ?? 1;
  const endOffset = lines.slice(start + 1).findIndex((line) => {
    const match = line.match(/^(#{1,6})\s+/);
    return match != null && match[1]!.length <= level;
  });
  return lines.slice(start + 1, endOffset < 0 ? undefined : start + 1 + endOffset).join("\n");
}
