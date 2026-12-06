import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckSquare, Contact, FileText, FolderKanban, Loader2, MessageSquare, Search, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { SEARCH_MIN_LENGTH, useGlobalSearch } from '@/features/search/api';
import { buildPaletteSections, flattenSections, isPaletteShortcut, paletteKeyAction, type PaletteItem, type PaletteItemKind } from '@/features/search/palette-model';
import { useDebounce } from '@/lib/hooks';
import { NAV_ITEMS } from '@/lib/nav';
import { useCan } from '@/lib/permissions';

const KIND_ICONS: Record<Exclude<PaletteItemKind, 'page'>, LucideIcon> = {
  lead: UserPlus,
  client: Users,
  contact: Contact,
  project: FolderKanban,
  task: CheckSquare,
  invoice: FileText,
  message: MessageSquare,
};
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * Global Cmd/Ctrl+K command palette (mounted once in the app shell). Pages are filtered locally;
 * records come from ONE `GET /search` call, grouped by entity type. Arrow keys move (wrapping),
 * Home/End jump to the ends, PageUp/PageDown jump between groups, Enter opens the active item.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const dq = useDebounce(q, 200);
  const navigate = useNavigate();
  const can = useCan();
  const { data, isFetching } = useGlobalSearch(dq);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPaletteShortcut(e)) return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const pages = useMemo(() => NAV_ITEMS.filter((n) => !n.permission || can(n.permission)), [can]);
  const searchable = dq.trim().length >= SEARCH_MIN_LENGTH;
  const sections = useMemo(() => buildPaletteSections(q, pages, searchable ? data?.groups : undefined), [q, pages, searchable, data]);
  const items = useMemo(() => flattenSections(sections), [sections]);
  const activeIndex = items.length ? Math.min(active, items.length - 1) : -1;

  // New results: start again from the top.
  useEffect(() => setActive(0), [q, data]);

  const close = () => {
    setOpen(false);
    setQ('');
    setActive(0);
  };
  const go = (item: PaletteItem) => {
    close();
    navigate(item.url);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const action = paletteKeyAction(e.key, activeIndex, sections);
    if (!action) return;
    e.preventDefault(); // cmdk skips its own handling for prevented events
    if (action.type === 'move') setActive(action.index);
    else go(action.item);
  };

  return (
    <>
      <Button variant="outline" className="h-9 w-full max-w-sm justify-start gap-2 text-muted-foreground" onClick={() => setOpen(true)} aria-label="Open search">
        <Search />
        <span className="flex-1 text-left font-normal">Search...</span>
        <kbd className="hidden rounded border bg-muted px-1.5 text-[10px] font-medium sm:inline">{isMac ? '⌘ K' : 'Ctrl K'}</kbd>
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={(o) => (o ? setOpen(true) : close())}
        commandProps={{
          value: items[activeIndex]?.value ?? '',
          onValueChange: (v) => {
            const i = items.findIndex((it) => it.value === v);
            if (i >= 0) setActive(i);
          },
          onKeyDown,
          loop: true,
        }}
      >
        <CommandInput placeholder="Search leads, clients, projects, invoices... or jump to a page" value={q} onValueChange={setQ} />
        <CommandList>
          {!items.length && !isFetching && <CommandEmpty>{searchable ? 'No results found.' : 'Type at least 2 characters to search records.'}</CommandEmpty>}
          {isFetching && !items.length && (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Searching...
            </div>
          )}
          {sections.map((section) => (
            <CommandGroup key={section.key} heading={section.heading}>
              {section.items.map((item) => {
                const Icon = item.kind === 'page' ? (NAV_ITEMS.find((n) => n.to === item.url)?.icon ?? Search) : KIND_ICONS[item.kind];
                return (
                  <CommandItem key={item.value} value={item.value} onSelect={() => go(item)} data-testid={`palette-item-${item.value}`}>
                    <Icon />
                    <span className="truncate">{item.label}</span>
                    {item.sublabel && <span className="ml-auto truncate pl-2 text-xs text-muted-foreground">{item.sublabel}</span>}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          ))}
        </CommandList>
        <div className="flex items-center gap-3 border-t px-3 py-2 text-[11px] text-muted-foreground">
          <span>↑↓ navigate</span>
          <span>PgUp/PgDn groups</span>
          <span>↵ open</span>
          <span className="ml-auto">Esc close</span>
        </div>
      </CommandDialog>
    </>
  );
}
