import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useUsers } from '@/features/users/api';
import { fullName } from '@/lib/format';

const NONE = '__none__';

export function UserSelect({
  value,
  onChange,
  placeholder = 'Select user',
  allowNone = true,
  id,
}: {
  value?: string | null;
  onChange: (v: string | null) => void;
  placeholder?: string;
  allowNone?: boolean;
  id?: string;
}) {
  const { data } = useUsers();
  return (
    <Select value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? null : v)}>
      <SelectTrigger id={id}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {allowNone && <SelectItem value={NONE}>Unassigned</SelectItem>}
        {data?.data.map((u) => (
          <SelectItem key={u.id} value={u.id}>
            {fullName(u)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
