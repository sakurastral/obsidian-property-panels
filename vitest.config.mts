import { defineConfig } from "vitest/config";

// The npm package only supplies types. Obsidian provides the runtime inside the app.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^obsidian$/, replacement: import.meta.dirname.replaceAll("\\", "/") + "/tests/helpers/fake-obsidian.ts" }
    ]
  }
});
