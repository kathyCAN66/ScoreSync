import React, { useState } from 'react';
import { useParams, Link } from 'wouter';
import { useGetEnsemble, useGetEnsembleStats, useListEnsembleMembers, useListEnsembleInstruments, useCreateEnsembleInstrument, useUpdateEnsembleInstrument, useDeleteEnsembleInstrument, useUpdateEnsembleMember, useUpdateMyEnsembleMembership, useRemoveEnsembleMember, useImportEnsembleRoster, useListEnsembleRosterRecords, useReviewEnsembleRosterClaim, useApproveAllPendingEnsembleRosterClaims, useUpdateEnsemble, useArchiveEnsemble, useDeleteEnsemble, useListArchivedConcerts, useRestoreConcert, useUpdateDisplayOrder, getListArchivedConcertsQueryKey, getListEnsemblesQueryKey, getGetDashboardQueryKey, getGetEnsembleQueryKey, getGetEnsembleStatsQueryKey, getListEnsembleMembersQueryKey, getListEnsembleInstrumentsQueryKey, getListEnsembleRosterRecordsQueryKey } from '@workspace/api-client-react';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { CreateConcertDialog, JoinCodeManager } from '@/components/create-dialogs';
import { Users, Music, FileText, CalendarDays, ChevronRight, UserCog, UserMinus, Pencil, Archive, Trash2, ChevronDown, GripVertical } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';

