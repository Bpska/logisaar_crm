import { describe, expect, it } from 'vitest';
import type { SearchResultGroup } from '@logisaar/shared-types';
import { buildPaletteSections, flattenSections, isPaletteShortcut, jumpSection, moveActive, paletteKeyAction } from './palette-model';

const groups: SearchResultGroup[] = [
  { type: 'client', label: 'Clients', items: [{ id: 'c1', type: 'client', title: 'CarePlus', subtitle: 'active', url: '/clients/c1' }] },
  { type: 'project', label: 'Projects', items: [] },
  {
    type: 'invoice',
    label: 'Invoices',
    items: [
      { id: 'i1', type: 'invoice', title: 'INV-1', subtitle: null, url: '/invoices/i1' },
      { id: 'i2', type: 'invoice', title: 'INV-2', subtitle: null, url: '/invoices/i2' },
    ],
  },
];
const pages = [
  { to: '/', label: 'Dashboard' },
  { to: '/clients', label: 'Clients' },
];

describe('buildPaletteSections', () => {
  it('puts matching pages first, then non-empty backend groups in order', () => {
    const sections = buildPaletteSections('cli', pages, groups);
    expect(sections.map((s) => [s.key, s.heading, s.items.length])).toEqual([
      ['pages', 'Pages', 1],
      ['client', 'Clients', 1],
      ['invoice', 'Invoices', 2],
    ]);
    expect(sections[1]!.items[0]).toEqual({ value: 'client:c1', kind: 'client', label: 'CarePlus', sublabel: 'active', url: '/clients/c1' });
  });

  it('omits the Pages section when nothing matches, and handles missing groups', () => {
    expect(buildPaletteSections('zzz', pages, undefined)).toEqual([]);
    expect(buildPaletteSections('', pages, undefined)[0]!.items).toHaveLength(2);
  });
});

describe('keyboard navigation', () => {
  const sections = buildPaletteSections('cli', pages, groups); // [page, client, inv1, inv2]
  const items = flattenSections(sections);

  it('moves with wrap-around', () => {
    expect(moveActive(0, 1, 4)).toBe(1);
    expect(moveActive(3, 1, 4)).toBe(0);
    expect(moveActive(0, -1, 4)).toBe(3);
    expect(moveActive(-1, 1, 4)).toBe(0);
    expect(moveActive(-1, -1, 4)).toBe(3);
    expect(moveActive(2, 1, 0)).toBe(-1);
  });

  it('jumps between groups with PageDown/PageUp', () => {
    expect(jumpSection(sections, 0, 1)).toBe(1); // pages -> clients
    expect(jumpSection(sections, 1, 1)).toBe(2); // clients -> invoices
    expect(jumpSection(sections, 3, 1)).toBe(0); // invoices -> wraps to pages
    expect(jumpSection(sections, 3, -1)).toBe(1); // inside invoices -> clients
    expect(jumpSection([], 0, 1)).toBe(-1);
  });

  it('maps keys to actions', () => {
    expect(paletteKeyAction('ArrowDown', 0, sections)).toEqual({ type: 'move', index: 1 });
    expect(paletteKeyAction('ArrowUp', 0, sections)).toEqual({ type: 'move', index: 3 });
    expect(paletteKeyAction('End', 0, sections)).toEqual({ type: 'move', index: 3 });
    expect(paletteKeyAction('Home', 2, sections)).toEqual({ type: 'move', index: 0 });
    expect(paletteKeyAction('PageDown', 1, sections)).toEqual({ type: 'move', index: 2 });
    expect(paletteKeyAction('Enter', 2, sections)).toEqual({ type: 'select', item: items[2] });
    expect(paletteKeyAction('Enter', -1, sections)).toBeNull();
    expect(paletteKeyAction('a', 0, sections)).toBeNull();
    expect(paletteKeyAction('Home', 0, [])).toBeNull();
  });

  it('recognises Cmd+K and Ctrl+K only', () => {
    const k = { key: 'k', metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
    expect(isPaletteShortcut({ ...k, ctrlKey: true })).toBe(true);
    expect(isPaletteShortcut({ ...k, metaKey: true, key: 'K' })).toBe(true);
    expect(isPaletteShortcut(k)).toBe(false);
    expect(isPaletteShortcut({ ...k, ctrlKey: true, shiftKey: true })).toBe(false);
    expect(isPaletteShortcut({ ...k, ctrlKey: true, key: 'j' })).toBe(false);
  });
});
