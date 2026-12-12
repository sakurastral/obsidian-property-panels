import { SearchSelect } from "./search-select";
import { panelContent, groupColumns, visibleContent } from "../layout/content-tree";
import { effectiveField } from "./field-display";
import { DisplayControl } from "./display-control";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, CSSProperties, DragEvent, KeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { Keymap, Menu, Notice, setIcon, type TFile } from "obsidian";
import type { ContentNode, FieldDefaults, LayoutConfig, OptionItem, PanelConfig, PropertyFieldConfig, PropertyValue } from "../types";
import type { PropertyRepository } from "../properties/property-repository";
import type { OptionService } from "../options/option-service";
import { optionSourceKey } from "../options/option-dependency";
import { effectiveColumnSpan } from "./field-layout";
import { fieldsToRender, shouldRenderField } from "./field-visibility";
import { appendCustomOption, fuzzyFilter } from "./fuzzy-search";
import { multiSelectKeyboardResult, ratingKeyboardResult } from "./keyboard-navigation";
import { syncLabelColumnWidth } from "./label-column-width";
import { panelHeaderState } from "./panel-header";
import { editSelectedValue, moveSelectedValue } from "./selected-values";
import { optionDisplayText, parseDisplayLink } from "./wiki-link";
import { listenForOutsidePointer } from "./outside-pointer";

interface Props {
  file: TFile; panel: PanelConfig; layout: LayoutConfig;
  repository: PropertyRepository; options: OptionService; saveDelay: number; fieldDefaults?: FieldDefaults;
}

export function PropertyPanel({ file, panel, layout, repository, options, saveDelay, fieldDefaults }: Props) {
  const [revision, setRevision] = useState(0);
  const [collapsed, setCollapsed] = useState(panel.defaultCollapsed);
  const panelRef = useRef<HTMLElement | null>(null);
  useEffect(() => repository.subscribe(file, () => setRevision((value) => value + 1)), [file, repository]);
  const effective = { ...layout, ...panel.layout };
  const readValue = (field: PropertyFieldConfig) => field.type === "title" && field.title?.source === "filename" ? file.basename : repository.read(file, field.property);
  const renderedFields = fieldsToRender(panel.fields, panel.showOnlyEmptyFields, readValue).filter(field => shouldRenderField(field.type, field.showWhenEmpty, readValue(field)));
  const labelSignature = renderedFields
    .map((field) => `${field.id}:${field.labelDisplay}:${field.icon ?? ""}:${field.label ?? field.property}`)
    .join("|");
  useLayoutEffect(() => {
    const element = panelRef.current;
    if (!element) return;
    if (effective.labelPosition !== "left-end" || collapsed) {
      element.style.removeProperty("--property-panels-label-column-width");
      return;
    }
    const update = () => syncLabelColumnWidth(element);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    element.querySelectorAll(".property-panels-field > label").forEach((label) => observer.observe(label));
    return () => observer.disconnect();
  }, [collapsed, effective.labelPosition, labelSignature, revision]);
  const style = {
    "--property-panels-columns": String(effective.columns),
    "--property-panels-field-gap": `${effective.fieldGap ?? 10}px`
  } as CSSProperties;
  const header = panelHeaderState(panel.name, panel.collapsible, panel.showTitle);
  if (panel.showOnlyEmptyFields && renderedFields.length === 0) return null;
  return (
    <section ref={panelRef} className={`property-panels-panel property-panels-density-${effective.density} ${panel.cssClass ?? ""}`} style={style}>
      {header.visible && (
        <header className={`property-panels-header${header.title === "" ? " is-titleless" : ""}`}>
          {header.title !== "" && <span className="property-panels-title">{header.title}</span>}
          {panel.collapsible && (
            <button className="property-panels-collapse" type="button" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
              {collapsed ? "Show" : "Hide"}
            </button>
          )}
        </header>
      )}
      {!collapsed && (
        <div className={`property-panels-grid property-panels-label-${effective.labelPosition}`}>
          <PanelContent nodes={visibleContent(panelContent(panel), new Set(renderedFields.map(field => field.id)))} fields={renderedFields.map(field => effectiveField(field, fieldDefaults))} file={file} repository={repository} options={options} saveDelay={saveDelay} revision={revision} columnCount={effective.columns} />
        </div>
      )}
    </section>
  );
}

