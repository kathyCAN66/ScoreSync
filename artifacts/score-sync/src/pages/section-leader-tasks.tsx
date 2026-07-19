import React, { useEffect } from 'react';
import { Link, useParams } from 'wouter';
import { useAssignDelegatedOfficialPart, useCompleteSectionLeaderTask, useGetSectionLeaderTask, useListMySectionLeaderTasks } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { getListMySectionLeaderTasksQueryKey } from '@workspace/api-client-react';

function dueLabel(dueAt: string | null | undefined, status: string) {
  if (!dueAt) return { text: 'No due date', overdue: false };
  const overdue = (status === 'pending' || status === 'in_progress') && new Date(dueAt).getTime() < Date.now();
  return { text: overdue ? `Overdue · due ${new Date(dueAt).toLocaleDateString()}` : `Due ${new Date(dueAt).toLocaleDateString()}`, overdue };
}

export function SectionLeaderTaskDashboard() {
  const { data, isLoading } = useListMySectionLeaderTasks();
  if (isLoading) return <div className="p-8 space-y-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-24 w-full" /></div>;
  const tasks = data?.tasks ?? [];
  return <div className="h-full overflow-y-auto p-8 max-w-4xl mx-auto w-full"><h1 className="font-serif text-3xl font-bold">Section leader tasks</h1><p className="mt-2 text-muted-foreground">Official-part assignments delegated to your instrument section.</p><div className="mt-6 space-y-3">{tasks.length === 0 ? <p className="rounded border border-dashed p-6 text-sm text-muted-foreground">No delegated section assignments.</p> : tasks.map(task => { const due = dueLabel(task.dueAt, task.status); return <Link key={task.id} href={`/section-leader/tasks/${task.id}`} className="block rounded-lg border p-4 hover:border-primary/50"><div className="flex items-start justify-between gap-4"><div><p className="font-semibold">{task.pieceTitle}</p><p className="mt-1 text-sm text-muted-foreground">{task.concertTitle} · {task.instrument}</p><p className={`mt-1 text-xs ${due.overdue ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}>{due.text}</p></div><Badge variant={task.status === 'completed' ? 'secondary' : task.status === 'revoked' ? 'destructive' : 'default'}>{task.status.replace('_', ' ')}</Badge></div></Link>; })}</div></div>;
}

export function SectionLeaderTaskDetail() {
  const { taskId } = useParams<{ taskId: string }>();
  const { data, isLoading, refetch } = useGetSectionLeaderTask(taskId!);
  const assign = useAssignDelegatedOfficialPart();
  const complete = useCompleteSectionLeaderTask();
  const queryClient = useQueryClient();
  useEffect(() => { if (data) void queryClient.invalidateQueries({ queryKey: getListMySectionLeaderTasksQueryKey() }); }, [data, queryClient]);
  if (isLoading) return <div className="p-8"><Skeleton className="h-64 w-full" /></div>;
  if (!data) return <div className="p-8">Task unavailable.</div>;
  const editable = data.task.status === 'pending' || data.task.status === 'in_progress';
  const save = async (membershipId: string, officialPartId: string) => { try { await assign.mutateAsync({ taskId: taskId!, data: { membershipId, officialPartId: officialPartId || null } }); await refetch(); toast.success('Assignment saved.'); } catch (error: any) { toast.error(error?.message || 'Unable to save assignment.'); } };
  const due = dueLabel(data.task.dueAt, data.task.status);
  return <div className="h-full overflow-y-auto p-8 max-w-5xl mx-auto w-full"><Link href="/section-leader/tasks" className="text-sm text-primary hover:underline">← All section leader tasks</Link><div className="mt-4 flex items-start justify-between gap-4"><div><h1 className="font-serif text-3xl font-bold">{data.task.pieceTitle}</h1><p className="mt-2 text-muted-foreground">{data.task.concertTitle} · {data.task.instrument} section</p><p className={`mt-1 text-sm ${due.overdue ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}>{due.text}</p></div><Badge>{data.task.status.replace('_', ' ')}</Badge></div><section className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.3fr]"><div className="rounded-lg border p-4"><h2 className="font-semibold">Section library</h2><p className="mt-1 text-sm text-muted-foreground">Only official {data.task.instrument} parts for this task.</p><div className="mt-4 space-y-2">{data.parts.map(part => <a key={part.id} href={part.signedUrl} target="_blank" rel="noreferrer" className="block rounded border p-3 text-sm hover:border-primary/50"><span className="font-medium">{part.subtypeLabel ? `${part.subtypeLabel} · ` : ''}{part.partLabel}</span><span className="block text-xs text-muted-foreground">{part.originalFilename}</span></a>)}</div></div><div className="rounded-lg border p-4"><h2 className="font-semibold">Assign participating musicians</h2><p className="mt-1 text-sm text-muted-foreground">Only eligible {data.task.instrument} concert participants are shown.</p><div className="mt-4 space-y-3">{data.roster.map(row => <label key={row.membershipId} className="block rounded border p-3"><span className="font-medium">{row.musicianName}</span><select disabled={!editable || assign.isPending} value={row.assignedOfficialPartId ?? ''} onChange={event => void save(row.membershipId, event.target.value)} className="mt-2 h-9 w-full rounded border bg-background px-2 text-sm"><option value="">Unassigned</option>{data.parts.map(part => <option key={part.id} value={part.id}>{part.subtypeLabel ? `${part.subtypeLabel} · ` : ''}{part.partLabel}</option>)}</select></label>)}{data.roster.length === 0 && <p className="text-sm text-muted-foreground">No eligible participants are in this concert.</p>}</div>{editable && <Button className="mt-5" disabled={complete.isPending} onClick={() => complete.mutate({ taskId: taskId! }, { onSuccess: () => { void refetch(); toast.success('Task completed.'); }, onError: (e: any) => toast.error(e?.message || 'Unable to complete task.') })}>Mark task complete</Button>}</div></section></div>;
}
