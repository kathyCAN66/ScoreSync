import React, { useEffect, useMemo, useState } from 'react';
import { useGetDashboard, useListArchivedEnsembles, useListMyEnsembleRequests, useRestoreEnsemble, useUpdateDisplayOrder, getGetDashboardQueryKey, getListArchivedEnsemblesQueryKey, getListEnsemblesQueryKey, getListMyEnsembleRequestsQueryKey } from '@workspace/api-client-react';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Link } from 'wouter';
import { format } from 'date-fns';
import { CreateEnsembleDialog, JoinEnsembleDialog } from '@/components/create-dialogs';
import { Skeleton } from '@/components/ui/skeleton';
import { FolderHeart, Users, Music, ChevronDown, GripVertical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

export default function Dashboard() {
  const { isDirector, user } = useAuth();
  const { data, isLoading } = useGetDashboard();
  const [showArchive, setShowArchive] = useState(false); const [showMemberArchive, setShowMemberArchive] = useState(false); const [draggedId, setDraggedId] = useState<string | null>(null); const [dismissedRequestIds, setDismissedRequestIds] = useState<string[]>(() => JSON.parse(localStorage.getItem('scoresync:dismissed-ensemble-requests') || '[]')); const { data: archived = [] } = useListArchivedEnsembles({ query: { enabled: isDirector && showArchive, queryKey: getListArchivedEnsemblesQueryKey() } }); const { data: requests = [] } = useListMyEnsembleRequests({ query: { enabled: !isDirector, refetchInterval: 10000, queryKey: getListMyEnsembleRequestsQueryKey() } }); const restore = useRestoreEnsemble(); const updateOrder = useUpdateDisplayOrder(); const queryClient = useQueryClient();
  const visibleRequests = useMemo(() => requests.filter((request) => request.status === 'pending' || !dismissedRequestIds.includes(request.id)), [dismissedRequestIds, requests]);
  useEffect(() => {
    if (!isDirector) {
      queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
      queryClient.invalidateQueries({ queryKey: getListEnsemblesQueryKey() });
    }
  }, [isDirector, queryClient, requests]);
  const dismissRequest = (requestId: string) => setDismissedRequestIds((current) => {
    const next = [...new Set([...current, requestId])];
    localStorage.setItem('scoresync:dismissed-ensemble-requests', JSON.stringify(next));
    return next;
  });
  const dashboard = {
    ensembles: Array.isArray(data?.ensembles) ? data.ensembles : [],
    recentActivity: Array.isArray(data?.recentActivity) ? data.recentActivity : [],
    stats: data?.stats ?? { totalEnsembles: 0, totalConcerts: 0, totalPieces: 0 },
    archivedEnsembles: Array.isArray(data?.archivedEnsembles) ? data.archivedEnsembles : [],
  };
  const reorder = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const ids = dashboard.ensembles.map((ensemble) => ensemble.id); const from = ids.indexOf(draggedId); const to = ids.indexOf(targetId); ids.splice(to, 0, ids.splice(from, 1)[0]);
    updateOrder.mutate({ data: { itemType: 'ensemble', itemIds: ids } }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); queryClient.invalidateQueries({ queryKey: ['/api/ensembles'] }); }, onError: error => toast.error(error.message || 'Unable to save ensemble order') }); setDraggedId(null);
  };

  if (isLoading) return (
    <div className="p-8 space-y-8 max-w-7xl mx-auto w-full">
      <Skeleton className="h-24 w-1/3" />
      <div className="grid grid-cols-3 gap-6"><Skeleton className="h-32"/><Skeleton className="h-32"/><Skeleton className="h-32"/></div>
      <div className="grid grid-cols-3 gap-8"><Skeleton className="col-span-2 h-96"/><Skeleton className="col-span-1 h-96"/></div>
    </div>
  );

  return (
    <div className="p-8 lg:p-12 overflow-y-auto h-full w-full max-w-7xl mx-auto">
      <header className="flex justify-between items-end mb-10">
        <div>
          <h1 className="text-4xl lg:text-5xl font-serif font-bold text-foreground tracking-tight">
            Welcome back, {user?.name.split(' ')[0]}
          </h1>
          <p className="text-muted-foreground mt-3 text-lg">Here's what's happening in your music library.</p>
        </div>
        {isDirector ? <CreateEnsembleDialog /> : <JoinEnsembleDialog />}
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
        <Card className="shadow-sm border-primary/10">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-sans font-medium text-muted-foreground uppercase tracking-wider">Total Ensembles</CardTitle>
            <Users className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-4xl font-serif font-bold text-foreground">{dashboard.stats.totalEnsembles}</p>
          </CardContent>
        </Card>
        <Card className="shadow-sm border-primary/10">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-sans font-medium text-muted-foreground uppercase tracking-wider">Concert Folders</CardTitle>
            <FolderHeart className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-4xl font-serif font-bold text-foreground">{dashboard.stats.totalConcerts}</p>
          </CardContent>
        </Card>
        <Card className="shadow-sm border-primary/10">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-sans font-medium text-muted-foreground uppercase tracking-wider">Pieces Managed</CardTitle>
            <Music className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-4xl font-serif font-bold text-foreground">{dashboard.stats.totalPieces}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
        <div className="lg:col-span-2 space-y-6">
          {!isDirector && visibleRequests.length > 0 && <section className="rounded-xl border border-amber-300/50 bg-amber-50/50 p-5 dark:bg-amber-950/10">
            <h2 className="text-2xl font-serif font-bold text-foreground">Pending ensemble requests</h2>
            <p className="mt-1 text-sm text-muted-foreground">Ensemble access, concerts, pieces, and PDFs remain unavailable until a director approves your request.</p>
            <div className="mt-4 space-y-3">{visibleRequests.map((request) => request.status === 'rejected' ? <div key={request.id} className="rounded-lg border border-destructive/30 bg-background p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-destructive">Request rejected: {request.ensembleName}</p><p className="mt-1 text-sm text-muted-foreground">Your director did not approve this request. You can dismiss this message.</p></div><Button size="sm" variant="outline" onClick={() => dismissRequest(request.id)}>Dismiss</Button></div></div> : <div key={request.id} className="rounded-lg border bg-background p-4"><p className="font-semibold">{request.ensembleName}</p><p className="mt-1 text-sm text-muted-foreground">Grade {request.grade} · {request.mainInstrument} · {request.source === 'imported' ? 'Roster match' : 'Unlisted request'}</p><p className="mt-1 text-xs text-muted-foreground">Submitted {format(new Date(request.createdAt), 'MMM d, yyyy')}</p><p className="mt-3 text-sm font-medium text-amber-800 dark:text-amber-200">Awaiting director approval — access is not available yet.</p></div>)}</div>
          </section>}
          <div className="flex items-center justify-between"><h2 className="text-2xl font-serif font-bold text-foreground mb-4">Your Ensembles</h2>{isDirector && <Button size="sm" variant="ghost" onClick={() => setShowArchive(value => !value)}>{showArchive ? 'Hide Archive' : 'Archive'}</Button>}</div>
          {dashboard.ensembles.length === 0 ? (
            <div className="text-center p-16 border border-dashed rounded-xl bg-muted/20 text-muted-foreground">
              <Users className="w-12 h-12 mx-auto mb-4 opacity-20" />
              <p className="text-lg font-medium text-foreground">Your library is ready for its first ensemble.</p>
              <p className="text-sm mt-1">Join an ensemble or create one to organize concerts and music.</p>
              {!isDirector && <div className="mt-5"><JoinEnsembleDialog /></div>}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {dashboard.ensembles.map(ens => (
                <div key={ens.id} draggable onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', ens.id); setDraggedId(ens.id); }} onDragOver={event => event.preventDefault()} onDrop={() => reorder(ens.id)} className="group relative cursor-grab active:cursor-grabbing">
                <GripVertical className="absolute left-2 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                <Link href={`/ensembles/${ens.id}`} className="block group">
                  <Card className="h-full hover:-translate-y-1 hover:shadow-md transition-all duration-200 cursor-pointer overflow-hidden border-transparent hover:border-primary/20">
                    <div className="h-3 w-full" style={{ backgroundColor: ens.coverColor || '#ccc' }} />
                    <CardHeader>
                      <CardTitle className="group-hover:text-primary transition-colors">{ens.name}</CardTitle>
                      <CardDescription className="line-clamp-2 mt-2">{ens.description}</CardDescription>
                    </CardHeader>
                    <CardContent className="text-xs text-muted-foreground font-medium flex gap-4">
                      <span>{ens.memberCount} Members</span>
                      <span>{ens.concertCount} Concerts</span>
                    </CardContent>
                  </Card>
                </Link>
                </div>
              ))}
            </div>
          )}
          {isDirector && showArchive && <div className="mt-8 rounded-xl border p-5"><h3 className="font-serif text-xl font-bold">Archive</h3>{archived.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No archived ensembles.</p> : <div className="mt-4 space-y-3">{archived.map(ensemble => <div key={ensemble.id} className="flex items-center justify-between rounded-lg border p-3"><div><p className="font-medium">{ensemble.name}</p><p className="text-sm text-muted-foreground">{ensemble.memberCount} members · {ensemble.concertCount} active concerts</p></div><Button size="sm" onClick={() => restore.mutate({ ensembleId: ensemble.id }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); toast.success('Ensemble restored'); }, onError: e => toast.error(e.message || 'Unable to restore ensemble') })}>Restore</Button></div>)}</div>}</div>}
          {!isDirector && dashboard.archivedEnsembles.length > 0 && <div className="mt-8 rounded-xl border bg-muted/20 p-5"><button className="flex w-full items-center justify-between text-left" onClick={() => setShowMemberArchive(value => !value)}><span className="font-serif text-xl font-bold">Archived</span><ChevronDown className={`h-5 w-5 transition-transform ${showMemberArchive ? '' : '-rotate-90'}`} /></button>{showMemberArchive && <div className="mt-4 space-y-4">{dashboard.archivedEnsembles.map(ensemble => <div key={ensemble.id} className="rounded-lg border bg-background p-4"><p className="font-semibold">{ensemble.name}</p><p className="mt-1 text-sm text-muted-foreground">Read-only archive</p><div className="mt-3 space-y-2">{ensemble.concerts.map(concert => <Link key={concert.id} href={`/ensembles/${ensemble.id}/concerts/${concert.id}`} className="block rounded border p-3 hover:border-primary/40"><span className="font-medium">{concert.title}</span><span className="ml-2 text-sm text-muted-foreground">{concert.pieceCount} pieces</span></Link>)}</div></div>)}</div>}</div>}
        </div>
        
        <div className="lg:col-span-1">
          <h2 className="text-2xl font-serif font-bold text-foreground mb-6">Recent Activity</h2>
          <div className="space-y-4">
            {dashboard.recentActivity.length === 0 ? (
              <p className="text-muted-foreground text-sm italic p-4 bg-muted/20 rounded-lg text-center">No recent activity.</p>
            ) : (
              dashboard.recentActivity.map(act => (
                <div key={act.id} className="p-4 bg-card border rounded-xl shadow-sm relative pl-6 overflow-hidden">
                  <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary/20" />
                  <p className="text-sm font-medium text-foreground leading-snug">{act.description}</p>
                  <p className="text-xs text-muted-foreground mt-2 font-medium">
                    {format(new Date(act.timestamp), 'MMM d, h:mm a')}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