export default function EnsembleDetail() {
  const { id } = useParams<{ id: string }>();
  const { isDirector, user } = useAuth();

  const { data: ensemble, isLoading: ensLoading } = useGetEnsemble(id!);
  const { data: stats } = useGetEnsembleStats(id!);
  const { data: members } = useListEnsembleMembers(id!);
  const { data: instruments } = useListEnsembleInstruments(id!);
  const queryClient = useQueryClient(); const updateEnsemble = useUpdateEnsemble(); const archiveEnsemble = useArchiveEnsemble(); const deleteEnsemble = useDeleteEnsemble();
  const [editing, setEditing] = useState(false); const [pending, setPending] = useState<'archive' | 'delete' | null>(null); const [form, setForm] = useState({ name: '', description: '', coverColor: '' });
  const [showArchive, setShowArchive] = useState(false); const { data: archivedConcerts = [] } = useListArchivedConcerts(id!, { query: { enabled: isDirector && showArchive, queryKey: getListArchivedConcertsQueryKey(id!) } }); const restoreConcert = useRestoreConcert();
  const [draggedConcertId, setDraggedConcertId] = useState<string | null>(null); const displayOrder = useUpdateDisplayOrder();
  const reorderConcert = (targetId: string) => { if (!draggedConcertId || draggedConcertId === targetId || !ensemble) return; const ids = (ensemble.concerts ?? []).map(concert => concert.id); const from = ids.indexOf(draggedConcertId); const to = ids.indexOf(targetId); ids.splice(to, 0, ids.splice(from, 1)[0]); displayOrder.mutate({ data: { itemType: 'concert', parentId: id!, itemIds: ids } }, { onSuccess: () => queryClient.invalidateQueries({ queryKey: getGetEnsembleQueryKey(id!) }), onError: error => toast.error(error.message || 'Unable to save concert order') }); setDraggedConcertId(null); };
  React.useEffect(() => { if (ensemble) setForm({ name: ensemble.name, description: ensemble.description, coverColor: ensemble.coverColor || '#6e3025' }); }, [ensemble]);
  const refresh = () => { queryClient.invalidateQueries({ queryKey: getGetEnsembleQueryKey(id!) }); queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); queryClient.invalidateQueries({ queryKey: getListEnsemblesQueryKey() }); };

  if (ensLoading || !ensemble) return <div className="p-8 w-full"><Skeleton className="h-64 w-full" /></div>;

  return (
    <div className="flex h-full overflow-hidden">
      {/* Main Column */}
      <div className="flex-1 overflow-y-auto p-8 lg:p-12">
        <div className="max-w-5xl mx-auto">
          <header className="mb-10 border-b pb-10">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 mb-6">
              <div className="flex items-start gap-6">
                <div 
                  className="w-20 h-20 rounded-2xl shadow-sm shrink-0 flex items-center justify-center text-white text-3xl font-serif font-bold" 
                  style={{ backgroundColor: ensemble.coverColor || '#6e3025' }}
                >
                  {ensemble.name.charAt(0)}
                </div>
                <div>
                  {editing ? <div className="space-y-2"><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /><Textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /><Input type="color" value={form.coverColor} onChange={e => setForm({ ...form, coverColor: e.target.value })} /><div className="flex gap-2"><Button size="sm" disabled={updateEnsemble.isPending} onClick={() => updateEnsemble.mutate({ ensembleId: id!, data: form }, { onSuccess: () => { refresh(); setEditing(false); toast.success('Ensemble updated'); }, onError: e => toast.error(e.message || 'Unable to update ensemble') })}>Save</Button><Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button></div></div> : <><h1 className="text-4xl lg:text-5xl font-serif font-bold tracking-tight text-foreground">{ensemble.name}</h1><p className="text-muted-foreground mt-3 text-lg leading-relaxed max-w-2xl">{ensemble.description}</p></>}
                </div>
              </div>
              {isDirector && <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => setEditing(true)}><Pencil className="w-4 h-4 mr-1" /> Edit</Button><Button size="sm" variant="outline" onClick={() => setPending('archive')}><Archive className="w-4 h-4 mr-1" /> Archive</Button><Button size="sm" variant="destructive" onClick={() => setPending('delete')}><Trash2 className="w-4 h-4 mr-1" /> Delete</Button><CreateConcertDialog ensembleId={ensemble.id} /></div>}
            </div>

            {isDirector && <JoinCodeManager ensembleId={ensemble.id} />}
            {isDirector && <RosterImportPanel ensembleId={ensemble.id} instruments={instruments ?? []} />}

            {stats && (
              <div className="flex flex-wrap gap-4 mt-8">
                <Badge variant="secondary" className="px-4 py-1.5 text-sm font-medium"><CalendarDays className="w-4 h-4 mr-2 text-primary"/> {stats.concertCount} Concerts</Badge>
                <Badge variant="secondary" className="px-4 py-1.5 text-sm font-medium"><Music className="w-4 h-4 mr-2 text-primary"/> {stats.pieceCount} Pieces</Badge>
                <Badge variant="secondary" className="px-4 py-1.5 text-sm font-medium"><Users className="w-4 h-4 mr-2 text-primary"/> {stats.memberCount} Members</Badge>
                <Badge variant="secondary" className="px-4 py-1.5 text-sm font-medium"><FileText className="w-4 h-4 mr-2 text-primary"/> {stats.annotationCount} Annotations</Badge>
              </div>
            )}
          </header>

          <div className="space-y-6">
            <div className="flex items-center justify-between"><h2 className="text-2xl font-serif font-bold text-foreground">Concert Folders</h2>{isDirector && <Button size="sm" variant="ghost" onClick={() => setShowArchive(value => !value)}>{showArchive ? 'Hide Archive' : 'Archive'}</Button>}</div>
            {ensemble.concerts?.length === 0 ? (
              <div className="p-16 text-center border border-dashed rounded-xl bg-muted/20 text-muted-foreground">
                <FolderHeart className="w-12 h-12 mx-auto mb-4 opacity-20" />
                <p className="text-lg font-medium text-foreground">No concerts planned.</p>
                <p className="text-sm">Concert folders group the pieces you are rehearsing.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {ensemble.concerts?.map(concert => (
                  <div key={concert.id} draggable onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', concert.id); setDraggedConcertId(concert.id); }} onDragOver={event => event.preventDefault()} onDrop={() => reorderConcert(concert.id)} className="group relative cursor-grab active:cursor-grabbing">
                  <GripVertical className="absolute left-2 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-muted-foreground opacity-0 group-hover:opacity-100" />
                  <Link href={`/ensembles/${ensemble.id}/concerts/${concert.id}`} className="block group">
                    <Card className="hover:border-primary/40 hover:shadow-md transition-all duration-200 border-transparent bg-card">
                      <CardHeader className="p-6">
                        <div className="flex justify-between items-start">
                          <div>
                            <CardTitle className="text-xl font-bold group-hover:text-primary transition-colors">{concert.title}</CardTitle>
                            <CardDescription className="mt-2 text-sm">
                              {concert.date && <span className="font-medium text-foreground mr-2">{format(new Date(concert.date), 'MMM d, yyyy')}</span>}
                              {concert.venue && <span className="text-muted-foreground">@ {concert.venue}</span>}
                            </CardDescription>
                          </div>
                          <ChevronRight className="w-5 h-5 text-muted-foreground group-hover:text-primary transition-colors" />
                        </div>
                        <div className="mt-6 pt-4 border-t flex items-center text-xs font-semibold text-muted-foreground uppercase tracking-widest">
                          <Music className="w-3 h-3 mr-2" /> {concert.pieceCount} Pieces
                        </div>
                      </CardHeader>
                    </Card>
                  </Link>
                  </div>
                ))}
              </div>
            )}
            {!ensemble.archivedAt && (ensemble.archivedConcerts?.length ?? 0) > 0 && <ArchivedConcerts concerts={ensemble.archivedConcerts ?? []} ensembleId={ensemble.id} />}
            {isDirector && showArchive && <div className="rounded-xl border p-5"><h3 className="font-serif text-xl font-bold">Archived concerts</h3>{archivedConcerts.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No archived concerts.</p> : <div className="mt-3 space-y-2">{archivedConcerts.map(concert => <div key={concert.id} className="flex items-center justify-between rounded-lg border p-3"><span>{concert.title} <span className="text-sm text-muted-foreground">· {concert.pieceCount} pieces</span></span><Button size="sm" onClick={() => restoreConcert.mutate({ concertId: concert.id }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetEnsembleQueryKey(id!) }); queryClient.invalidateQueries({ queryKey: getListArchivedConcertsQueryKey(id!) }); toast.success('Concert restored'); }, onError: e => toast.error(e.message || 'Unable to restore concert') })}>Restore</Button></div>)}</div>}</div>}
          </div>
        </div>
      </div>

      {/* Right Sidebar - Members */}
      <aside className="w-80 lg:w-96 border-l bg-card flex flex-col h-full shrink-0 shadow-sm z-10">
        <div className="p-6 border-b bg-card">
          <h3 className="font-serif font-bold text-lg flex items-center gap-2 text-foreground">
            <Users className="w-5 h-5 text-primary" /> Personnel
          </h3>
          {isDirector && <InstrumentCatalog ensembleId={id!} instruments={instruments ?? []} />}
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {members?.map(member => (
            <RosterMember key={member.id} ensembleId={id!} member={member} instruments={instruments?.map((instrument) => instrument.name) ?? []} canEdit={isDirector} isSelf={member.userId === user?.id} />
          ))}
        </div>
      </aside>
      <AlertDialog open={Boolean(pending)} onOpenChange={open => !open && setPending(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{pending === 'delete' ? 'Delete this ensemble?' : 'Archive this ensemble?'}</AlertDialogTitle><AlertDialogDescription>{pending === 'delete' ? 'This permanently removes this ensemble and its scoped concerts, pieces, memberships, and files. User accounts and other ensembles are not affected.' : 'Archived ensembles are hidden from normal views and can be restored from the director Archive view.'}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction className={pending === 'delete' ? 'bg-destructive text-destructive-foreground' : ''} onClick={event => { event.preventDefault(); const action = pending === 'delete' ? deleteEnsemble : archiveEnsemble; action.mutate({ ensembleId: id! }, { onSuccess: () => { toast.success(pending === 'delete' ? 'Ensemble deleted' : 'Ensemble archived'); window.location.assign('/'); }, onError: e => toast.error(e.message || 'Unable to complete request') }); }}>Confirm</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}

function ArchivedConcerts({ concerts, ensembleId }: { concerts: { id: string; title: string; pieceCount: number }[]; ensembleId: string }) {
  const [open, setOpen] = useState(false);
  return <div className="rounded-xl border bg-muted/20 p-5"><button className="flex w-full items-center justify-between text-left" onClick={() => setOpen(value => !value)}><span className="font-serif text-xl font-bold">Archived concerts</span><ChevronDown className={`h-5 w-5 transition-transform ${open ? '' : '-rotate-90'}`} /></button>{open && <div className="mt-3 space-y-2">{concerts.map(concert => <Link key={concert.id} href={`/ensembles/${ensembleId}/concerts/${concert.id}`} className="block rounded border bg-background p-3 hover:border-primary/40"><span className="font-medium">{concert.title}</span><span className="ml-2 text-sm text-muted-foreground">{concert.pieceCount} pieces · read-only</span></Link>)}</div>}</div>;
}

type CsvRosterRow = { line: number; studentName: string; grade: string; mainInstrument: string; skipped: boolean; parseError?: string };
const canonical = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();

function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let field = ''; let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted && char === '"' && text[index + 1] === '"') { field += char; index += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { row.push(field); field = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field); if (row.some((value) => value.trim())) rows.push(row); row = []; field = '';
    } else field += char;
  }
  if (quoted) throw new Error('CSV has an unclosed quoted value.');
  row.push(field); if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

