import { createElement, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Menu, Notice, type TFile } from "obsidian";
import type { CSSProperties, KeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import type { OptionItem, PropertyFieldConfig, PropertyValue } from "../types";
import type { PropertyRepository } from "../properties/property-repository";
import type { OptionService } from "../options/option-service";
import { optionSourceKey } from "../options/option-dependency";
import { appendCustomOption, fuzzyFilter } from "./fuzzy-search";
import { listenForOutsidePointer } from "./outside-pointer";

export function DisplayControl({ id, field, value, file, repository, options }: {
  id: string; field: PropertyFieldConfig; value: PropertyValue; file: TFile;
  repository: PropertyRepository; options: OptionService;
}) {
  const current = value == null ? "" : String(value);
  const image = field.type === "image";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(current);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<OptionItem[]>([]);
  const [status, setStatus] = useState("ready");
  const [error, setError] = useState("");
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement | null>(null);
  const textarea = useRef<HTMLTextAreaElement | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const cancelled = useRef(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  const source = optionSourceKey(field.optionSource) + ":" + (options.revision?.(field.optionSource) ?? 0)
    + ":" + (options.dependencyKey?.(field.optionSource, file) ?? "");
  const src = image ? repository.imageSource(file, value) : undefined;
  const editorVisible = field.editable && (editing || (image && !src));
  const listId = `${id}-suggestions`;
  const query = draft.trim();
  const suggestions = appendCustomOption(fuzzyFilter(items, query, item => `${item.label} ${item.value}`), query, items.map(item => item.value), true, value => ({ value, label: `Use “${value}”` }));

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (!editing) setDraft(current); }, [current, editing]);
  useEffect(() => {
    if (editing) (image ? input.current : textarea.current)?.focus();
  }, [editing, image]);
  useEffect(() => {
    if (!open || !field.editable) return;
    let valid = true;
    setStatus("loading"); setError(""); setItems([]);
    const loaded = image ? Promise.resolve().then(() => repository.imageOptions()) : options.load(field.optionSource, { file });
    void loaded.then(result => { if (valid) { setItems(result); setStatus("ready"); } }).catch((reason: unknown) => {
      if (valid) { setItems([]); setStatus("error"); setError(reason instanceof Error ? reason.message : "Unable to load suggestions."); }
    });
    return () => { valid = false; };
  }, [open, image, source, field.editable, file, options, repository]);
  useEffect(() => { setActive(index => Math.min(index, suggestions.length - 1)); }, [suggestions.length]);
  useLayoutEffect(() => {
    const element = textarea.current;
    if (!element || !editorVisible) return;
    const resize = () => {
      element.setCssProps({ height: "auto" });
      element.setCssProps({ height: `${element.scrollHeight + element.offsetHeight - element.clientHeight}px` });
    };
    resize();
    if (typeof ResizeObserver === "undefined") return;
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => { if (element.clientWidth !== width) { width = element.clientWidth; resize(); } });
    observer.observe(element);
    return () => observer.disconnect();
  }, [draft, editorVisible, field.title?.level]);

  const save = useCallback(async (next: string): Promise<void> => {
    if (cancelled.current || busy.current) return;
    if (next === current) { setEditing(false); setOpen(false); return; }
    busy.current = true; setSaving(true); setOpen(false); setError("");
    try {
      if (field.type === "title" && field.title?.source === "filename") await repository.rename(file, next);
      else await repository.write(file, field.property, next);
      if (mounted.current) setEditing(false);
    } catch (reason) {
      if (mounted.current) { setEditing(true); setError(reason instanceof Error ? reason.message : "Unable to save value."); }
      new Notice(reason instanceof Error ? reason.message : "Unable to save value.");
    } finally { busy.current = false; if (mounted.current) setSaving(false); }
  }, [repository, file, field.type, field.title?.source, field.property, current]);
  const dismiss = useCallback(() => { setOpen(false); if (editing) void save(draft); }, [editing, save, draft]);
  useEffect(() => {
    if ((!open && !editing) || !root.current) return;
    return listenForOutsidePointer(root.current, dismiss);
  }, [open, editing, dismiss]);
  const begin = () => { cancelled.current = false; setDraft(current); setEditing(true); setOpen(true); setActive(-1); setError(""); };
  const imageMenu = () => {
    const menu = new Menu();
    menu.addItem(entry => entry.setTitle("Change image").setIcon("pencil").setDisabled(saving).onClick(begin));
    menu.addSeparator();
    menu.addItem(entry => entry.setTitle("Clear value").setIcon("trash").setWarning(true).setDisabled(saving).onClick(() => { cancelled.current = false; void save(""); }));
    return menu;
  };
  const showImageMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault(); event.stopPropagation();
    imageMenu().showAtMouseEvent(event.nativeEvent);
  };
  const imageKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      event.preventDefault(); event.stopPropagation();
      const rect = event.currentTarget.getBoundingClientRect();
      imageMenu().showAtPosition({ x: rect.left, y: rect.bottom });
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault(); if (!saving) begin();
    }
  };
  const cancel = () => {
    cancelled.current = true; setDraft(current); setOpen(false); setEditing(false); setActive(-1); setError("");
    if (image && !src) input.current?.blur();
  };
  const choose = (item: OptionItem) => {
    setDraft(item.value); setOpen(false); setActive(-1);
    if (image) void save(item.value);
    else textarea.current?.focus();
  };
  const keyDown = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") { event.preventDefault(); cancel(); return; }
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && (open || event.altKey)) {
      event.preventDefault(); setOpen(true);
      setActive(index => event.key === "ArrowDown" ? Math.min(suggestions.length - 1, index + 1) : Math.max(-1, index - 1));
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const selected = open && active >= 0 ? suggestions[active] : undefined;
      if (selected) choose(selected); else void save(draft);
    }
  };
  const headingStyle = image ? undefined : {
    "--property-panels-heading-size": `var(--h${field.title?.level ?? 1}-size, 2em)`,
    "--property-panels-heading-weight": `var(--h${field.title?.level ?? 1}-weight, 600)`,
    "--property-panels-heading-line-height": `var(--h${field.title?.level ?? 1}-line-height, 1.3)`
  } as CSSProperties;
  const combobox = {
    role: "combobox", "aria-autocomplete": "list" as const, "aria-expanded": open,
    "aria-controls": listId, "aria-label": field.label || field.property || (image ? "Image" : "Title"),
    "aria-activedescendant": open && active >= 0 ? `${listId}-${active}` : undefined,
    disabled: saving,
    onFocus: () => { cancelled.current = false; setEditing(true); setOpen(true); },
    onKeyDown: keyDown
  };
  return <div ref={root} className={`property-panels-display-control${image ? " is-image" : " is-title"}`} {...(headingStyle ? { style: headingStyle } : {})}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) dismiss(); }}>
    {image && src && <div className={`property-panels-image-preview${field.image?.height === 0 ? " is-fill" : ""}`}
      id={editorVisible ? undefined : id} {...(field.editable ? {
        tabIndex: 0, role: "button", "aria-label": `Edit ${field.label || field.property || "Image"}`,
        "aria-haspopup": "menu" as const, onContextMenu: showImageMenu, onKeyDown: imageKeyDown
      } : {})}>
      <img key={src} src={src} alt={field.label || field.property} style={{ objectFit: field.image?.fit ?? "contain", height: field.image?.height ? `${field.image.height}px` : "100%" }} />
    </div>}
    {image && !src && !field.editable && <output id={id}>{current ? "Image unavailable" : "—"}</output>}
    {!image && !editorVisible && (field.editable
      ? <button type="button" id={id} className="property-panels-title-edit property-panels-title-surface" onClick={begin} aria-label={`Edit ${field.label || field.property || "Title"}`}>{createElement(`h${field.title?.level ?? 1}`, { className: "property-panels-heading" }, current || "—")}</button>
      : <div id={id} className="property-panels-title-surface">{createElement(`h${field.title?.level ?? 1}`, { className: "property-panels-heading" }, current || "—")}</div>)}
    {editorVisible && <div className="property-panels-suggestion-editor">
      {image
        ? <input {...combobox} type="text" id={id} ref={input} value={draft} placeholder="Search or choose an image…" onChange={event => { setDraft(event.target.value); setActive(-1); setOpen(true); }} />
        : <textarea {...combobox} id={id} ref={textarea} className="property-panels-title-editor property-panels-title-surface" rows={1} value={draft} onChange={event => { setDraft(event.target.value.replace(/[\r\n]+/g, " ")); setActive(-1); setOpen(true); }} />}
      {open && <div id={listId} className="property-panels-options" role="listbox">
        {status === "loading" && <div role="status">Loading…</div>}
        {suggestions.map((item, index) => <div key={item.value} id={`${listId}-${index}`} role="option" aria-selected={active === index}
          className={active === index ? "is-active" : ""} onMouseEnter={() => setActive(index)}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(item)}>
          <span>{item.label}</span>
          {image && <small className="property-panels-image-path">{item.value.replace(/^\[\[|\]\]$/g, "")}</small>}
        </div>)}
        {status !== "loading" && suggestions.length === 0 && <div>No suggestions</div>}
      </div>}
    </div>}
    {error && <div className="property-panels-option-status mod-error" role="alert">{error}</div>}
  </div>;
}
