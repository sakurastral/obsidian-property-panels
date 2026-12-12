# Changelog

## 1.4.1

- Replace desktop Save As with a plugin folder destination using the Obsidian vault adapter.
- Show the installation path and require a new location for previous computer defaults before quick export.
- Keep generated JSON exports out of version control in development vaults.
- Remove two CSS `:has()` selectors from editor and narrow dialog layouts.
- Include version-specific notes in GitHub draft releases.

## 1.4.0

- Put panel configuration first and open top-level sections as native Obsidian settings pages.
- Organize field and panel dialogs into sections and keep actions visible on long forms.
- Move secondary actions into menus, simplify nested group controls and confirm deletions.
- Search and collapse transfer selections, view partial checkboxes and review counts before importing.
- Choose the default profile in one dropdown. Keep the existing export format and local destination preferences.
- Fix clearing a panel layout override and restore removed fields if saving fails.

- Choose the vault root, an existing vault folder or desktop Save As for JSON exports. Remember a local default for quick export.
- Copy fields and nested groups between panels, rules and vaults with new IDs.
- Export all or selected settings, including individual panels inside rules.
- Manage multiple named export profiles and run quick export from the command palette.
- Import with a preview, scope selection, ID matching, source warnings and a verified recovery file.
- Reject duplicate panel IDs in the same panel list while allowing intentional overrides across rules.

## 1.3.1

- Let Select, Multi-select and Title option filters read a property of the current note.
- Refresh suggestions when referenced properties change, including lists and links.
- Share source reads across notes while evaluating dependent filters separately.
- Retain existing selections when a parent changes or becomes empty.

## 1.3.0

- Add optional search and custom input for single-select fields.
- Add All, Any and None filters for note rules and option sources.
- Support property, filename and path comparisons and refresh affected option lists.
- Keep stored values when options are filtered and preserve existing single-rule behavior.
- Scope the editor grid rows to the CodeMirror scroller.

## 1.2.3

- Fixed a Live Preview regression introduced by 1.2.2 where clicking note links revealed Markdown syntax instead of opening them.
- Preserve Obsidian's named text and backlinks grid tracks and add rows dynamically for visible panels, so embedded backlinks remain below the note body.
- Recalculate the editor grid when panel or native header visibility changes and restore the native layout when panels are removed.

## 1.2.2

- Fixed an Obsidian 1.16 layout issue where adding property panels could cause Linked mentions to appear above the note body. Embedded backlinks now follow the note's DOM order when panels are mounted in the editor grid.
- Removed redundant blur-event type assertions in Image/Title and Multi-select controls to resolve ESLint failures with the official React types.
- Added tests to the Node.js build matrix and required lint, tests and build to pass before creating draft releases.

## 1.2.1

- Kept H1–H6 typography during Title editing, with wrapping and automatic textarea height.
- Matched Title display/editor padding, border space and width, and included borders in textarea height calculations.
- Reattached existing React roots after note redraws and kept file identity stable across renames, preserving the current panel collapse state after saves.
- Added per-Title option sources, free-text suggestions, draft selection, Enter/blur save, and Escape cancellation for both property and filename titles.
- Reworked Image inputs to use normal field styling and on-demand Vault image suggestions with names and paths. Kept previews visible while changing images and moved change/clear actions into the native context menu, with keyboard access.
- Added Group column spans so groups and fields can share a panel grid row. Existing groups retain their full-row placement; new groups default to one column.
- Removed hidden child tracks and empty nested groups before computing horizontal widths. A sole visible child fills the group.
- Wrapped Group headings and contents together in the settings editor. Indented both the contents summary and children by 1.5rem per level on desktop and 1rem on narrow screens, including collapsed groups, and normalized row padding.

## 1.2.0

- Kept single-line multi-select search mounted after adding the first value and dismissed suggestions on outside pointer events even when focus does not move.
- Placed configuration navigation buttons and subpage Back buttons on separate left-aligned rows.

- Rendered Default panels, Note rules, and Panel display order as separate native settings rows.
- Removed Rule tester, Diagnostics, and Advanced JSON editor from the settings page.

