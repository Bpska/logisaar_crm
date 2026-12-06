import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { getErrorMessage } from '@/lib/api';
import { useCan } from '@/lib/permissions';
import type { CustomFieldDef } from './api';
import { useCustomFieldValues, useSetCustomFieldValues } from './api';

function FieldInput({ field, value, onChange }: { field: CustomFieldDef; value: unknown; onChange: (v: unknown) => void }) {
  if (field.fieldType === 'boolean') {
    return <Checkbox checked={Boolean(value)} onCheckedChange={(c) => onChange(Boolean(c))} />;
  }
  if (field.fieldType === 'select') {
    return (
      <Select value={(value as string) ?? ''} onValueChange={onChange}>
        <SelectTrigger>
          <SelectValue placeholder="Select..." />
        </SelectTrigger>
        <SelectContent>
          {field.options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  const inputType = field.fieldType === 'number' || field.fieldType === 'currency' ? 'number' : field.fieldType === 'date' ? 'date' : field.fieldType === 'email' ? 'email' : 'text';
  return <Input type={inputType} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} />;
}

/** Custom field values of one record, editable inline with a single "Save" (merge semantics on the API). */
export function CustomFieldsEditor({ entityType, entityId }: { entityType: string; entityId: string }) {
  const { data, isLoading } = useCustomFieldValues(entityType, entityId);
  const save = useSetCustomFieldValues(entityType, entityId);
  const can = useCan();
  const canWrite = can('notes:write');
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (data) {
      setDraft(data.values);
      setDirty(false);
    }
  }, [data]);

  if (isLoading) return <Skeleton className="h-24" />;
  if (!data || data.fields.length === 0) return null;

  const handleSave = async () => {
    try {
      await save.mutateAsync(draft);
      setDirty(false);
      toast.success('Custom fields saved');
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Custom fields</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {data.fields.map((f) => (
          <div key={f.id} className="grid grid-cols-2 items-center gap-3">
            <label className="text-sm text-muted-foreground">{f.label}</label>
            <fieldset disabled={!canWrite}>
              <FieldInput
                field={f}
                value={draft[f.key]}
                onChange={(v) => {
                  setDraft((d) => ({ ...d, [f.key]: v }));
                  setDirty(true);
                }}
              />
            </fieldset>
          </div>
        ))}
        {canWrite && dirty && (
          <div className="flex justify-end">
            <Button size="sm" onClick={handleSave} disabled={save.isPending}>
              Save
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