function RosterImportPanel({ ensembleId, instruments }: { ensembleId: string; instruments: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(() => localStorage.getItem(`scoresync:import-roster:${ensembleId}`) !== 'collapsed');
  const [rows, setRows] = useState<CsvRosterRow[]>([]);
  const [fileError, setFileError] = useState('');
  const queryClient = useQueryClient();
  const importRoster = useImportEnsembleRoster();
  const reviewClaim = useReviewEnsembleRosterClaim();
  const approveAll = useApproveAllPendingEnsembleRosterClaims();
  const [approveAllOpen, setApproveAllOpen] = useState(false);
  const { data: records } = useListEnsembleRosterRecords(ensembleId);
  const catalog = new Map(instruments.map((instrument) => [canonical(instrument.name), instrument.name]));
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: getListEnsembleRosterRecordsQueryKey(ensembleId) });
    queryClient.invalidateQueries({ queryKey: getListEnsembleMembersQueryKey(ensembleId) });
    queryClient.invalidateQueries({ queryKey: getGetEnsembleStatsQueryKey(ensembleId) });
    queryClient.invalidateQueries({ queryKey: getGetEnsembleQueryKey(ensembleId) });
    queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListEnsemblesQueryKey() });
  };
  const rowIssue = (row: CsvRosterRow, allRows = rows) => {
    if (row.parseError) return row.parseError;
    if (!row.studentName.trim() || !row.grade.trim() || !row.mainInstrument.trim()) return 'Name, grade, and main instrument are required';
    if (!catalog.has(canonical(row.mainInstrument))) return 'Unknown instrument';
    if (allRows.filter((item) => !item.skipped && canonical(item.studentName) === canonical(row.studentName)).length > 1) return 'Duplicate student name';
    return '';
  };
  const loadFile = async (file?: File) => {
    if (!file) return;
    setFileError('');
    if (!file.name.toLocaleLowerCase().endsWith('.csv')) { setFileError('Upload a .csv file exported from Google Sheets.'); return; }
    try {
      const parsed = parseCsv(await file.text());
      const headers = parsed.shift()?.map(canonical) ?? [];
      const required = ['student name', 'grade', 'main instrument'];
      if (required.some((header) => !headers.includes(header))) { setFileError('Required headers: student name, grade, main instrument.'); setRows([]); return; }
      const indexes = required.map((header) => headers.indexOf(header));
      setRows(parsed.map((values, index) => ({ line: index + 2, studentName: values[indexes[0]]?.trim() ?? '', grade: values[indexes[1]]?.trim() ?? '', mainInstrument: values[indexes[2]]?.trim() ?? '', skipped: false })));
    } catch (error) { setFileError(error instanceof Error ? error.message : 'Unable to read CSV.'); }
  };
  const updateRow = (index: number, key: keyof Pick<CsvRosterRow, 'studentName' | 'grade' | 'mainInstrument' | 'skipped'>, value: string | boolean) => setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, [key]: value } : row));
  const readyRows = rows.filter((row) => !row.skipped && !rowIssue(row));
  const importRows = () => importRoster.mutate({ ensembleId, data: { records: readyRows.map((row) => ({ studentName: row.studentName.trim(), grade: row.grade.trim(), mainInstrument: catalog.get(canonical(row.mainInstrument))! })) } }, {
    onSuccess: (result) => { toast.success(`Imported ${result.importedCount} roster record${result.importedCount === 1 ? '' : 's'}.`); setRows([]); refresh(); },
    onError: (error) => toast.error(error.message || 'Unable to import roster'),
  });
  const rosterStatus = (record: NonNullable<typeof records>[number]) => {
    if (record.claimStatus === 'approved') return 'Joined';
    if (record.source === 'unlisted') return 'Unlisted request';
    if (record.claimStatus === 'pending') return 'Pending confirmation';
    return 'Not yet joined';
  };
  const statusRank = (record: NonNullable<typeof records>[number]) => {
    if (record.source === 'unlisted' && record.claimStatus !== 'approved') return 0;
    if (record.claimStatus === 'pending') return 1;
    if (record.claimStatus === 'approved') return 2;
    return 3;
  };
  const sortedRecords = [...(records ?? [])].sort((left, right) => statusRank(left) - statusRank(right) || left.studentName.localeCompare(right.studentName));
  const review = (recordId: string, approve: boolean) => reviewClaim.mutate({ ensembleId, recordId, data: { approve } }, {
    onSuccess: () => { refresh(); toast.success(approve ? 'Claim approved' : 'Claim rejected'); },
    onError: (error) => toast.error(error.message || `Unable to ${approve ? 'approve' : 'reject'} claim`),
  });
  return <div className="mt-6 rounded-xl border bg-muted/20 p-4">
    <button className="flex items-center gap-2 text-sm font-semibold" onClick={() => setOpen(value => { localStorage.setItem(`scoresync:import-roster:${ensembleId}`, value ? 'collapsed' : 'expanded'); return !value; })}>CSV roster import <ChevronDown className={`w-4 h-4 transition-transform ${open ? '' : '-rotate-90'}`} /></button>{open && <><p className="mt-1 text-xs text-muted-foreground">Export a Google Sheet as CSV. Required columns: student name, grade, main instrument.</p>
    <Input className="mt-3 h-9 text-xs" type="file" accept=".csv,text/csv" onChange={(event) => loadFile(event.target.files?.[0])} />
    {fileError && <p className="mt-2 text-xs text-destructive">{fileError}</p>}
    {rows.length > 0 && <div className="mt-3 space-y-2"><p className="text-xs text-muted-foreground">Preview: {readyRows.length} valid · {rows.filter((row) => !row.skipped && rowIssue(row).includes('Duplicate')).length} duplicate · {rows.filter((row) => !row.skipped && rowIssue(row) === 'Unknown instrument').length} unknown instrument · {rows.filter((row) => !row.skipped && rowIssue(row) && !rowIssue(row).includes('Duplicate') && rowIssue(row) !== 'Unknown instrument').length} other errors</p>
      <div className="max-h-64 overflow-y-auto space-y-2">{rows.map((row, index) => { const issue = rowIssue(row); return <div key={row.line} className="grid grid-cols-[auto_1fr_1fr_1fr] gap-2 rounded border p-2 text-xs"><input aria-label={`Skip line ${row.line}`} type="checkbox" checked={row.skipped} onChange={(event) => updateRow(index, 'skipped', event.target.checked)} /><Input value={row.studentName} onChange={(event) => updateRow(index, 'studentName', event.target.value)} placeholder="Student name" className="h-7 text-xs" /><Input value={row.grade} onChange={(event) => updateRow(index, 'grade', event.target.value)} placeholder="Grade" className="h-7 text-xs" /><Input value={row.mainInstrument} onChange={(event) => updateRow(index, 'mainInstrument', event.target.value)} placeholder="Instrument" className="h-7 text-xs" />{!row.skipped && issue && <p className="col-span-4 text-destructive">Line {row.line}: {issue}</p>}</div>; })}</div>
      <Button size="sm" className="mt-2" onClick={importRows} disabled={!readyRows.length || importRoster.isPending}>{importRoster.isPending ? 'Importing…' : `Import ${readyRows.length} valid row${readyRows.length === 1 ? '' : 's'}`}</Button>
    </div>}
    <div className="mt-4 border-t pt-3">
      <div className="flex items-baseline justify-between gap-2"><p className="text-xs font-semibold">Roster status</p><div className="flex items-center gap-2"><span className="text-[11px] text-muted-foreground">{sortedRecords.length} record{sortedRecords.length === 1 ? '' : 's'}</span>{sortedRecords.some((record) => record.claimStatus === 'pending') && <Button size="sm" className="h-7 text-[10px]" onClick={() => setApproveAllOpen(true)} disabled={approveAll.isPending}>Approve all pending requests</Button>}</div></div>
      {sortedRecords.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">Import a CSV to start tracking roster status.</p> : <div className="mt-2 max-h-96 overflow-y-auto rounded border">
        <table className="w-full text-left text-xs"><thead className="sticky top-0 bg-muted text-muted-foreground"><tr><th className="p-2 font-medium">Student</th><th className="p-2 font-medium">Roster details</th><th className="p-2 font-medium">Status / account</th></tr></thead><tbody>
          {sortedRecords.map((record) => { const status = rosterStatus(record); const actionable = record.claimStatus === 'pending'; return <tr key={record.id} className="border-t align-top"><td className="p-2 font-medium">{record.studentName}</td><td className="p-2">{record.grade}<br /><span className="text-muted-foreground">{record.mainInstrument}</span></td><td className="p-2"><Badge variant={status === 'Joined' ? 'secondary' : 'outline'} className="mb-1 text-[10px]">{status}</Badge>{record.memberName ? <p>Member: {record.memberName}</p> : record.claimantName ? <p>Account: {record.claimantName}</p> : <p className="text-muted-foreground">No linked account</p>}{actionable && <div className="mt-2 flex gap-1"><Button size="sm" className="h-6 px-2 text-[10px]" disabled={reviewClaim.isPending} onClick={() => review(record.id, true)}>Approve</Button><Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" disabled={reviewClaim.isPending} onClick={() => review(record.id, false)}>Reject</Button></div>}</td></tr>; })}
        </tbody></table>
      </div>}
    </div>
    <AlertDialog open={approveAllOpen} onOpenChange={setApproveAllOpen}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Approve all pending requests?</AlertDialogTitle><AlertDialogDescription>Each request will be checked again before approval. Invalid or no-longer-pending requests will be skipped, and all other valid requests will still be approved.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={approveAll.isPending}>Cancel</AlertDialogCancel><AlertDialogAction disabled={approveAll.isPending} onClick={(event) => { event.preventDefault(); approveAll.mutate({ ensembleId }, { onSuccess: (result) => { setApproveAllOpen(false); refresh(); toast.success(`${result.approvedCount} request${result.approvedCount === 1 ? '' : 's'} approved.${result.skipped.length ? ` ${result.skipped.length} skipped because they were no longer valid.` : ''}`); }, onError: (error) => toast.error(error.message || 'Unable to approve pending requests') }); }}>{approveAll.isPending ? 'Approving…' : 'Approve requests'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </>}</div>;
}

function InstrumentCatalog({ ensembleId, instruments }: { ensembleId: string; instruments: { id: string; name: string; isDefault: boolean }[] }) {
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editedName, setEditedName] = useState('');
  const queryClient = useQueryClient();
  const createInstrument = useCreateEnsembleInstrument();
  const updateInstrument = useUpdateEnsembleInstrument();
  const deleteInstrument = useDeleteEnsembleInstrument();
  const refresh = () => queryClient.invalidateQueries({ queryKey: getListEnsembleInstrumentsQueryKey(ensembleId) });
  const add = () => createInstrument.mutate({ ensembleId, data: { name } }, {
    onSuccess: () => { setName(''); refresh(); toast.success('Custom instrument added'); },
    onError: (error) => toast.error(error.message || 'Unable to add instrument'),
  });
  const rename = (instrumentId: string) => updateInstrument.mutate({ ensembleId, instrumentId, data: { name: editedName } }, {
    onSuccess: () => { setEditingId(null); refresh(); queryClient.invalidateQueries({ queryKey: getListEnsembleMembersQueryKey(ensembleId) }); toast.success('Custom instrument renamed'); },
    onError: (error) => toast.error(error.message || 'Unable to rename instrument'),
  });
  const remove = (instrumentId: string) => deleteInstrument.mutate({ ensembleId, instrumentId }, {
    onSuccess: () => { refresh(); toast.success('Custom instrument deleted'); },
    onError: (error) => toast.error(error.message || 'Unable to delete instrument'),
  });
  return <div className="mt-4">
    <p className="text-xs font-medium text-muted-foreground">Instrument catalog · {instruments.length} instruments</p>
    <div className="mt-2 flex gap-2"><Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Add custom instrument" className="h-8 text-xs" /><Button size="sm" className="h-8" onClick={add} disabled={!name.trim() || createInstrument.isPending}>Add</Button></div>
    <div className="mt-3 max-h-48 space-y-1 overflow-y-auto">
      {instruments.map((instrument) => <div key={instrument.id} className="flex items-center gap-2 rounded px-1 py-1 text-xs">
        {editingId === instrument.id ? <><Input value={editedName} onChange={(event) => setEditedName(event.target.value)} className="h-7 text-xs" /><Button size="sm" className="h-7" onClick={() => rename(instrument.id)} disabled={!editedName.trim() || updateInstrument.isPending}>Save</Button><Button size="sm" variant="ghost" className="h-7" onClick={() => setEditingId(null)}>Cancel</Button></> : <><span className="flex-1 truncate">{instrument.name}</span>{instrument.isDefault ? <Badge variant="secondary" className="text-[9px]">Built-in</Badge> : <><Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => { setEditingId(instrument.id); setEditedName(instrument.name); }}>Rename</Button><AlertDialog><AlertDialogTrigger asChild><Button size="sm" variant="ghost" className="h-7 px-2 text-destructive">Delete</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete {instrument.name}?</AlertDialogTitle><AlertDialogDescription>This deletes the custom instrument only if no ensemble member is currently assigned to it.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => remove(instrument.id)} disabled={deleteInstrument.isPending}>Delete instrument</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></>}</>}
      </div>)}
    </div>
  </div>;
}

function RosterMember({ ensembleId, member, instruments, canEdit, isSelf }: { ensembleId: string; member: any; instruments: string[]; canEdit: boolean; isSelf: boolean }) {
  const [editing, setEditing] = useState(false);
  const [grade, setGrade] = useState(member.grade || '');
  const [mainInstrument, setMainInstrument] = useState(member.mainInstrument || '');
  const [leadershipTitle, setLeadershipTitle] = useState(member.leadershipTitle || '');
  const queryClient = useQueryClient();
  const updateMember = useUpdateEnsembleMember();
  const updateMyMembership = useUpdateMyEnsembleMembership();
  const removeMember = useRemoveEnsembleMember();
  const refresh = () => queryClient.invalidateQueries({ queryKey: getListEnsembleMembersQueryKey(ensembleId) });
  const saveDirectorEdit = () => updateMember.mutate({ ensembleId, memberId: member.id, data: { grade: grade || null, mainInstrument: mainInstrument || null, leadershipTitle: leadershipTitle || null } }, {
    onSuccess: () => { refresh(); setEditing(false); toast.success('Roster information updated'); }, onError: (error) => toast.error(error.message || 'Unable to update roster member'),
  });
  const save = () => isSelf && !canEdit
    ? updateMyMembership.mutate({ ensembleId, data: { mainInstrument } }, { onSuccess: () => { refresh(); setEditing(false); toast.success('Your instrument was updated for this ensemble'); }, onError: (error) => toast.error(error.message || 'Unable to update your instrument') })
    : saveDirectorEdit();
  return <div className="rounded-lg border border-transparent p-2 -mx-2 hover:border-border">
    <div className="flex items-center gap-3">
      <Avatar className="w-10 h-10 border border-border"><AvatarImage src={member.avatarUrl || ''} /><AvatarFallback className="bg-primary/10 text-primary font-bold">{member.name.slice(0, 1).toUpperCase()}</AvatarFallback></Avatar>
      <div className="flex-1 min-w-0"><p className="text-sm font-semibold truncate text-foreground">{member.name}</p><div className="mt-1 flex flex-wrap gap-1">{member.mainInstrument && <Badge variant="secondary" className="text-[10px]">{member.mainInstrument}</Badge>}{member.leadershipTitle && <Badge variant="outline" className="text-[10px]">Section leader</Badge>}{member.role === 'director' && <Badge variant="outline" className="text-[10px]">Director</Badge>}</div></div>
      {(canEdit || isSelf) && <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditing(!editing)} aria-label={`Edit ${member.name}`}><UserCog className="w-3.5 h-3.5" /></Button>}
    </div>
    {editing && <div className="mt-3 space-y-2 border-t pt-3">
      {canEdit && <Input value={grade} onChange={(event) => setGrade(event.target.value)} placeholder="Grade" className="h-8 text-xs" />}
      <select value={mainInstrument} onChange={(event) => setMainInstrument(event.target.value)} className="h-8 w-full rounded-md border bg-background px-2 text-xs"><option value="">Select main instrument</option>{instruments.map((instrument) => <option key={instrument} value={instrument}>{instrument}</option>)}</select>
      {canEdit && member.role === 'musician' && <select value={leadershipTitle} onChange={(event) => setLeadershipTitle(event.target.value)} className="h-8 w-full rounded-md border bg-background px-2 text-xs"><option value="">No leadership title</option><option value="section_leader">Section leader</option></select>}
      <div className="flex justify-between gap-2"><Button size="sm" onClick={save} disabled={updateMember.isPending || updateMyMembership.isPending}>Save</Button>{canEdit && member.role === 'musician' && <AlertDialog><AlertDialogTrigger asChild><Button size="sm" variant="destructive"><UserMinus className="mr-1 h-3.5 w-3.5" /> Remove</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove {member.name}?</AlertDialogTitle><AlertDialogDescription>This removes their access to this ensemble only. Their account and other ensemble memberships are not affected.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => removeMember.mutate({ ensembleId, memberId: member.id }, { onSuccess: () => { refresh(); toast.success('Student removed from this ensemble'); }, onError: (error) => toast.error(error.message || 'Unable to remove student') })}>Remove student</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>}</div>
    </div>}
  </div>;
}

// Just an icon filler since FolderHeart wasn't imported properly earlier
function FolderHeart(props: any) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>
      <path d="M12 10c-1.1 0-2 .9-2 2s.9 3 2 4c1.1-1 2-2.5 2-4s-.9-2-2-2Z"/>
    </svg>
  );
}
