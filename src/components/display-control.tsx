import { createElement, useEffect, useRef, useState } from "react";
import { Notice, type TFile } from "obsidian";
import type { PropertyFieldConfig, PropertyValue } from "../types";
import type { PropertyRepository } from "../properties/property-repository";

export function DisplayControl({ id, field, value, file, repository, write }: {
  id: string; field: PropertyFieldConfig; value: PropertyValue; file: TFile;
  repository: PropertyRepository; write: (value: PropertyValue) => void;
}) {
  const current = value == null ? "" : String(value);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(current);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);
  const busy = useRef(false);
  useEffect(() => { if (!editing) setDraft(current); }, [current, editing]);
  useEffect(() => { if (editing) input.current?.select(); }, [editing]);
  const save = async () => {
    if (cancelled.current || busy.current) return;
    busy.current = true; setSaving(true);
    try {
      if (field.type === "title" && field.title?.source === "filename") await repository.rename(file, draft);
      else write(draft);
      setEditing(false);
    } catch (error) { new Notice(error instanceof Error ? error.message : "Unable to save title."); }
    finally { busy.current = false; setSaving(false); }
  };
  const begin = () => { cancelled.current = false; setDraft(current); setEditing(true); };
  if (editing) return <input id={id} ref={input} value={draft} disabled={saving} aria-label={field.label || field.property || "Title"}
    onChange={event => setDraft(event.target.value)} onBlur={() => void save()}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === "Enter") { event.preventDefault(); void save(); }
      if (event.key === "Escape") { event.preventDefault(); cancelled.current = true; setEditing(false); }
    }} />;
  if (field.type === "image") {
    const src = repository.imageSource(file, value);
    const image = src ? <img key={src} src={src} alt={field.label || field.property} style={{ objectFit: field.image?.fit ?? "contain", height: field.image?.height ? `${field.image.height}px` : "100%" }} /> : <span>{current ? "Image unavailable" : "Choose an image"}</span>;
    return field.editable ? <button type="button" id={id} className={`property-panels-image${field.image?.height === 0 ? " is-fill" : ""}`} onClick={begin} aria-label={`Edit ${field.label || field.property}`}>{image}</button> : <div id={id} className={`property-panels-image${field.image?.height === 0 ? " is-fill" : ""}`}>{image}</div>;
  }
  const heading = createElement(`h${field.title?.level ?? 1}`, { className: "property-panels-heading" }, current || "—");
  return field.editable ? <button type="button" id={id} className="property-panels-title-edit" onClick={begin} aria-label={`Edit ${field.label || field.property || "Title"}`}>{heading}</button> : <div id={id}>{heading}</div>;
}
