import type { OptionItem } from "../types";
export const IMAGE_EXTENSION = /^(png|jpe?g|webp|gif|svg|bmp|avif)$/i;
export function imageOptions(files: ReadonlyArray<{ path: string; name: string; extension: string }>): OptionItem[] {
  return files.filter(file => IMAGE_EXTENSION.test(file.extension))
    .map(file => ({ value: `[[${file.path}]]`, label: file.name }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.value.localeCompare(b.value));
}
