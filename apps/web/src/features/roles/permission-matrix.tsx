import { useEffect, useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ErrorState } from '@/components/common/empty-state';
import { getErrorMessage } from '@/lib/api';
import { humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PermissionDef } from './api';
import { usePermissionCatalogue, useRolePermissions, useRoles, useSaveRolePermissions } from './api';

const ACTION_ORDER = ['read', 'write', 'delete', 'manage', 'import'];

/** Pure: catalogue -> rows per resource, columns per action (ordered). */
export function buildMatrix(catalogue: PermissionDef[]) {
  const actions = [...new Set(catalogue.map((p) => p.action))].sort((a, b) => {
    const ia = ACTION_ORDER.indexOf(a);
    const ib = ACTION_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });
  const byResource = new Map<string, Map<string, PermissionDef>>();
  for (const p of catalogue) {
    if (!byResource.has(p.resource)) byResource.set(p.resource, new Map());
    byResource.get(p.resource)!.set(p.action, p);
  }
  const resources = [...byResource.keys()].sort();
  return { actions, resources, cell: (resource: string, action: string) => byResource.get(resource)?.get(action) };
}

interface MatrixProps {
  catalogue: PermissionDef[];
  value: Set<string>;
  onChange?: (next: Set<string>) => void;
  readOnly?: boolean;
}

/** Resource x action checkbox grid. Clicking a resource name toggles its whole row. */
export function PermissionMatrix({ catalogue, value, onChange, readOnly }: MatrixProps) {
  const { actions, resources, cell } = useMemo(() => buildMatrix(catalogue), [catalogue]);
  const toggle = (ids: string[], on: boolean) => {
    if (readOnly || !onChange) return;
    const next = new Set(value);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    onChange(next);
  };
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Module</TableHead>
            {actions.map((a) => (
              <TableHead key={a} className="text-center">
                {humanize(a)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {resources.map((r) => {
            const rowIds = actions.map((a) => cell(r, a)?.id).filter((x): x is string => !!x);
            const allOn = rowIds.every((id) => value.has(id));
            return (
              <TableRow key={r}>
                <TableCell>
                  <button
                    type="button"
                    className={cn('font-medium', !readOnly && 'hover:underline')}
                    disabled={readOnly}
                    onClick={() => toggle(rowIds, !allOn)}
                    aria-label={`Toggle all ${humanize(r)} permissions`}
                  >
                    {humanize(r)}
                  </button>
                </TableCell>
                {actions.map((a) => {
                  const p = cell(r, a);
                  return (
                    <TableCell key={a} className="text-center">
                      {p ? (
                        <Checkbox
                          aria-label={p.key}
                          checked={value.has(p.id)}
                          disabled={readOnly}
                          onCheckedChange={(c) => toggle([p.id], c === true)}
                        />
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** Settings > Roles & Permissions: pick a role, edit its matrix, save. */
export function RolesPermissionsPanel() {
  const roles = useRoles();
  const catalogue = usePermissionCatalogue();
  const [roleId, setRoleId] = useState<string | undefined>();
  const selected = roles.data?.data.find((r) => r.id === roleId) ?? roles.data?.data[0];
  const perms = useRolePermissions(selected?.id);
  const save = useSaveRolePermissions(selected?.id ?? '');
  const [draft, setDraft] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (perms.data) setDraft(new Set(perms.data.permissionIds));
  }, [perms.data]);

  if (roles.error || catalogue.error) return <ErrorState error={roles.error ?? catalogue.error} onRetry={() => void roles.refetch()} />;
  if (roles.isLoading || catalogue.isLoading || !roles.data || !catalogue.data) return <Skeleton className="h-64" />;
  const editable = perms.data?.editable ?? false;
  const dirty = !!perms.data && (draft.size !== perms.data.permissionIds.length || perms.data.permissionIds.some((id) => !draft.has(id)));

  return (
    <div className="grid gap-4 lg:grid-cols-[220px,1fr]">
      <Card className="h-fit">
        <CardContent className="space-y-1 p-2">
          {roles.data.data.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRoleId(r.id)}
              className={cn('flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-muted', selected?.id === r.id && 'bg-muted font-medium')}
            >
              <span>{humanize(r.name)}</span>
              {r.isSystem && <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-label="System role" />}
            </button>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              {humanize(selected?.name)}
              {selected?.isSystem && <Badge variant="secondary">System</Badge>}
              {!editable && perms.data && <Badge variant="outline">Read-only</Badge>}
            </CardTitle>
            {editable && (
              <div className="flex gap-2">
                <Button variant="outline" disabled={!dirty} onClick={() => perms.data && setDraft(new Set(perms.data.permissionIds))}>
                  Reset
                </Button>
                <Button
                  disabled={!dirty || save.isPending}
                  onClick={() => save.mutate([...draft], { onSuccess: () => toast.success('Permissions saved'), onError: (e) => toast.error(getErrorMessage(e)) })}
                >
                  Save permissions
                </Button>
              </div>
            )}
          </div>
          <CardDescription>
            {selected?.description ?? ''}
            {!editable && selected?.isSystem ? ' System roles can only be changed by the Super Admin (owner); the owner role always has every permission.' : ''}
            {' '}Manage on Leads / Projects / Tasks lets a restricted role (sales, developer) see every record, not only their own.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {perms.isLoading ? <Skeleton className="h-64" /> : <PermissionMatrix catalogue={catalogue.data} value={draft} onChange={setDraft} readOnly={!editable} />}
        </CardContent>
      </Card>
    </div>
  );
}
