import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { TableHead } from '@/components/ui/table';

export function SortableHead({
  field,
  sort,
  onSort,
  children,
  className,
}: {
  field: string;
  sort: string;
  onSort: (field: string) => void;
  children: React.ReactNode;
  className?: string;
}) {
  const active = sort === field || sort === `-${field}`;
  const Icon = !active ? ChevronsUpDown : sort.startsWith('-') ? ArrowDown : ArrowUp;
  return (
    <TableHead className={className} aria-sort={active ? (sort.startsWith('-') ? 'descending' : 'ascending') : 'none'}>
      <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-foreground" onClick={() => onSort(field)}>
        {children}
        <Icon className={`h-3 w-3 ${active ? 'text-foreground' : 'opacity-50'}`} />
      </button>
    </TableHead>
  );
}