function PanelContent({ nodes, fields, ...props }: Omit<FieldProps, "field"> & { nodes: ContentNode[]; fields: PropertyFieldConfig[] }): ReactNode {
  return nodes.map(node => {
    if (node.kind === "field") {
      const field = fields.find(item => item.id === node.fieldId);
      return field ? <Field key={field.id} field={field} {...props} /> : null;
    }
    const groupStyle = { "--property-panels-group-column-span": String(node.columnSpan === "full" || node.columnSpan === undefined ? props.columnCount : effectiveColumnSpan(node.columnSpan, props.columnCount)), "--property-panels-group-columns": groupColumns(node), gap: `${node.gap}px`, alignItems: node.align === "stretch" ? "stretch" : "start" } as CSSProperties;
    return <div key={node.id} className={`property-panels-group property-panels-group-${node.direction}${node.stackOnNarrow ? " property-panels-group-stack" : ""}`} style={groupStyle}>
      <PanelContent nodes={node.children} fields={fields} {...props} columnCount={1} />
    </div>;
  });
}

interface FieldProps {
  field: PropertyFieldConfig; file: TFile; repository: PropertyRepository;
  options: OptionService; saveDelay: number; revision: number; columnCount: number;
}

function Field({ field, file, repository, options, saveDelay, revision, columnCount }: FieldProps) {
  const id = useId();
  const style = {
    "--property-panels-field-column-span": String(effectiveColumnSpan(field.columnSpan, columnCount))
  } as CSSProperties;
  if (field.type === "divider") {
    return <div className="property-panels-field property-panels-field-divider" style={style} role="separator"><hr /></div>;
  }
  const label = field.label || field.property;
  const value = field.type === "title" && field.title?.source === "filename" ? file.basename : repository.read(file, field.property);
  if (!shouldRenderField(field.type, field.showWhenEmpty, value)) return null;
  const showIcon = field.labelDisplay === "icon-label" || field.labelDisplay === "icon-only";
  const showText = field.labelDisplay === "visible" || field.labelDisplay === "icon-label" || field.labelDisplay === "hidden";
  const labelClass = field.labelDisplay === "hidden" ? "property-panels-visually-hidden" : "";
  return (
    <div className={`property-panels-field property-panels-field-${field.type} property-panels-long-${field.longText} property-panels-field-input-${field.inputStyle ?? "theme"}${field.labelDisplay === "hidden" ? " property-panels-label-is-hidden" : ""}`} style={style}>
      <label htmlFor={id} className={labelClass} title={label} aria-label={field.labelDisplay === "icon-only" ? label : undefined}>
        {showIcon && <ObsidianIcon name={field.icon ?? "circle"} className="property-panels-label-icon" />}
        {showText && <span className="property-panels-label-text">{label}</span>}
      </label>
      <FieldControl id={id} field={field} file={file} value={value} repository={repository} options={options} saveDelay={saveDelay} revision={revision} />
    </div>
  );
}

interface ControlProps extends Omit<FieldProps, "columnCount"> { id: string; value: PropertyValue }

function FieldControl(props: ControlProps) {
  const { field, value, repository, file, id } = props;
  const write = useCallback((next: PropertyValue) => void repository.write(file, field.property, next).catch((error: unknown) => new Notice(error instanceof Error ? error.message : "Unable to save property.")), [repository, file, field.property]);
  if (field.type === "image" || field.type === "title") return <DisplayControl {...props} />;
  if (field.type === "readonly") return <ReadonlyControl id={id} value={value} file={file} options={props.options} />;
  if (field.type === "link") return <LinkControl id={id} value={value} file={file} options={props.options} write={write} />;
  if (field.type === "toggle") return <input id={id} type="checkbox" checked={Boolean(value)} disabled={!field.editable} onChange={(event) => write(event.target.checked)} />;
  if (field.type === "number") return (
    <input id={id} type="number" value={typeof value === "number" ? value : ""} disabled={!field.editable}
      min={field.number?.min} max={field.number?.max} step={field.number?.step}
      onChange={(event) => write(event.target.value === "" ? null : event.target.valueAsNumber)} />
  );
  if (field.type === "date" || field.type === "datetime") return (
    <input
      id={id}
      type={field.type === "date" ? "date" : "datetime-local"}
      value={dateInputValue(value, field.type)}
      disabled={!field.editable}
      onChange={(event) => write(event.target.value || null)}
    />
  );
  if (field.type === "progress") return <ProgressControl {...props} write={write} />;
  if (field.type === "rating") return <RatingControl {...props} write={write} />;
  if (field.type === "select" || field.type === "multi-select") return <OptionControl {...props} write={write} />;
  return <TextControl {...props} write={write} multiline={field.type === "textarea"} />;
}

