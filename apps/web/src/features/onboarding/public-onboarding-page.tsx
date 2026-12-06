import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { api, getErrorMessage } from '@/lib/api';
import { formatDate, humanize } from '@/lib/format';

interface PublicItem {
  id: string;
  title: string;
  description: string | null;
  status: 'pending' | 'in_progress' | 'completed' | 'skipped';
  isRequired: boolean;
  requiresClientInput: boolean;
  dueDate: string | null;
}

interface PublicChecklist {
  clientName: string;
  stage: string;
  progressPercent: number;
  items: PublicItem[];
  expiresAt: string;
}

/** Standalone, unauthenticated page: no app shell, no login. */
export default function PublicOnboardingPage() {
  const { token } = useParams<{ token: string }>();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['public-onboarding', token],
    queryFn: () => api.get<PublicChecklist>(`/public/onboarding/${token}`),
    enabled: !!token,
    retry: false,
  });
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  const pending = useMemo(() => (data?.items ?? []).filter((i) => i.status !== 'completed' && i.status !== 'skipped'), [data]);

  const submit = useMutation({
    mutationFn: () =>
      api.post<PublicChecklist>(`/public/onboarding/${token}/submit`, {
        completedItemIds: Object.entries(checked).filter(([, v]) => v).map(([id]) => id),
        notes,
      }),
    onSuccess: () => {
      setSubmitted(true);
      refetch();
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-4 py-10">
      {isLoading && <Skeleton className="h-96" />}
      {error && (
        <Card>
          <CardHeader>
            <CardTitle>This link isn't valid</CardTitle>
            <CardDescription>It may have expired. Please ask Logisaar for a new onboarding link.</CardDescription>
          </CardHeader>
        </Card>
      )}
      {data && (
        <Card>
          <CardHeader>
            <CardTitle>Welcome, {data.clientName}</CardTitle>
            <CardDescription>
              Onboarding stage: {humanize(data.stage)} &middot; valid until {formatDate(data.expiresAt)}
            </CardDescription>
            <Progress value={data.progressPercent} className="mt-3" aria-label="Onboarding progress" />
            <p className="text-xs text-muted-foreground">{data.progressPercent}% complete</p>
          </CardHeader>
          <CardContent className="space-y-5">
            {submitted && (
              <div className="flex items-center gap-2 rounded-md border border-success/30 bg-success/10 p-3 text-sm text-success">
                <CheckCircle2 className="h-4 w-4" /> Thanks — we've recorded what you submitted.
              </div>
            )}
            {pending.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing is pending on your side right now. Thank you!</p>
            ) : (
              <>
                <ul className="space-y-4">
                  {pending.map((item) => (
                    <li key={item.id} className="space-y-2 rounded-md border p-3">
                      <div className="flex items-start gap-3">
                        <Checkbox
                          id={`item-${item.id}`}
                          checked={!!checked[item.id]}
                          onCheckedChange={(c) => setChecked((prev) => ({ ...prev, [item.id]: Boolean(c) }))}
                        />
                        <label htmlFor={`item-${item.id}`} className="flex-1 text-sm font-medium">
                          {item.title}
                          {item.dueDate && <span className="ml-2 text-xs font-normal text-muted-foreground">Due {formatDate(item.dueDate)}</span>}
                        </label>
                      </div>
                      {item.description && <p className="pl-7 text-xs text-muted-foreground">{item.description}</p>}
                      {item.requiresClientInput && (
                        <Textarea
                          className="ml-7"
                          placeholder="Add any details here..."
                          value={notes[item.id] ?? ''}
                          onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        />
                      )}
                    </li>
                  ))}
                </ul>
                <Button
                  className="w-full"
                  disabled={submit.isPending || Object.values(checked).every((v) => !v)}
                  onClick={() => submit.mutate()}
                >
                  Submit
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