- Added plugin-wide field defaults with per-field inheritance for multi-select layout, single-line entry controls, long values, and input borders.
- Moved multi-select layout and input-border behavior out of Style Settings; retained theme appearance controls and migrated the former choices on first upgrade.
- Added a horizontally scrollable long-value mode without overriding individual chip text preferences.
- Added an optional plus button that opens full-width multi-select search below the chips.
- Added Image fields for Vault images, contain/cover fit, and fixed or group-filling height.
- Added H1–H6 Title fields backed by a property or the note filename, including validated file renaming.
- Added nested horizontal/vertical groups with proportions, fixed widths, spacing, equal height, and narrow-container stacking. Existing flat grids remain supported.
- Replaced the main settings editors with summary lists, navigable editor pages, and isolated Done/Cancel draft dialogs.
- Added a display-order page that mixes Default and Rule panels within each placement, with drag and keyboard-accessible arrow controls.
- Applied display order after rule resolution and reordered existing mounted containers without repeated DOM movement.

## 1.1.3

- Added an opt-in **Single line** multi-select layout in Style Settings, also available through the `property-panels-multiselect-nowrap` note CSS class.
- Kept chips and search on one row with horizontally scrollable, non-wrapping chips and font-relative spacing.
- Positioned suggestions below the control and kept status messages outside the scrolling chip strip.
- Preserved the original layout by default and expanded search to the full row when no chips are selected.

## 1.1.2

- Rebuilt only the affected Rule, Panel, or Field settings editor after structural changes instead of rebuilding the entire settings tab.
- Separated settings persistence from applying changes to live Markdown panels so persistence-only preferences avoid unnecessary view refreshes.
- Coalesced bursts of runtime refresh requests into a single scheduled panel refresh.

## 1.1.1

- Lazy-created collapsed Rule, Panel, and Field settings content to reduce unnecessary initial rendering work.
- Preserved expanded editor sections while rebuilding the settings page after structural changes.

## 1.1.0

- Added a per-panel **Show only empty fields** option for building focused missing-metadata panels.
- Hid empty-only panels automatically when no configured empty fields remain.
- Preserved per-field **Show when empty** behavior and panel dividers while relevant empty fields are visible.

## 1.0.2

- Replaced the partially supported `clip-path` visually-hidden technique with a broadly compatible opacity-based implementation.

## 1.0.1

- Replaced the `builtin-modules` package with Node.js's native `node:module` API.
- Migrated the settings tab to Obsidian's declarative settings API so settings are searchable on Obsidian 1.13 and later.
- Removed CSS `!important` declarations and unsupported link-decoration overrides while preserving theme-aware styling.
- Moved to React 18.3.1 to eliminate dynamic script-element creation code from the production bundle.
- Added a production-bundle verification step that prevents dynamic script-element creation from being released.
- Raised the minimum supported Obsidian version to 1.13.0.

## 1.0.0

- Published the first stable release of Property Panels for Community plugin submission.
- Reworked the README around installation, quick start, configuration, privacy, limitations, support, and release guidance.
- Added a prominent AI development disclosure using a GitHub and Obsidian-compatible warning callout.
- Added an example screenshot to the README.
- Expanded the README with step-by-step BRAT installation instructions.

## 0.9.5

- Added Link Field context-menu actions to edit, copy, or clear the raw frontmatter value.
- Marked Link Clear value and Multi-select Remove context-menu actions with Obsidian's theme-aware warning red.

## 0.9.4

- Vertically centered **Left, align end** labels within the first field-control line.
- Replaced the fixed percentage-based label column with a shared width based on the longest visible label plus 8px.
- Recalculated the label column when label content, visibility, fonts, or panel dimensions change.
- Reset the first-line minimum height when the layout becomes stacked on narrow screens.

## 0.9.3

- Aligned **Left, align end** labels with the first line of multi-line or taller field controls instead of vertically centering them across the complete field height.

## 0.9.2

- Added a **Left, align end** label position to the default layout, panel overrides, and rule overrides.
- Reused the Left two-column layout while aligning labels to the end of their label column.
- Restored stacked labels to start alignment on narrow screens.

## 0.9.1

- Kept inline field labels on one line without clipping or ellipsis truncation.
- Fixed Multi-select drag-grip colors by applying Style Settings values to Obsidian icon variables and SVG strokes.
- Kept configured field-input background colors active when the Borderless input style is selected.

## 0.9.0

- Fixed Multi-select chip alignment on Windows by constraining chip line height, sizing icon buttons explicitly, and replacing font-glyph controls with SVG icons.
- Replaced the text drag handle with Obsidian's built-in `grip-vertical` icon.
- Added Style Settings controls for drag-grip color and size, defaulting the grip to `--text-faint`.
- Added per-field Obsidian icon autocomplete backed by the icons registered in Obsidian.
- Added field-label display modes for icon and label, label only, icon only, or hidden.
- Kept field labels on one line with ellipsis and made inline Multi-select search controls fill their available column.
- Added theme-aware Select text and background colors and rounded Select controls.
- Reorganized Style Settings into Panel, Field, Select, Rating and Progress, and Multi-select groups.
- Moved the Multi-select `Add “…”` result above fuzzy matches.

