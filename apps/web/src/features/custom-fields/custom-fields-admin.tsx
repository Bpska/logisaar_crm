import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ErrorState } from '@/components/common/empty-state';
import { FormField } from '@/components/common/form-field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/api';
import { useCan } from '@/lib/permissions';
import { humanize } from '@/lib/format';
import type { CustomFieldType } from './api';
import { useCreateCustomFieldDefinition, useCustomFieldDefinitions, useDeleteCustomFieldDefinition } from './api';

const ENTITY_TYPES = ['lead', 'client', 'contact', 'company', 'deal', 'project', 'task', 'proposal', 'invoice'];
const FIELD_TYPES: CustomFieldType[] = ['text', 'textarea', 'number', 'currency', 'date', 'boolean', 'select', 'multi_select', 'url', 'email', 'phone'];

export function CustomFieldsAdmin() {
  const can = useCan();
  const canManage = can('settings:write');
  const [entityFilter, setEntityFilter] = useState<string>('lead');
  const { data, isLoading, error, refetch } = useCustomFieldDefinitions(entityFilter);
  const create = useCreateCustomFieldDefinition();
  const remove = useDeleteCustomFieldDefinition();

  const [key, setKey] = useState('');
  const [label, setLabel] = useState('');
  const [fieldType, setFieldType] = useState<CustomFieldType>('text');
  const [optionsCsv, setOptionsCsv] = useState('');
  const [isRequired, setIsRequired] = useState(false);

  const resetForm = () => {
    setKey('');
    setLabel('');
    setFieldType('text');
    setOptionsCsv('');
    setIsRequired(false);
  };

  const onCreate = () => {
    const options =
      fieldType === 'select' || fieldType === 'multi_select'
        ? optionsCsv
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean)
            .map((v) => ({ value: v.toLowerCase().replace(/\s+/g, '_'), label: v }))
        : undefined;
    create.mutate(
      { entityType: entityFilter, key, label, fieldType, options, isRequired },
      {
        onSuccess: () => {
          toast.success(`Custom field "${label}" added`);
          resetForm();
        },
        onError: (e) => toast.error(getErrorMessage(e)),
      },
    );
  };

  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-[1fr_1.1fr]">
      <Card className="h-fit">
        <CardHeader>
          <CardTitle className="text-base">Add a custom field</CardTitle>
          <CardDescription>Per-record fields shown on the record's detail page and available in filters.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <FormField label="Applies to" htmlFor="cf-entity">
            <Select value={entityFilter} onValueChange={setEntityFilter}>
              <SelectTrigger id="cf-entity">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ENTITY_TYPES.map((e) => (
                  <SelectItem key={e} value={e}>
                    {humanize(e)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Key" htmlFor="cf-key" hint="snake_case, used internally">
            <Input id="cf-key" value={key} onChange={(e) => setKey(e.target.value)} placeholder="budget_range" disabled={!canManage} />
          </FormField>
          <FormField label="Label" htmlFor="cf-label">
            <Input id="cf-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Budget range" disabled={!canManage} />
          </FormField>
          <FormField label="Type" htmlFor="cf-type">
            <Select value={fieldType} onValueChange={(v) => setFieldType(v as CustomFieldType)}>
              <SelectTrigger id="cf-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FIELD_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {humanize(t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          {(fieldType === 'select' || fieldType === 'multi_select') && (
            <FormField label="Options" htmlFor="cf-options" hint="Comma-separated">
              <Input id="cf-options" value={optionsCsv} onChange={(e) => setOptionsCsv(e.target.value)} placeholder="Small, Medium, Large" disabled={!canManage} />
            </FormField>
          )}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={isRequired} onCheckedChange={(c) => setIsRequired(Boolean(c))} disabled={!canManage} />
            Required
          </label>
          <Button disabled={!canManage || !key || !label || create.isPending} onClick={onCreate}>
            {create.isPending ? 'Adding…' : 'Add field'}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{humanize(entityFilter)} fields</CardTitle>
        </CardHeader>
        {error ? (
          <CardContent>
            <ErrorState error={error} onRetry={() => refetch()} />
          </CardContent>
        ) : isLoading ? (
          <CardContent>
            <Skeleton className="h-40" />
          </CardContent>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Label</TableHead>
                <TableHead>Key</TableHead>
                <TableHead>Type</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.data.length ? (
                data.data.map((f) => (
                  <TableRow key={f.id}>
                    <TableCell>
                      {f.label} {f.isRequired && <Badge variant="secondary">required</Badge>}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{f.key}</TableCell>
                    <TableCell>{humanize(f.fieldType)}</TableCell>
                    <TableCell className="text-right">
                      {canManage && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (!window.confirm(`Delete the "${f.label}" field? Existing values will be lost.`)) return;
                            remove.mutate(f.id, { onSuccess: () => toast.success('Field deleted'), onError: (e) => toast.error(getErrorMessage(e)) });
                          }}
                        >
                          Delete
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-sm text-muted-foreground">
                    No custom fields for {humanize(entityFilter)} yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