function LinkControl({ id, value, file, options, write }: {
  id: string;
  value: PropertyValue;
  file: TFile;
  options: OptionService;
  write: (value: PropertyValue) => void;
}) {
  const current = typeof value === "string" ? value : value == null ? "" : String(value);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(current);
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!editing) setDraft(current);
  }, [current, editing]);
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);
  const beginEdit = () => {
    setDraft(current);
    setEditing(true);
  };
  const finishEdit = () => {
    write(draft === "" ? null : draft);
    setEditing(false);
  };
  const showMenu = (event: ReactMouseEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const menu = new Menu();
    menu.addItem((entry) => entry.setTitle("Edit value").setIcon("pencil").onClick(beginEdit));
    menu.addItem((entry) => entry.setTitle("Copy value").setIcon("copy").setDisabled(current === "").onClick(() => {
      void navigator.clipboard.writeText(current);
    }));
    menu.addSeparator();
    menu.addItem((entry) => entry.setTitle("Clear value").setIcon("trash").setWarning(true).setDisabled(current === "").onClick(() => write(null)));
    menu.showAtMouseEvent(event.nativeEvent);
  };
  if (editing) return (
    <input ref={input} id={id} className="property-panels-link-edit" type="text" value={draft}
      aria-label="Edit link value"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={finishEdit}
      onKeyDown={(event) => {
        if (event.key === "Enter") { event.preventDefault(); finishEdit(); }
        if (event.key === "Escape") { event.preventDefault(); setEditing(false); }
      }} />
  );
  return (
    <output id={id} className="property-panels-readonly property-panels-link-control" onContextMenu={showMenu}>
      {current === "" ? "—" : <LinkedValue value={current} sourcePath={file.path} options={options} />}
    </output>
  );
}

function ReadonlyControl({ id, value, file, options }: { id: string; value: PropertyValue; file: TFile; options: OptionService }) {
  if (value == null || (Array.isArray(value) && value.length === 0)) return <output id={id} className="property-panels-readonly">—</output>;
  if (Array.isArray(value)) return (
    <output id={id} className="property-panels-readonly property-panels-chips">
      {value.map((item, index) => (
        <span className="property-panels-chip" key={`${item}:${index}`}>
          <LinkedValue value={item} sourcePath={file.path} options={options} />
        </span>
      ))}
    </output>
  );
  return (
    <output id={id} className="property-panels-readonly">
      <LinkedValue value={String(value)} sourcePath={file.path} options={options} />
    </output>
  );
}

function TextControl({ id, value, field, file, repository, saveDelay, revision, write, multiline }: ControlProps & { write: (value: PropertyValue) => void; multiline: boolean }) {
  const [draft, setDraft] = useState(typeof value === "string" ? value : value == null ? "" : String(value));
  const focused = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!focused.current && !repository.recentlyWritten(file, field.property)) setDraft(typeof value === "string" ? value : value == null ? "" : String(value));
  }, [value, revision, repository, file, field.property]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const update = (next: string) => {
    setDraft(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => write(next), saveDelay);
  };
  const common = {
    id, value: draft, disabled: !field.editable, placeholder: field.placeholder,
    onFocus: () => { focused.current = true; },
    onBlur: () => { focused.current = false; window.clearTimeout(timer.current); write(draft); },
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update(event.target.value)
  };
  return multiline ? <textarea {...common} rows={3} /> : <input {...common} type="text" />;
}

function ProgressControl({ id, value, field, write }: ControlProps & { write: (value: PropertyValue) => void }) {
  const config = { min: 0, max: 100, step: 1, display: "percent" as const, showValue: true, ...field.progress };
  const number = typeof value === "number" ? value : config.min;
  const display = config.display === "percent" ? `${Math.round(((number - config.min) / (config.max - config.min)) * 100)}%` : String(number);
  return <div className="property-panels-progress">
    <input id={id} type="range" min={config.min} max={config.max} step={config.step} value={number} disabled={!field.editable} onChange={(event) => write(event.target.valueAsNumber)} />
    {config.showValue && <output>{display}</output>}
  </div>;
}

