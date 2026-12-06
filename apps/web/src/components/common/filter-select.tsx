import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { humanize } from '@/lib/format';

export function FilterSelect({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value?: string;
  options: readonly string[] | { value: string; label: string }[];
  onChange: (v: string) => void;
  className?: string;
}) {
  const items = (options as readonly (string | { value: string; label: string })[]).map((o) =>
    typeof o === 'string' ? { value: o, label: humanize(o) } : o,
  );
  return (
    <Select value={value || 'all'} onValueChange={onChange}>
      <SelectTrigger className={className ?? 'w-[150px]'} aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All {label.toLowerCase()}</SelectItem>
        {items.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
