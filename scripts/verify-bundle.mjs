import { readFileSync } from "node:fs";

const bundle = readFileSync("main.js", "utf8");
const dynamicScriptCreations = bundle.match(/createElement\((["'])script\1\)/g) ?? [];

if (dynamicScriptCreations.length > 0) {
  throw new Error(`Bundle contains ${dynamicScriptCreations.length} dynamic <script> element creation(s).`);
}

if (/\b(?:require|import)\(\s*["'](?:node:)?fs(?:\/promises)?["']\s*\)/.test(bundle)) {
  throw new Error("Use the Obsidian vault API for plugin file access.");
}
