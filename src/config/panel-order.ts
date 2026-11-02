import type { PanelConfig, PluginSettings } from "../types";
export function orderPanels(panels: PanelConfig[], order: PluginSettings["panelOrder"]): PanelConfig[] {
  // Keep different placement slots in their original positions; reorder within each slot.
  const positions = new Map<string, PanelConfig[]>();
  for (const panel of panels) {
    const list = positions.get(panel.position) ?? [];
    list.push(panel);
    positions.set(panel.position, list);
  }
  for (const [position, list] of positions) {
    const ids = order?.[position as PanelConfig["position"]] ?? [];
    list.sort((a, b) => (ids.includes(a.id) ? ids.indexOf(a.id) : Infinity) - (ids.includes(b.id) ? ids.indexOf(b.id) : Infinity));
  }
  return panels.map(panel => positions.get(panel.position)!.shift()!);
}
