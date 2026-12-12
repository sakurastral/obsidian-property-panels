import { useEffect, useRef, useState } from "react";
import type { OptionItem } from "../types";
import { fuzzyFilter } from "./fuzzy-search";
import { optionDisplayText } from "./wiki-link";
import { listenForOutsidePointer } from "./outside-pointer";

interface Props {
  id: string;
  items: OptionItem[];
  current: string;
  editable: boolean;
  custom: boolean;
  status: "loading" | "ready" | "error";
  error: string;
  write: (value: string | null) => void;
}

export function choices(items: OptionItem[], query: string, current: string, custom: boolean): OptionItem[] {
  const value = query.trim();
  const list = fuzzyFilter(items, value, item => item.label + " " + item.value);
  if (!value && current) return [...list, { value: "", label: "Clear selection" }];
  if (custom && value && value !== current && !items.some(i =>
    [i.value, i.label, optionDisplayText(i.label)].some(s => s.toLowerCase() === value.toLowerCase()))) {
    return [{ value, label: "Add “" + value + "”" }, ...list];
  }
  return list;
}

export function SearchSelect({ id, items, current, editable, custom, status, error, write }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const composing = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const listId = id + "-options";
  const label = optionDisplayText(items.find(item => item.value === current)?.label ?? current);
  const visible = open && editable && status === "ready";
  const rows = visible ? choices(items, query, current, custom) : [];
  const index = Math.min(active, rows.length - 1);
  const dismiss = () => { composing.current = false; setOpen(false); setQuery(""); setActive(-1); };
  useEffect(() => {
    if (open && root.current) return listenForOutsidePointer(root.current, dismiss);
  }, [open]);
  useEffect(() => {
    if (visible && index >= 0) root.current?.ownerDocument.getElementById(listId + "-" + index)?.scrollIntoView({ block: "nearest" });
  }, [index, visible, listId, query]);
  const choose = (row: OptionItem) => {
    dismiss();
    if (row.value !== current) write(row.value || null);
  };
  return <div ref={root} className="property-panels-suggestion-editor property-panels-search-select">
    <input id={id} type="text" role="combobox" autoComplete="off" aria-autocomplete="list"
      disabled={!editable || status !== "ready"} aria-expanded={visible} aria-controls={visible ? listId : undefined}
      aria-activedescendant={visible && index >= 0 ? listId + "-" + index : undefined}
      placeholder={status === "loading" ? "Loading…" : label || "Search…"} value={visible ? query : label}
      onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={dismiss}
      onChange={event => { setOpen(true); setActive(event.target.value.trim() ? 0 : -1); setQuery(event.target.value); }}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={() => { composing.current = false; }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing || composing.current) return;
        if (event.key === "Tab") { dismiss(); return; }
        if (!["Enter", "Escape", "ArrowDown", "ArrowUp"].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        if (event.key === "Escape") dismiss();
        else if (!visible) setOpen(true);
        else if (event.key === "Enter") { const row = rows[index]; if (row) choose(row); }
        else setActive(Math.max(0, Math.min(rows.length - 1, index + (event.key === "ArrowDown" ? 1 : -1))));
      }} />
    {status === "error" && <div role="alert" className="property-panels-option-status mod-error">{error}</div>}
    {visible && <div role="listbox" id={listId} className="property-panels-options" onMouseDown={event => event.preventDefault()}>
      {rows.map((item, i) => <div id={listId + "-" + i} key={item.value} role="option"
        aria-selected={index === i} className={index === i ? "is-active" : ""}
        onMouseEnter={() => setActive(i)} onClick={() => choose(item)}>{optionDisplayText(item.label)}</div>)}
      {!rows.length && <span>No options</span>}
    </div>}
  </div>;
}
