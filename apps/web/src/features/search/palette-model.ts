/**
 * Pure model behind the Cmd/Ctrl+K command palette: section building, keyboard navigation and the
 * global shortcut. Kept framework-free so it is unit-tested in palette-model.test.ts.
 */
import type { SearchEntityType, SearchResultGroup } from '@logisaar/shared-types';

export type PaletteItemKind = 'page' | SearchEntityType;

export interface PaletteItem {
  /** Unique cmdk value. */
  value: string;
  kind: PaletteItemKind;
  label: string;
  sublabel: string | null;
  url: string;
}

export interface PaletteSection {
  key: string;
  heading: string;
  items: PaletteItem[];
}

export interface PalettePage {
  to: string;
  label: string;
}

/** Pages (filtered by the typed text) first, then the backend's groups in the order received. */
export function buildPaletteSections(q: string, pages: readonly PalettePage[], groups: readonly SearchResultGroup[] | undefined): PaletteSection[] {
  const needle = q.trim().toLowerCase();
  const sections: PaletteSection[] = [];
  const matchingPages = pages.filter((p) => p.label.toLowerCase().includes(needle));
  if (matchingPages.length) {
    sections.push({
      key: 'pages',
      heading: 'Pages',
      items: matchingPages.map((p) => ({ value: `page:${p.to}`, kind: 'page', label: p.label, sublabel: null, url: p.to })),
    });
  }
  for (const g of groups ?? []) {
    if (!g.items.length) continue;
    sections.push({
      key: g.type,
      heading: g.label,
      items: g.items.map((i) => ({ value: `${i.type}:${i.id}`, kind: i.type, label: i.title, sublabel: i.subtitle, url: i.url })),
    });
  }
  return sections;
}

export function flattenSections(sections: readonly PaletteSection[]): PaletteItem[] {
  return sections.flatMap((s) => s.items);
}

/** Arrow navigation with wrap-around; -1 means "nothing active". */
export function moveActive(index: number, delta: number, count: number): number {
  if (count <= 0) return -1;
  if (index < 0) return delta >= 0 ? 0 : count - 1;
  return (((index + delta) % count) + count) % count;
}

/** PageDown/PageUp: jump to the first item of the next/previous section (wraps). */
export function jumpSection(sections: readonly PaletteSection[], index: number, direction: 1 | -1): number {
  const starts: number[] = [];
  let offset = 0;
  for (const s of sections) {
    if (s.items.length) starts.push(offset);
    offset += s.items.length;
  }
  if (!starts.length) return -1;
  // Section containing `index` (or before the first one).
  let current = -1;
  for (let i = 0; i < starts.length; i++) if (index >= starts[i]!) current = i;
  const next = current === -1 ? (direction === 1 ? 0 : starts.length - 1) : (current + direction + starts.length) % starts.length;
  return starts[next]!;
}

export type PaletteKeyAction = { type: 'move'; index: number } | { type: 'select'; item: PaletteItem } | null;

/** Maps a key press inside the palette to an action (null = let cmdk/the input handle it). */
export function paletteKeyAction(key: string, index: number, sections: readonly PaletteSection[]): PaletteKeyAction {
  const items = flattenSections(sections);
  switch (key) {
    case 'ArrowDown':
      return { type: 'move', index: moveActive(index, 1, items.length) };
    case 'ArrowUp':
      return { type: 'move', index: moveActive(index, -1, items.length) };
    case 'Home':
      return items.length ? { type: 'move', index: 0 } : null;
    case 'End':
      return items.length ? { type: 'move', index: items.length - 1 } : null;
    case 'PageDown':
      return { type: 'move', index: jumpSection(sections, index, 1) };
    case 'PageUp':
      return { type: 'move', index: jumpSection(sections, index, -1) };
    case 'Enter': {
      const item = items[index];
      return item ? { type: 'select', item } : null;
    }
    default:
      return null;
  }
}

/** Cmd+K (macOS) / Ctrl+K (elsewhere), without Shift/Alt. */
export function isPaletteShortcut(e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>): boolean {
  return e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey;
}
