import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { UserSelect } from '@/components/common/user-select';
import { getErrorMessage } from '@/lib/api';
import { formatDateTime, humanize } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import type { ActionTypeCatalogueEntry, AutomationAction, SimpleCondition, TriggerCatalogueEntry } from '@/types';
import { useAutomation, useAutomationRuns, useCreateAutomation, useTriggerCatalogue, useActionTypeCatalogue, useUpdateAutomation } from './api';
import { addCondition, buildConditionsPayload, conditionForField, parseConditionsPayload, removeCondition, UNARY_OPS, updateCondition } from './condition-builder';

function ConditionGroupEditor({
  title,
  hint,
  conditions,
  onChange,
  fields,
}: {
  title: string;
  hint: string;
  conditions: SimpleCondition[];
  onChange: (next: SimpleCondition[]) => void;
  fields: TriggerCatalogueEntry['fields'];
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange(addCondition(conditions, fields))} disabled={fields.length === 0}>
          <Plus className="mr-1 h-3.5 w-3.5" /> Add condition
        </Button>
      </div>
      {conditions.length === 0 ? (
        <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">No conditions — always matches.</p>
      ) : (
        <div className="space-y-2">
          {conditions.map((cond, i) => {
            const field = fields.find((f) => f.field === cond.field);
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
                <Select value={cond.field} onValueChange={(v) => onChange(updateCondition(conditions, i, conditionForField(cond, fields.find((f) => f.field === v))))}>
                  <SelectTrigger className="w-44"><SelectValue placeholder="Field" /></SelectTrigger>
                  <SelectContent>
                    {fields.map((f) => (
                      <SelectItem key={f.field} value={f.field}>{f.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={cond.op} onValueChange={(v) => onChange(updateCondition(conditions, i, { op: v as SimpleCondition['op'], value: UNARY_OPS.includes(v as SimpleCondition['op']) ? undefined : cond.value }))}>
                  <SelectTrigger className="w-36"><SelectValue placeholder="Operator" /></SelectTrigger>
                  <SelectContent>
                    {(field?.ops ?? ['eq']).map((op) => (
                      <SelectItem key={op} value={op}>{humanize(op)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!UNARY_OPS.includes(cond.op) &&
                  (field?.options ? (
                    <Select value={String(cond.value ?? '')} onValueChange={(v) => onChange(updateCondition(conditions, i, { value: v }))}>
                      <SelectTrigger className="w-44"><SelectValue placeholder="Value" /></SelectTrigger>
                      <SelectContent>
                        {field.options.map((o) => (
                          <SelectItem key={o} value={o}>{humanize(o)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      className="w-44"
                      placeholder={cond.op === 'in' ? 'comma,separated,values' : 'Value'}
                      value={Array.isArray(cond.value) ? cond.value.join(',') : String(cond.value ?? '')}
                      onChange={(e) => onChange(updateCondition(conditions, i, { value: cond.op === 'in' ? e.target.value.split(',').map((s) => s.trim()).filter(Boolean) : e.target.value }))}
                    />
                  ))}
                <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={() => onChange(removeCondition(conditions, i))}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ActionParamInput({ schema, value, onChange }: { schema: ActionTypeCatalogueEntry['params'][number]; value: unknown; onChange: (v: unknown) => void }) {
  if (schema.type === 'user_picker') return <UserSelect value={(value as string) ?? null} onChange={onChange} placeholder={schema.label} />;
  if (schema.type === 'text') return <Textarea rows={3} placeholder={schema.description ?? schema.label} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} />;
  return <Input placeholder={schema.description ?? schema.label} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} />;
}

function ActionEditor({
  action,
  actionTypes,
  onChange,
  onRemove,
}: {
  action: AutomationAction;
  actionTypes: ActionTypeCatalogueEntry[];
  onChange: (next: AutomationAction) => void;
  onRemove: () => void;
}) {
  const schema = actionTypes.find((t) => t.type === action.type);
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center gap-2">
          <Select value={action.type} onValueChange={(type) => onChange({ type, params: {} })}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Action type" /></SelectTrigger>
            <SelectContent>
              {actionTypes.map((t) => (
                <SelectItem key={t.type} value={t.type}>{t.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="flex-1 text-xs text-muted-foreground">{schema?.description}</p>
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
        {schema && (
          <div className="grid gap-3 sm:grid-cols-2">
            {schema.params.map((p) => (
              <FormField key={p.name} label={p.label + (p.required ? ' *' : '')} htmlFor={`param-${p.name}`}>
                <ActionParamInput schema={p} value={action.params[p.name]} onChange={(v) => onChange({ ...action, params: { ...action.params, [p.name]: v } })} />
              </FormField>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function RunsTab({ automationId }: { automationId: string }) {
  const { data, isLoading, error, refetch } = useAutomationRuns(automationId);
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading) return <Skeleton className="h-40" />;
  if (!data?.data.length) return <EmptyState title="No runs yet" description="This automation hasn't matched any events yet." />;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Status</TableHead>
          <TableHead>Entity</TableHead>
          <TableHead>Started</TableHead>
          <TableHead>Finished</TableHead>
          <TableHead>Error</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.data.map((r) => (
          <TableRow key={r.id}>
            <TableCell><StatusBadge value={r.status} /></TableCell>
            <TableCell className="text-sm text-muted-foreground">{r.entityType ? `${humanize(r.entityType)} ${r.entityId?.slice(0, 8) ?? ''}` : '—'}</TableCell>
            <TableCell className="text-sm text-muted-foreground">{r.startedAt ? formatDateTime(r.startedAt) : '—'}</TableCell>
            <TableCell className="text-sm text-muted-foreground">{r.finishedAt ? formatDateTime(r.finishedAt) : '—'}</TableCell>
            <TableCell className="max-w-xs truncate text-xs text-destructive">{r.error ?? ''}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default function AutomationBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id;
  const navigate = useNavigate();
  const can = useCan();
  const canWrite = can('automations:write');

  const { data: triggers, isLoading: triggersLoading } = useTriggerCatalogue();
  const { data: actionTypes, isLoading: actionTypesLoading } = useActionTypeCatalogue();
  const { data: existing, isLoading: existingLoading, error: existingError } = useAutomation(id);
  const create = useCreateAutomation();
  const update = useUpdateAutomation();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [trigger, setTrigger] = useState('');
  const [allConditions, setAllConditions] = useState<SimpleCondition[]>([]);
  const [anyConditions, setAnyConditions] = useState<SimpleCondition[]>([]);
  const [actions, setActions] = useState<AutomationAction[]>([]);
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    if (!existing) return;
    setName(existing.name);
    setDescription(existing.description ?? '');
    setTrigger(existing.trigger);
    const parsed = parseConditionsPayload(existing.conditions);
    setAllConditions(parsed.all);
    setAnyConditions(parsed.any);
    setActions(existing.actions.length ? existing.actions.map((a) => ({ type: a.type, params: a.params })) : []);
    setIsActive(existing.isActive);
  }, [existing]);

  useEffect(() => {
    if (isNew && !trigger && triggers?.[0]) setTrigger(triggers[0].trigger);
  }, [isNew, trigger, triggers]);

  if (!isNew && existingError) return <ErrorState error={existingError} onRetry={() => undefined} />;
  if ((!isNew && existingLoading) || triggersLoading || actionTypesLoading) return <Skeleton className="h-96" />;

  const triggerEntry = triggers?.find((t) => t.trigger === trigger);
  const fields = triggerEntry?.fields ?? [];

  const onTriggerChange = (next: string) => {
    setTrigger(next);
    setAllConditions([]);
    setAnyConditions([]);
  };

  const save = () => {
    if (!name.trim()) {
      toast.error('Name is required');
      return;
    }
    if (actions.length === 0) {
      toast.error('Add at least one action');
      return;
    }
    const dto = { name: name.trim(), description: description.trim() || undefined, trigger, conditions: buildConditionsPayload(allConditions, anyConditions), actions, isActive };
    if (isNew) {
      create.mutate(dto, {
        onSuccess: (a) => {
          toast.success('Automation created');
          navigate(`/automations/${a.id}`, { replace: true });
        },
        onError: (e) => toast.error(getErrorMessage(e)),
      });
    } else {
      update.mutate({ id: id!, dto }, { onSuccess: () => toast.success('Automation saved'), onError: (e) => toast.error(getErrorMessage(e)) });
    }
  };

  const form = (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-base">Details</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <FormField label="Name" htmlFor="automation-name">
            <Input id="automation-name" value={name} onChange={(e) => setName(e.target.value)} disabled={!canWrite} placeholder="e.g. New website lead → welcome email" />
          </FormField>
          <FormField label="Description" htmlFor="automation-desc">
            <Textarea id="automation-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} disabled={!canWrite} />
          </FormField>
          <FormField label="Trigger" htmlFor="automation-trigger">
            <Select value={trigger} onValueChange={onTriggerChange} disabled={!canWrite}>
              <SelectTrigger id="automation-trigger"><SelectValue /></SelectTrigger>
              <SelectContent>
                {triggers?.map((t) => (
                  <SelectItem key={t.trigger} value={t.trigger}>{t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <div className="flex items-center gap-2">
            <Checkbox id="automation-active" checked={isActive} onCheckedChange={(v) => setIsActive(v === true)} disabled={!canWrite} />
            <label htmlFor="automation-active" className="text-sm">Active</label>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Conditions</CardTitle></CardHeader>
        <CardContent className="space-y-6">
          <ConditionGroupEditor title="ALL of these must match" hint="Every condition below must be true." conditions={allConditions} onChange={setAllConditions} fields={fields} />
          <ConditionGroupEditor title="ANY of these must match" hint="At least one condition below must be true (leave empty to skip)." conditions={anyConditions} onChange={setAnyConditions} fields={fields} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Actions</CardTitle>
          {canWrite && (
            <Button type="button" variant="outline" size="sm" onClick={() => setActions([...actions, { type: actionTypes?.[0]?.type ?? 'notify', params: {} }])}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Add action
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {actions.length === 0 ? (
            <EmptyState title="No actions yet" description="Add at least one action to run when this automation matches." />
          ) : (
            actions.map((a, i) => (
              <ActionEditor
                key={i}
                action={a}
                actionTypes={actionTypes ?? []}
                onChange={(next) => setActions(actions.map((x, idx) => (idx === i ? next : x)))}
                onRemove={() => setActions(actions.filter((_, idx) => idx !== i))}
              />
            ))
          )}
        </CardContent>
      </Card>

      {canWrite && (
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => navigate('/automations')}>Cancel</Button>
          <Button onClick={save} disabled={create.isPending || update.isPending}>
            {isNew ? 'Create automation' : 'Save changes'}
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <div>
      <PageHeader
        title={isNew ? 'New automation' : (existing?.name ?? 'Automation')}
        description="Trigger → conditions → actions. Conditions mirror exactly what the engine checks."
        actions={existing && <Badge variant={existing.isActive ? 'success' : 'secondary'}>{existing.isActive ? 'Active' : 'Inactive'}</Badge>}
      />
      {isNew ? (
        form
      ) : (
        <Tabs defaultValue="builder">
          <TabsList>
            <TabsTrigger value="builder">Builder</TabsTrigger>
            <TabsTrigger value="runs">Runs</TabsTrigger>
          </TabsList>
          <TabsContent value="builder">{form}</TabsContent>
          <TabsContent value="runs">{id && <RunsTab automationId={id} />}</TabsContent>
        </Tabs>
      )}
    </div>
  );
}
