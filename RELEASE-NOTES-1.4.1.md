## Export directly to the plugin folder

Choose **Save to → Plugin folder** to save a timestamped JSON file beside the plugin's settings. The dialog shows the actual folder, including custom vault configuration paths. You can also set it as the default for quick export. Vault root, existing vault folders and **Copy JSON** remain available.

**Upgrading from 1.4.0**
The desktop **Computer** option has been removed. If you used it as your default, select a new location under **Settings → Property Panels → Import and export → Change location** before using quick export. Existing exports and profiles are unchanged.

Uninstalling the plugin can remove files in its folder. Keep long-term backups elsewhere.

## Other changes

- Exports use Obsidian's vault API. The plugin no longer uses Node.js filesystem access or Electron save dialogs.
- Editor layout and narrow settings dialogs no longer use CSS `:has()` selectors.
