// Desktop APIs are resolved only after a user requests Save As.
interface Output {
  write(text: string): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}
interface FileHandle {
  name: string;
  createWritable(): Promise<Output>;
}
interface Dialog {
  showSaveDialog(options: {
    title: string; defaultPath: string; properties: string[]; filters: { name: string; extensions: string[] }[];
  }): Promise<{ canceled: boolean; filePath?: string }>;
}
export interface SaveHost {
  showSaveFilePicker?(options: {
    suggestedName: string; excludeAcceptAllOption: boolean;
    types: { description: string; accept: Record<string, string[]> }[];
  }): Promise<FileHandle>;
  require?(name: string): unknown;
}

function desktopDialog(host: SaveHost): Dialog | undefined {
  try {
    const electron = host.require?.("electron") as { remote?: { dialog?: Dialog } } | undefined;
    if (electron?.remote?.dialog?.showSaveDialog) return electron.remote.dialog;
  } catch { /* Some desktop builds expose the remote module separately. */ }
  try {
    return (host.require?.("@electron/remote") as { dialog?: Dialog } | undefined)?.dialog;
  } catch { return undefined; }
}

function requireJson(name: string): void {
  if (!/\.json$/i.test(name)) throw new Error("Choose a file name ending in .json.");
}

export async function saveOnComputer(host: SaveHost, name: string, text: string): Promise<boolean> {
  if (host.showSaveFilePicker) {
    let handle: FileHandle | undefined;
    try {
      handle = await host.showSaveFilePicker({
        suggestedName: name, excludeAcceptAllOption: true,
        types: [{ description: "JSON", accept: { "application/json": [".json"] } }]
      });
    } catch (error) {
      const reason = (error as { name?: string } | null)?.name;
      if (reason === "AbortError") return false;
      if (reason !== "SecurityError" && reason !== "NotSupportedError") throw error;
    }
    if (handle) {
      requireJson(handle.name);
      const stream = await handle.createWritable();
      try {
        await stream.write(text);
        await stream.close();
      } catch (error) {
        await stream.abort().catch(() => undefined);
        throw error;
      }
      return true;
    }
  }
  const dialog = desktopDialog(host);
  if (!dialog?.showSaveDialog || !host.require) {
    throw new Error("Save As is unavailable here. Choose a vault folder or copy JSON.");
  }
  const result = await dialog.showSaveDialog({
    title: "Export Property Panels settings", defaultPath: name, properties: ["showOverwriteConfirmation"],
    filters: [{ name: "JSON", extensions: ["json"] }]
  });
  if (result.canceled || !result.filePath) return false;
  requireJson(result.filePath);
  // Use only the exact file selected and confirmed in the native dialog.
  const fs = host.require("fs") as { promises: { writeFile(path: string, data: string, encoding: "utf8"): Promise<void> } };
  await fs.promises.writeFile(result.filePath, text, "utf8");
  return true;
}