function RatingControl({ id, value, field, write }: ControlProps & { write: (value: PropertyValue) => void }) {
  const max = field.rating?.max ?? 5;
  const current = typeof value === "number" ? value : 0;
  const [hover, setHover] = useState(0);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const select = (rating: number) => {
    write(rating);
    buttons.current[rating - 1]?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, rating: number) => {
    const result = ratingKeyboardResult(event.key, rating, max, field.rating?.allowClear ?? false);
    if (result.type === "none") return;
    event.preventDefault();
    if (result.type === "clear") write(null);
    else select(result.value);
  };
  return <div id={id} className="property-panels-rating" role="radiogroup" aria-label={field.label || field.property} onMouseLeave={() => setHover(0)}>
    {Array.from({ length: max }, (_, index) => index + 1).map((rating) => (
      <button key={rating} type="button" role="radio" aria-checked={current === rating} aria-label={`${rating} of ${max}`}
        ref={(element) => { buttons.current[rating - 1] = element; }}
        tabIndex={current === rating || (current === 0 && rating === 1) ? 0 : -1}
        disabled={!field.editable} className={rating <= (hover || current) ? "is-active" : ""}
        onMouseEnter={() => setHover(rating)}
        onKeyDown={(event) => onKeyDown(event, rating)}
        onClick={() => write(field.rating?.allowClear && current === rating ? null : rating)}>★</button>
    ))}
  </div>;
}

