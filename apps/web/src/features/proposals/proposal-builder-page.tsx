import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Package, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { ServicePackageDto } from '@logisaar/shared-types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { getErrorMessage } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { useClients } from '@/features/clients/api';
import { useDeal } from '@/features/deals/api';
import { useOrgStateCode, useProposal, useSaveProposal, useServicePackages } from './api';
import type { ProposalPayload } from './api';
import { computeTotals, isInterState } from './gst';
import { ProposalTotals } from './proposal-totals';
import type { DraftLine, Proposal } from './types';

let seq = 0;
const key = () => `l${++seq}`;

export function lineFromPackage(pkg: ServicePackageDto): DraftLine {
  return {
    key: key(),
    servicePackageId: pkg.id,
    serviceId: pkg.serviceId,
    description: pkg.description ? `${pkg.name}\n${pkg.description}` : pkg.name,
    billingType: pkg.billingType,
    quantity: String(Number(pkg.defaultQty)),
    unit: pkg.unit,
    hsnSac: pkg.hsnSac ?? '',
    unitPrice: pkg.defaultPriceInr,
    discount: '',
    taxRate: String(Number(pkg.effectiveGstRate)),
  };
}

const blankLine = (): DraftLine => ({ key: key(), servicePackageId: null, serviceId: null, description: '', billingType: 'one_time', quantity: '1', unit: '', hsnSac: '', unitPrice: '', discount: '', taxRate: '18' });

const fromProposal = (p: Proposal): DraftLine[] =>
  p.items.map((i) => ({
    key: key(),
    servicePackageId: i.servicePackageId,
    serviceId: i.serviceId,
    description: i.description,
    billingType: i.billingType,
    quantity: String(Number(i.quantity)),
    unit: i.unit ?? '',
    hsnSac: i.hsnSac ?? '',
    unitPrice: i.unitPrice,
    discount: Number(i.discount) ? i.discount : '',
    taxRate: String(Number(i.taxRate)),
  }));

const money = (v: string) => (v.trim() === '' ? '0' : Number(v).toFixed(2));