## 0.8.0

- Added a persistent `Add “…”` result beneath fuzzy Multi-select matches for custom values.
- Removed the experimental Bases view, cache, option source, settings, diagnostics, styles, and tests.
- Changed the default Delete empty values and Show in source mode settings to off.
- Made every Field settings card independently collapsible while preserving its expanded state during rerenders.
- Replaced folder-only rules with note rules that can filter by folder, tag, or wikilink, including automatic migration of legacy folder rules.
- Made Multi-select chip text selectable and added right-click copy, edit, move, and remove actions.
- Added double-click chip editing and drag-handle reordering that persists the frontmatter list order.
- Added token-based fuzzy option search and displayed all available options when the search field is focused.
- Reduced Multi-select chip vertical padding for a more compact shape.
- Added Style Settings controls for theme-aware or custom field-input text and background colors.
- Added a dedicated readonly Link field for HTTP(S), wikilink, and Markdown-link text values.

## 0.7.0

- Added a setting to hide panels in plain Source Mode while leaving Live Preview visible.
- Added horizontal-divider fields with a full-width default span.
- Added a Style Settings option for theme-default or borderless field inputs.
- Added per-field control over visibility when the frontmatter value is empty.
- Added per-panel control over panel-title visibility.
- Limited placeholder controls and stored placeholder values to supported text field types.
- Removed the predefined default panel so new installations start with an empty panel list.

## 0.6.0

- Added clickable HTTP(S) URLs and Markdown links alongside wikilinks in option chips and readonly fields.
- Added per-field long-value display settings for break-word wrapping or single-line truncation.
- Fixed repeated panel repositioning that caused inputs to lose focus when multiple panels shared an insertion point.
- Prevented Backspace in an empty Multi-select search field from removing the last selected value.
- Fixed folder option sources so selecting or editing a folder reloads matching notes, including optional subfolders.
- Added a folder-source setting that stores selected notes as wikilinks by default.
- Rendered wikilink option values without brackets and made selected wikilinks openable as Obsidian internal links.
- Added theme-aware field value font-size presets using official Obsidian typography variables and a custom size control.
- Removed the unused panel header spacing when a non-collapsible panel has no name.
- Added a per-field Column span setting with panel-column clamping and a single-column mobile fallback.
- Preserved intentionally blank panel names after settings reload.

## 0.5.0

- Added theme-aware Style Settings presets using official Obsidian CSS variables.
- Added custom light/dark color pickers alongside the theme-variable presets.
- Added background, border, title, label, readonly value, Rating, Progress, and Chip color controls.
- Added border width/style and panel padding controls.
- Triggered Style Settings reparsing when Property Panels loads.
- Preserved settings-page scroll position during structural edits.
- Preserved expanded panel, rule, layout, and advanced-editor sections during rerenders.
- Added automated YAML and Style Settings definition validation.

## 0.4.0

- Added complete keyboard navigation and ARIA active-option handling for Multi-select.
- Added arrow, Home, End, and clear-key controls for Rating.
- Replaced global option-cache clearing with source-aware file and folder invalidation.
- Added a privacy-preserving diagnostics command and Settings section.
- Added configuration JSON copying and confirmation-protected default restoration.
- Added keyboard-navigation and option-invalidation regression tests.

## 0.3.0

- Added Vault folder Intellisense to folder rule paths and folder option sources.
- Added `date` and `datetime` property field types.
- Added explicit option loading, empty, and error states.
- Added the experimental **Property Panels Options** Bases view and in-memory option cache.
- Added Bases cache-key, value-property, and label-property configuration.
- Increased the minimum Obsidian version to 1.10.0 for the public Bases View API.
- Added settings and Bases cache regression tests.

## 0.2.0

- Added visual editors for global layout, panels, fields, option sources, and folder rules.
- Added add, duplicate, delete, and reorder actions.
- Added type-specific settings for number, progress, rating, select, and multi-select fields.
- Added editable panel IDs for folder-rule inheritance overrides.
- Added folder-source exclusion editing.
- Kept the JSON editor as a collapsible advanced tool.
- Added settings normalization and validation tests.
- Prevented no-op DOM placement from creating MutationObserver refresh loops.
- Cleaned up mounts and observers for Markdown views that leave the workspace.
- Applied configured panel gaps to mounted containers.