export function OptionControl({ id, value, field, file, options, write }: ControlProps & { write: (value: PropertyValue) => void }) {
  const [items, setItems] = useState<OptionItem[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const sourceKey = optionSourceKey(field.optionSource) + ":" + (options.revision?.(field.optionSource) ?? 0)
    + ":" + (options.dependencyKey?.(field.optionSource, file) ?? "");
  useEffect(() => {
    let active = true;
    setItems([]);
    setStatus("loading");
    setError("");
    void options.load(field.optionSource, { file }).then((loaded) => {
      if (active) { setItems(loaded); setStatus("ready"); }
    }).catch((reason: unknown) => {
      if (active) {
        setStatus("error");
        setError(reason instanceof Error ? reason.message : "Unable to load options.");
      }
    });
    return () => { active = false; };
  }, [sourceKey, file, options]);
  const selected = useMemo(() => Array.isArray(value) ? value.map(String) : value == null ? [] : [String(value)], [value]);
  const selectedValue = selected[0] ?? "";
  const missing = field.type === "select" && selectedValue !== "" && !items.some(item => item.value === selectedValue);
  if (field.type === "select") return <div className="property-panels-select-control">
    {field.searchable || field.selectCustom ? <SearchSelect id={id} items={items} current={selectedValue}
      editable={field.editable} custom={!!field.selectCustom} status={status} error={error} write={write} /> :
    <select id={id} value={selectedValue} disabled={!field.editable || status === "loading"} onChange={(event) => write(event.target.value || null)}>
      <option value="">{status === "loading" ? "Loading…" : status === "error" ? error : "—"}</option>
      {missing && <option value={selectedValue} hidden={!!field.optionSource?.filters}>{optionDisplayText(selectedValue)}</option>}
      {items.map((item) => <option key={item.value} value={item.value}>{optionLabel(item)}</option>)}
    </select>}
    {parseDisplayLink(selectedValue) && (
      <LinkedValue value={selectedValue} sourcePath={file.path} options={options} compact />
    )}
  </div>;
  return <MultiSelect id={id} field={field} file={file} options={options} items={items} selected={selected} status={status} error={error} write={write} />;
}

export function MultiSelect({ id, field, file, options, items, selected, status, error, write }: {
  id: string;
  field: PropertyFieldConfig;
  file: TFile;
  options: OptionService;
  items: OptionItem[];
  selected: string[];
  status: string;
  error: string;
  write: (value: PropertyValue) => void;
}) {
  const [entryExpanded, setEntryExpanded] = useState(false);
  const entryButton = field.multiSelectLayout === "single-line" && field.multiSelectEntry === "button";
  const showSearch = !entryButton || selected.length === 0 || entryExpanded;
  useEffect(() => { if (entryExpanded) input.current?.focus(); }, [entryExpanded]);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | undefined>();
  const [editValue, setEditValue] = useState("");
  const input = useRef<HTMLInputElement | null>(null);
  const container = useRef<HTMLDivElement | null>(null);
  const editInput = useRef<HTMLInputElement | null>(null);
  const dragIndex = useRef<number | undefined>(undefined);
  const cancelEdit = useRef(false);
  const listId = `${id}-options`;
  const dismiss = useCallback(() => {
    setEntryExpanded(false);
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
  }, []);
  useEffect(() => {
    if ((!open && !entryExpanded) || !container.current) return;
    return listenForOutsidePointer(container.current, dismiss);
  }, [open, entryExpanded, dismiss]);
  const filtered = fuzzyFilter(items.filter((item) => !selected.includes(item.value)), query, optionLabel);
  const customValue = query.trim();
  const available = appendCustomOption(filtered, customValue, selected, Boolean(field.allowCustom), (value) => ({
    value,
    label: `Add “${optionDisplayText(value)}”`
  }));
  useEffect(() => setActiveIndex((index) => Math.min(index, Math.max(available.length - 1, 0))), [available.length]);
  useEffect(() => {
    if (editingIndex !== undefined) editInput.current?.select();
  }, [editingIndex]);
  const add = (item: string) => {
    // Keep the initial search mounted when the first persisted value creates chips.
    if (entryButton) setEntryExpanded(true);
    if (item && !selected.includes(item)) write([...selected, item]);
    setQuery("");
    setActiveIndex(0);
    setOpen(true);
    input.current?.focus();
  };
  const beginEdit = (index: number) => {
    const item = selected[index];
    if (!field.editable || item === undefined) return;
    cancelEdit.current = false;
    setEditingIndex(index);
    setEditValue(item);
  };
  const finishEdit = () => {
    if (editingIndex === undefined) return;
    if (cancelEdit.current) {
      cancelEdit.current = false;
      setEditingIndex(undefined);
      return;
    }
    const next = editSelectedValue(selected, editingIndex, editValue);
    if (next !== selected) write(next);
    setEditingIndex(undefined);
  };
  const move = (from: number, to: number) => {
    const next = moveSelectedValue(selected, from, to);
    if (next !== selected) write(next);
  };
  const showItemMenu = (event: ReactMouseEvent<HTMLElement>, index: number, item: string) => {
    event.preventDefault();
    const menu = new Menu();
    menu.addItem((entry) => entry.setTitle("Copy value").setIcon("copy").onClick(() => {
      void navigator.clipboard.writeText(item);
    }));
    if (field.editable) {
      menu.addItem((entry) => entry.setTitle("Edit value").setIcon("pencil").onClick(() => beginEdit(index)));
      menu.addItem((entry) => entry.setTitle("Move left").setIcon("arrow-left").setDisabled(index === 0).onClick(() => move(index, index - 1)));
      menu.addItem((entry) => entry.setTitle("Move right").setIcon("arrow-right").setDisabled(index === selected.length - 1).onClick(() => move(index, index + 1)));
      menu.addSeparator();
      menu.addItem((entry) => entry.setTitle("Remove").setIcon("trash").setWarning(true).onClick(() => write(selected.filter((_, itemIndex) => itemIndex !== index))));
    }
    menu.showAtMouseEvent(event.nativeEvent);
  };
  const startDrag = (event: DragEvent<HTMLButtonElement>, index: number) => {
    dragIndex.current = index;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(index));
  };
  const drop = (event: DragEvent<HTMLElement>, index: number) => {
    event.preventDefault();
    const from = dragIndex.current;
    dragIndex.current = undefined;
    if (from !== undefined) move(from, index);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    const result = multiSelectKeyboardResult(event.key, activeIndex, available.length);
    if (result.type === "none") return;
    event.preventDefault();
    if (result.type === "navigate") {
      setOpen(true);
      setActiveIndex(result.index);
    }
    else if (result.type === "select") {
      const item = available[result.index];
      if (item) add(item.value);
    } else {
      setQuery("");
      setActiveIndex(0);
      setOpen(false);
      setEntryExpanded(false);
    }
  };
  return <div ref={container} id={id} className={`property-panels-multiselect${field.multiSelectLayout === "single-line" ? " is-single-line" : ""}${entryButton ? " has-entry-button" : ""}`} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) dismiss();
  }}>
    <div className="property-panels-chips">{selected.map((item, index) => (
      <span className="property-panels-chip" key={`${item}:${index}`}
        onContextMenu={(event) => showItemMenu(event, index, item)}
        onDragOver={(event) => { if (field.editable) event.preventDefault(); }}
        onDrop={(event) => drop(event, index)}>
        {field.editable && <button type="button" className="property-panels-chip-drag" draggable
          aria-label={`Reorder ${optionDisplayText(item)}`} title="Drag to reorder"
          onDragStart={(event) => startDrag(event, index)} onDragEnd={() => { dragIndex.current = undefined; }}>
          <ObsidianIcon name="grip-vertical" />
        </button>}
        {editingIndex === index
          ? <input ref={editInput} className="property-panels-chip-edit" type="text" value={editValue}
            aria-label={`Edit ${optionDisplayText(item)}`}
            onChange={(event) => setEditValue(event.target.value)}
            onBlur={finishEdit}
            onKeyDown={(event) => {
              if (event.key === "Enter") { event.preventDefault(); finishEdit(); }
              if (event.key === "Escape") {
                event.preventDefault();
                cancelEdit.current = true;
                setEditingIndex(undefined);
              }
            }} />
          : <span className="property-panels-chip-value" onDoubleClick={() => beginEdit(index)}>
            <LinkedValue value={item} sourcePath={file.path} options={options} />
          </span>}
        <button type="button" aria-label={`Remove ${optionDisplayText(item)}`} disabled={!field.editable}
          onClick={() => write(selected.filter((_, itemIndex) => itemIndex !== index))}>
          <ObsidianIcon name="x" />
        </button>
      </span>
    ))}</div>
    {entryButton && selected.length > 0 && field.editable && <button type="button" className="property-panels-add-value" aria-label="Add value" aria-expanded={entryExpanded} aria-controls={`${id}-search`} onClick={() => { setEntryExpanded(value => !value); setOpen(false); setQuery(""); }}><ObsidianIcon name="plus" /></button>}
    {showSearch && <input id={`${id}-search`} ref={input} type="search" value={query} disabled={!field.editable || status === "loading"} placeholder={status === "loading" ? "Loading…" : field.placeholder ?? "Search or add…"}
      aria-label={field.label || field.property} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={listId}
      aria-activedescendant={open && available[activeIndex] ? `${listId}-${activeIndex}` : undefined}
      onFocus={() => setOpen(true)}

      onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }}
      onKeyDown={onKeyDown} />}
    {status === "error" && <div className="property-panels-option-status mod-error" role="alert">{error}</div>}
    {status === "ready" && items.length === 0 && selected.length === 0 && <div className="property-panels-option-status">No options available.</div>}
    {showSearch && open && status === "ready" && <div id={listId} className="property-panels-options" role="listbox">
      {available.map((item, index) => <div id={`${listId}-${index}`} role="option" aria-selected={activeIndex === index}
        className={activeIndex === index ? "is-active" : ""} key={`${item.value}:${index}`}
        onMouseEnter={() => setActiveIndex(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => add(item.value)}>{optionLabel(item)}</div>)}
      {available.length === 0 && <span>No options</span>}
    </div>}
  </div>;
}