/** Create (/proposals/new?dealId=) or edit (/proposals/:id/edit) a proposal. */
export default function ProposalBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const existing = useProposal(id);
  const deal = useDeal(id ? undefined : (search.get('dealId') ?? undefined));
  const packages = useServicePackages();
  const clients = useClients({ pageSize: 100, sort: 'name' });
  const orgState = useOrgStateCode();
  const save = useSaveProposal(id);

  const [title, setTitle] = useState('');
  const [clientId, setClientId] = useState<string>('');
  const [validUntil, setValidUntil] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState('');
  const [introduction, setIntroduction] = useState('');
  const [terms, setTerms] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (loaded) return;
    if (id && existing.data) {
      const p = existing.data;
      setTitle(p.title);
      setClientId(p.clientId ?? '');
      setValidUntil(p.validUntil?.slice(0, 10) ?? '');
      setIntroduction(p.introduction ?? '');
      setTerms(p.terms ?? '');
      setNotes(p.notes ?? '');
      setLines(fromProposal(p));
      setLoaded(true);
    } else if (!id && (deal.data || !search.get('dealId'))) {
      if (deal.data) {
        setTitle(deal.data.title);
        setClientId(deal.data.client?.id ?? '');
      }
      setLoaded(true);
    }
  }, [id, existing.data, deal.data, search, loaded]);

  const client = clients.data?.data.find((c) => c.id === clientId);
  const posCode = placeOfSupply.trim().slice(0, 2) || client?.stateCode || null;
  const interState = id && existing.data && !placeOfSupply && clientId === (existing.data.clientId ?? '') ? existing.data.isInterState : isInterState(orgState.data ?? null, posCode);
  const totals = useMemo(() => computeTotals(lines, interState), [lines, interState]);

  const update = (k: string, patch: Partial<DraftLine>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...patch } : l)));
  const invalid = !title.trim() || lines.some((l) => !l.description.trim() || l.unitPrice === '' || !(Number(l.quantity) > 0));

  const submit = () => {
    const body: ProposalPayload = {
      title: title.trim(),
      clientId: clientId || null,
      validUntil: validUntil ? new Date(`${validUntil}T23:59:59`).toISOString() : null,
      introduction: introduction || null,
      terms: terms || null,
      notes: notes || null,
      items: lines.map((l) => ({
        servicePackageId: l.servicePackageId,
        serviceId: l.serviceId,
        description: l.description.trim(),
        billingType: l.billingType,
        quantity: Number(l.quantity),
        unit: l.unit || null,
        hsnSac: l.hsnSac || null,
        unitPrice: money(l.unitPrice),
        discount: money(l.discount),
        taxRate: Number(l.taxRate || 0),
      })),
    };
    if (placeOfSupply.trim()) body.placeOfSupply = placeOfSupply.trim();
    if (!id && deal.data) body.dealId = deal.data.id;
    save.mutate(body, {
      onSuccess: (p) => {
        toast.success(id ? 'Proposal saved' : `Proposal ${p.number} created`);
        navigate(`/proposals/${p.id}`);
      },
      onError: (e) => toast.error(getErrorMessage(e)),
    });
  };

  if ((id && existing.isLoading) || !loaded) return <Skeleton className="h-96" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={id ? `Edit ${existing.data?.number ?? 'proposal'}` : 'New proposal'}
        description={deal.data ? `For deal: ${deal.data.title}` : 'Build from service packages or custom lines; GST is calculated automatically.'}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to={id ? `/proposals/${id}` : '/proposals'}>Cancel</Link>
            </Button>
            <Button onClick={submit} disabled={invalid || save.isPending}>
              {save.isPending ? 'Saving...' : 'Save draft'}
            </Button>
          </>
        }
      />
      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
          <FormField label="Title" htmlFor="p-title">
            <Input id="p-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </FormField>
          <FormField label="Client" htmlFor="p-client" hint="Optional for leads; a client is created on acceptance.">
            <Select value={clientId || 'none'} onValueChange={(v) => setClientId(v === 'none' ? '' : v)}>
              <SelectTrigger id="p-client" aria-label="Client">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No client (lead)</SelectItem>
                {clients.data?.data.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Valid until" htmlFor="p-valid">
            <Input id="p-valid" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
          </FormField>
          <FormField label="Place of supply override" htmlFor="p-pos" hint='GST state code, e.g. "29". Defaults to the client state.'>
            <Input id="p-pos" value={placeOfSupply} onChange={(e) => setPlaceOfSupply(e.target.value)} placeholder={client?.stateCode ?? ''} />
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="Introduction" htmlFor="p-intro">
              <Textarea id="p-intro" rows={3} value={introduction} onChange={(e) => setIntroduction(e.target.value)} />
            </FormField>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">Line items</CardTitle>
          <div className="flex gap-2">
            <Select value="" onValueChange={(pid) => { const pkg = packages.data?.data.find((x) => x.id === pid); if (pkg) setLines((ls) => [...ls, lineFromPackage(pkg)]); }}>
              <SelectTrigger className="w-56" aria-label="Add from package">
                <Package className="mr-1 h-4 w-4" />
                <SelectValue placeholder="Add from package" />
              </SelectTrigger>
              <SelectContent>
                {packages.data?.data.length ? (
                  packages.data.data.map((pkg) => (
                    <SelectItem key={pkg.id} value={pkg.id}>
                      {pkg.name} · {formatINR(pkg.defaultPriceInr)}
                    </SelectItem>
                  ))
                ) : (
                  <div className="px-2 py-1.5 text-sm text-muted-foreground">No packages yet</div>
                )}
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={() => setLines((ls) => [...ls, blankLine()])}>
              <Plus className="mr-1 h-4 w-4" /> Custom line
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {lines.length === 0 && <p className="text-sm text-muted-foreground">Add a package or a custom line.</p>}
          {lines.map((l, idx) => {
            const amounts = totals.lines[idx];
            return (
              <div key={l.key} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-12" data-testid="builder-line">
                <Textarea aria-label="Description" className="sm:col-span-4" rows={2} value={l.description} onChange={(e) => update(l.key, { description: e.target.value })} />
                <Input aria-label="Quantity" className="sm:col-span-1" inputMode="decimal" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} />
                <Input aria-label="Unit" className="sm:col-span-1" placeholder="unit" value={l.unit} onChange={(e) => update(l.key, { unit: e.target.value })} />
                <Input aria-label="Unit price" className="sm:col-span-2" inputMode="decimal" placeholder="Rate (INR)" value={l.unitPrice} onChange={(e) => update(l.key, { unitPrice: e.target.value })} />
                <Input aria-label="Discount" className="sm:col-span-1" inputMode="decimal" placeholder="Disc." value={l.discount} onChange={(e) => update(l.key, { discount: e.target.value })} />
                <Input aria-label="GST %" className="sm:col-span-1" inputMode="decimal" value={l.taxRate} onChange={(e) => update(l.key, { taxRate: e.target.value })} />
                <div className="flex items-center justify-end gap-2 text-sm sm:col-span-2">
                  <span className="font-medium">{formatINR(amounts?.taxable ?? 0)}</span>
                  <Button variant="ghost" size="icon" aria-label="Remove line" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <Input aria-label="HSN/SAC" className="sm:col-span-2" placeholder="HSN/SAC" value={l.hsnSac} onChange={(e) => update(l.key, { hsnSac: e.target.value })} />
                <Select value={l.billingType} onValueChange={(v) => update(l.key, { billingType: v as DraftLine['billingType'] })}>
                  <SelectTrigger className="sm:col-span-2" aria-label="Billing type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="one_time">One-time</SelectItem>
                    <SelectItem value="retainer">Retainer</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            );
          })}
          <ProposalTotals totals={totals} isInterState={interState} placeOfSupply={posCode} />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
          <FormField label="Terms & conditions" htmlFor="p-terms">
            <Textarea id="p-terms" rows={4} value={terms} onChange={(e) => setTerms(e.target.value)} />
          </FormField>
          <FormField label="Internal notes (never shown to the client)" htmlFor="p-notes">
            <Textarea id="p-notes" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </FormField>
        </CardContent>
      </Card>
    </div>
  );
}
