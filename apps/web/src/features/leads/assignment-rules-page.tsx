import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { LEAD_SOURCES, SERVICE_TYPES } from '@logisaar/shared-types';
import type { AssignmentStrategy, LeadAssignmentRuleDto, LeadSource, ServiceType } from '@logisaar/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { TableSkeleton } from '@/components/common/table-skeleton';
import { UserSelect } from '@/components/common/user-select';
import { getErrorMessage } from '@/lib/api';
import { formatINR, fullName, humanize } from '@/lib/format';
import type { AssignmentRuleInput } from './api';
import { useAssignmentRules, useDeleteAssignmentRule, useSaveAssignmentRule, useTeams } from './api';

const DEFAULT_TEAM = '__default__';

function toggle<T>(list: T[] | undefined, v: T): T[] {
  const s = new Set(list ?? []);
  if (s.has(v)) s.delete(v);
  else s.add(v);
  return [...s];
}

function describeConditions(r: LeadAssignmentRuleDto): string {
  const c = r.conditions;
  const parts: string[] = [];
  if (c.sources?.length) parts.push(`source: ${c.sources.map(humanize).join(', ')}`);
  if (c.services?.length) parts.push(`service: ${c.services.map(humanize).join(', ')}`);
  if (c.minBudget) parts.push(`budget ≥ ${formatINR(c.minBudget)}`);
  if (c.maxBudget) parts.push(`budget ≤ ${formatINR(c.maxBudget)}`);
  return parts.join(' · ') || 'Every lead';
}

function RuleDialog({ rule, open, onOpenChange }: { rule: LeadAssignmentRuleDto | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const save = useSaveAssignmentRule();
  const teams = useTeams();
  const [form, setForm] = useState<AssignmentRuleInput>(() =>
    rule
      ? { name: rule.name, strategy: rule.strategy, priority: rule.priority, isActive: rule.isActive, conditions: rule.conditions, targetTeamId: rule.targetTeamId, targetUserId: rule.targetUserId }
      : { name: '', strategy: 'round_robin', priority: 100, isActive: true, conditions: {}, targetTeamId: null, targetUserId: null },
  );
  const set = (patch: AssignmentRuleInput) => setForm((f) => ({ ...f, ...patch }));
  const cond = form.conditions ?? {};

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{rule ? 'Edit rule' : 'New assignment rule'}</DialogTitle>
        </DialogHeader>
        <form
          id="rule-form"
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const cleaned = { ...cond, minBudget: cond.minBudget || undefined, maxBudget: cond.maxBudget || undefined };
            save.mutate(
              { ...form, conditions: cleaned, ...(rule ? { id: rule.id } : {}) },
              { onSuccess: () => (toast.success('Rule saved'), onOpenChange(false)), onError: (err) => toast.error(getErrorMessage(err)) },
            );
          }}
        >
          <FormField label="Name" htmlFor="rule-name">
            <Input id="rule-name" required value={form.name ?? ''} onChange={(e) => set({ name: e.target.value })} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Strategy" htmlFor="rule-strategy">
              <Select value={form.strategy} onValueChange={(v) => set({ strategy: v as AssignmentStrategy })}>
                <SelectTrigger id="rule-strategy">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="round_robin">Round robin (team)</SelectItem>
                  <SelectItem value="rule">Fixed assignee</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Priority (lower first)" htmlFor="rule-priority">
              <Input id="rule-priority" type="number" min={0} value={form.priority ?? 100} onChange={(e) => set({ priority: Number(e.target.value) })} />
            </FormField>
          </div>
          {form.strategy === 'rule' ? (
            <div className="space-y-1.5">
              <Label>Assign to</Label>
              <UserSelect value={form.targetUserId ?? null} onChange={(v) => set({ targetUserId: v })} placeholder="Choose a user" />
            </div>
          ) : (
            <FormField label="Team" htmlFor="rule-team" hint="Leads cycle through active members of this team.">
              <Select value={form.targetTeamId ?? DEFAULT_TEAM} onValueChange={(v) => set({ targetTeamId: v === DEFAULT_TEAM ? null : v })}>
                <SelectTrigger id="rule-team">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={DEFAULT_TEAM}>Sales team (default)</SelectItem>
                  {teams.data?.data.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          )}
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Only when (leave empty for every lead)</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {LEAD_SOURCES.map((s) => (
                <label key={s} className="flex items-center gap-1.5 text-sm">
                  <Checkbox checked={!!cond.sources?.includes(s)} onCheckedChange={() => set({ conditions: { ...cond, sources: toggle<LeadSource>(cond.sources, s) } })} />
                  {humanize(s)}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {SERVICE_TYPES.map((s) => (
                <label key={s} className="flex items-center gap-1.5 text-sm">
                  <Checkbox checked={!!cond.services?.includes(s)} onCheckedChange={() => set({ conditions: { ...cond, services: toggle<ServiceType>(cond.services, s) } })} />
                  {humanize(s)}
                </label>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input aria-label="Minimum budget" placeholder="Min budget (INR)" inputMode="numeric" value={cond.minBudget ?? ''} onChange={(e) => set({ conditions: { ...cond, minBudget: e.target.value.replace(/[^\d.]/g, '') } })} />
              <Input aria-label="Maximum budget" placeholder="Max budget (INR)" inputMode="numeric" value={cond.maxBudget ?? ''} onChange={(e) => set({ conditions: { ...cond, maxBudget: e.target.value.replace(/[^\d.]/g, '') } })} />
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={form.isActive ?? true} onCheckedChange={(c) => set({ isActive: c === true })} /> Active
          </label>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="rule-form" disabled={save.isPending || !form.name?.trim()}>
            Save rule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function AssignmentRulesPage() {
  const { data, isLoading, error, refetch } = useAssignmentRules();
  const del = useDeleteAssignmentRule();
  const [editing, setEditing] = useState<LeadAssignmentRuleDto | null>(null);
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState<LeadAssignmentRuleDto | null>(null);

  return (
    <div>
      <Link to="/leads" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Leads
      </Link>
      <PageHeader
        title="Lead assignment rules"
        description="New leads (manual, import, website / Meta / Google) without an owner are assigned by the first matching active rule."
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <Plus /> New rule
          </Button>
        }
      />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">Priority</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Conditions</TableHead>
                <TableHead>Assigns to</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-32" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableSkeleton cols={6} />}
              {data?.data.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.priority}</TableCell>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{describeConditions(r)}</TableCell>
                  <TableCell className="text-sm">{r.strategy === 'rule' && r.targetUser ? fullName(r.targetUser) : `Round robin: ${r.targetTeam?.name ?? 'Sales'}`}</TableCell>
                  <TableCell>
                    <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Paused'}</Badge>
                  </TableCell>
                  <TableCell className="space-x-1 text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditing(r);
                        setOpen(true);
                      }}
                    >
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleting(r)}>
                      Delete
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!isLoading && data?.data.length === 0 && (
            <div className="p-6">
              <EmptyState title="No rules yet" description="Without rules, new leads stay unassigned until someone picks them up." />
            </div>
          )}
        </Card>
      )}
      {open && <RuleDialog key={editing?.id ?? 'new'} rule={editing} open={open} onOpenChange={setOpen} />}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete rule?"
        description={`"${deleting?.name}" will stop assigning leads.`}
        confirmLabel="Delete"
        destructive
        loading={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting.id, { onSuccess: () => setDeleting(null), onError: (e) => toast.error(getErrorMessage(e)) })}
      />
    </div>
  );
}