function ObsidianIcon({ name, className = "" }: { name: string; className?: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.replaceChildren();
    setIcon(element, name);
  }, [name]);
  return <span ref={ref} className={className} aria-hidden="true" />;
}

function LinkedValue({ value, sourcePath, options, compact = false }: {
  value: string;
  sourcePath: string;
  options: OptionService;
  compact?: boolean;
}): ReactNode {
  const link = parseDisplayLink(value);
  if (!link) return <span className="property-panels-value-text" title={value}>{value}</span>;
  const open = (event: ReactMouseEvent<HTMLAnchorElement>) => {
    event.stopPropagation();
    if (link.kind === "internal") {
      event.preventDefault();
      void options.openLink(link.target, sourcePath, Boolean(Keymap.isModEvent(event.nativeEvent)));
    }
  };
  return (
    <a
      href={link.target}
      className={`${link.kind === "internal" ? "internal-link" : "external-link"} property-panels-link property-panels-value-text${compact ? " property-panels-select-open" : ""}`}
      data-href={link.kind === "internal" ? link.target : undefined}
      target={link.kind === "external" ? "_blank" : undefined}
      rel={link.kind === "external" ? "noopener noreferrer" : undefined}
      aria-label={compact ? `Open ${link.label}` : undefined}
      title={compact ? `Open ${link.label}` : value}
      onClick={open}
    >
      {compact ? "Open" : link.label}
    </a>
  );
}

const optionLabel = (item: OptionItem): string => optionDisplayText(item.label);
const dateInputValue = (value: PropertyValue, type: "date" | "datetime"): string => {
  if (typeof value !== "string") return "";
  if (type === "date") return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
  const match = value.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/);
  return match?.[1] ?? "";
};
