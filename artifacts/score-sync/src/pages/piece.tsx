import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useParams } from 'wouter';
import { useAssignOfficialPart, useCreateOfficialPart, useCreatePieceFile, useCreateSectionLeaderTask, useDeleteOfficialConductorScore, useDeleteOfficialPart, useDeletePieceFile, useGetOfficialPartAssignmentRoster, useGetPiece, useListConcertParticipants, useListOfficialParts, useListPieceSectionLeaderTasks, useListPieceFiles, useReplaceOfficialConductorScore, useUnassignOfficialPart, useUpdateOfficialPart, useUpdatePiece, useUpdateSectionLeaderTask, useDeletePiece } from '@workspace/api-client-react';
import { ArrowLeft, FileText, Upload, FileWarning, LoaderCircle, Trash2, Pencil, RefreshCw, Users, MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { OfficialPartAnnotationViewer } from '@/components/official-part-annotation-viewer';
import { PrivatePdfViewer } from '@/components/private-pdf-viewer';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const PDF_BUCKET = 'piece-pdfs';
const MAX_PDF_BYTES = 25 * 1024 * 1024;

type FileKind = 'conductor_score' | 'musician_part' | 'official_part' | 'official_conductor';
type ActiveViewer = { kind: 'official-part'; id: string } | { kind: 'conductor' } | { kind: 'roster' } | { kind: 'personal'; id: string } | null;
type OfficialSourcePendingDeletion = { kind: 'conductor'; name: string; assignmentCount: 0 } | { kind: 'part'; id: string; name: string; assignmentCount: number };
type OfficialSourcePendingEdit = { kind: 'conductor'; originalFilename: string } | { kind: 'part'; id: string; originalFilename: string; instrument: string; subtypeLabel: string; partLabel: string; assignmentCount: number };

export default function PieceViewer() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const { data: piece, isLoading: pieceLoading } = useGetPiece(id!);
  const signedUrlRequest = { cache: 'no-store' as RequestCache, headers: { 'Cache-Control': 'no-cache' } };
  const { data: fileData, isLoading: filesLoading, isError: filesError, refetch } = useListPieceFiles(id!, { request: signedUrlRequest });
  const { data: officialData, refetch: refetchOfficial } = useListOfficialParts(id!, { request: signedUrlRequest });
  const isDirector = Boolean(officialData?.canManageOfficialParts);
  const { data: assignmentData, refetch: refetchAssignments } = useGetOfficialPartAssignmentRoster(id!, { query: { enabled: Boolean(officialData?.canManageOfficialParts) } as any });
  const { data: concertParticipants = [] } = useListConcertParticipants(piece?.concertId ?? '', { query: { enabled: Boolean(isDirector && piece?.concertId) } as any });
  const { data: leaderTaskData, refetch: refetchLeaderTasks } = useListPieceSectionLeaderTasks(id!, { query: { enabled: isDirector } as any });
  const createFile = useCreatePieceFile();
  const createOfficialPart = useCreateOfficialPart();
  const replaceOfficialConductor = useReplaceOfficialConductorScore();
  const assignOfficialPart = useAssignOfficialPart();
  const unassignOfficialPart = useUnassignOfficialPart();
  const createSectionLeaderTask = useCreateSectionLeaderTask();
  const updateSectionLeaderTask = useUpdateSectionLeaderTask();
  const deleteFile = useDeletePieceFile();
  const deleteOfficialConductor = useDeleteOfficialConductorScore();
  const deleteOfficialPart = useDeleteOfficialPart();
  const updateOfficialPart = useUpdateOfficialPart();
  const updatePiece = useUpdatePiece(); const deletePiece = useDeletePiece();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeViewer, setActiveViewer] = useState<ActiveViewer>(null);
  const [filePendingDeletion, setFilePendingDeletion] = useState<typeof files[number] | null>(null);
  const [officialSourcePendingDeletion, setOfficialSourcePendingDeletion] = useState<OfficialSourcePendingDeletion | null>(null);
  const [officialSourcePendingEdit, setOfficialSourcePendingEdit] = useState<OfficialSourcePendingEdit | null>(null);
  const [uploadKind, setUploadKind] = useState<FileKind>('musician_part');
  const [uploadState, setUploadState] = useState<{ label: string; progress: number } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false); const [deleteOpen, setDeleteOpen] = useState(false); const [title, setTitle] = useState(''); const [composer, setComposer] = useState('');
  const [officialInstrument, setOfficialInstrument] = useState(''); const [officialSubtype, setOfficialSubtype] = useState(''); const [officialLabel, setOfficialLabel] = useState('');

  const files = fileData?.files ?? [];
  const selectedFile = useMemo(
    () => files.find((file) => file.id === selectedId) ?? files[0] ?? null,
    [files, selectedId],
  );
  const displayedOfficialPart = officialData?.myAssignedPart ?? null;
  const activeOfficialPart = useMemo(() => {
    if (activeViewer?.kind === 'official-part') return officialData?.parts.find(part => part.id === activeViewer.id) ?? null;
    return null;
  }, [activeViewer, officialData?.parts]);
  const activePersonalFile = activeViewer?.kind === 'personal' ? files.find(file => file.id === activeViewer.id) ?? null : null;
  const viewerFile = isDirector
    ? (activeViewer?.kind === 'conductor' ? officialData?.conductorScore ?? null : activeOfficialPart ?? activePersonalFile ?? null)
    : (activePersonalFile ?? activeOfficialPart ?? displayedOfficialPart);

  useEffect(() => {
    if (fileData?.canUploadConductorScore && uploadKind !== 'conductor_score' && !selectedFile) {
      setUploadKind('conductor_score');
    }
  }, [fileData?.canUploadConductorScore, selectedFile, uploadKind]);
  useEffect(() => { if (piece) { setTitle(piece.title); setComposer(piece.composer || ''); } }, [piece]);
  useEffect(() => {
    if (!officialData || activeViewer) return;
    if (officialData.canManageOfficialParts) {
      // Annotations belong to official parts, not the conductor score. Prefer
      // an annotatable source when one is available; the conductor score
      // remains selectable from the official library.
      if (officialData.parts[0]) setActiveViewer({ kind: 'official-part', id: officialData.parts[0].id });
      else if (officialData.conductorScore) setActiveViewer({ kind: 'conductor' });
      else setActiveViewer({ kind: 'roster' });
    } else if (officialData.myAssignedPart) setActiveViewer({ kind: 'official-part', id: officialData.myAssignedPart.id });
  }, [officialData, activeViewer]);

  async function refreshSignedUrls() {
    try {
      await Promise.all([refetch(), refetchOfficial(), isDirector ? refetchAssignments() : Promise.resolve()]);
      toast.success('Refreshed private viewer link.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Unable to refresh the private viewer link.'); }
  }

  const refreshActiveOfficialPdf = useCallback(async () => {
    const result = await refetchOfficial();
    if (activeViewer?.kind === 'conductor') return result.data?.conductorScore?.signedUrl ?? null;
    if (activeViewer?.kind === 'official-part') return result.data?.parts.find(part => part.id === activeViewer.id)?.signedUrl ?? null;
    return null;
  }, [activeViewer, refetchOfficial]);

  const refreshActivePersonalPdf = useCallback(async () => {
    const result = await refetch();
    return activeViewer?.kind === 'personal'
      ? result.data?.files.find(file => file.id === activeViewer.id)?.signedUrl ?? null
      : null;
  }, [activeViewer, refetch]);

  async function uploadPdf(file: File) {
    if (!id || !user) return;
    const maxBytes = fileData?.maxUploadBytes ?? MAX_PDF_BYTES;
    if (!file.name.toLowerCase().endsWith('.pdf') || (file.type && file.type !== 'application/pdf')) {
      setUploadError('Please choose a PDF file.');
      return;
    }
    if (file.size === 0 || file.size > maxBytes) {
      setUploadError(`PDFs must be no larger than ${Math.floor(maxBytes / 1024 / 1024)} MB.`);
      return;
    }

    setUploadError(null);
    setUploadState({ label: 'Uploading securely…', progress: 45 });
    const storageKind = uploadKind === 'official_part' ? 'official_part' : uploadKind === 'official_conductor' ? 'official_conductor' : uploadKind;
    const storagePath = `pieces/${id}/${storageKind}/${user.id}/${crypto.randomUUID()}.pdf`;
    const { error: storageError } = await supabase.storage.from(PDF_BUCKET).upload(storagePath, file, {
      contentType: 'application/pdf',
      upsert: false,
    });
    if (storageError) {
      setUploadState(null);
      setUploadError(storageError.message);
      return;
    }

    try {
      setUploadState({ label: 'Creating version record…', progress: 85 });
      if (uploadKind === 'official_part') {
        if (!officialInstrument.trim() || !officialLabel.trim()) throw new Error('Instrument and part label are required for an official part.');
        await createOfficialPart.mutateAsync({ pieceId: id, data: { instrument: officialInstrument.trim(), subtypeLabel: officialSubtype.trim() || null, partLabel: officialLabel.trim(), originalFilename: file.name, storagePath } });
        setOfficialInstrument(''); setOfficialSubtype(''); setOfficialLabel('');
      } else if (uploadKind === 'official_conductor') {
        await replaceOfficialConductor.mutateAsync({ pieceId: id, data: { originalFilename: file.name, storagePath } });
      } else {
        await createFile.mutateAsync({ pieceId: id, data: { fileKind: uploadKind, originalFilename: file.name, storagePath } });
      }
      setUploadState({ label: 'Upload complete', progress: 100 });
      await Promise.all([refetch(), refetchOfficial()]);
      toast.success(uploadKind === 'official_part' ? 'Official part uploaded.' : uploadKind === 'official_conductor' ? 'Official conductor score updated.' : `${uploadKind === 'conductor_score' ? 'Conductor score' : 'Personal part'} uploaded.`);
      window.setTimeout(() => setUploadState(null), 700);
    } catch (error) {
      setUploadState(null);
      setUploadError(error instanceof Error ? error.message : 'The file uploaded but could not be recorded. Please try again.');
    }
  }

  async function deletePdf() {
    if (!id || !filePendingDeletion) return;
    try {
      await deleteFile.mutateAsync({ pieceId: id, fileId: filePendingDeletion.id });
      if (selectedId === filePendingDeletion.id) setSelectedId(null);
      setFilePendingDeletion(null);
      await refetch();
      toast.success('PDF deleted.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete the PDF. Please try again.');
    }
  }

  async function deleteOfficialSource() {
    if (!id || !officialSourcePendingDeletion) return;
    try {
      let removedAssignmentCount = officialSourcePendingDeletion.assignmentCount;
      if (officialSourcePendingDeletion.kind === 'conductor') {
        await deleteOfficialConductor.mutateAsync({ pieceId: id });
      } else {
        const result = await deleteOfficialPart.mutateAsync({ pieceId: id, partId: officialSourcePendingDeletion.id });
        removedAssignmentCount = result.removedAssignmentCount;
      }
      setOfficialSourcePendingDeletion(null);
      setActiveViewer({ kind: 'roster' });
      await Promise.all([refetchOfficial(), refetchAssignments(), refetchLeaderTasks()]);
      toast.success(officialSourcePendingDeletion.kind === 'part' && removedAssignmentCount > 0
        ? `Official part permanently deleted and ${removedAssignmentCount} musician ${removedAssignmentCount === 1 ? 'assignment was' : 'assignments were'} removed.`
        : 'Official source permanently deleted.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not permanently delete this official source. Please try again.');
    }
  }

  async function saveOfficialSourceDetails() {
    if (!id || !officialSourcePendingEdit) return;
    try {
      if (officialSourcePendingEdit.kind === 'conductor') {
        await replaceOfficialConductor.mutateAsync({ pieceId: id, data: { originalFilename: officialSourcePendingEdit.originalFilename } });
      } else {
        await updateOfficialPart.mutateAsync({ pieceId: id, partId: officialSourcePendingEdit.id, data: {
          instrument: officialSourcePendingEdit.instrument,
          subtypeLabel: officialSourcePendingEdit.subtypeLabel.trim() || null,
          partLabel: officialSourcePendingEdit.partLabel,
        } });
      }
      setOfficialSourcePendingEdit(null);
      await Promise.all([refetchOfficial(), refetchAssignments()]);
      toast.success('Official source details updated. The PDF and version are unchanged.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update official source details. Please try again.');
    }
  }

  if (pieceLoading || !piece) return <div className="p-8 w-full"><Skeleton className="h-[80vh] w-full" /></div>;

  return (
    <div className="flex h-full overflow-hidden bg-[#e0deda]">
      <main className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-black/10 bg-background flex items-center px-6 shrink-0 justify-between shadow-sm z-10">
          <div className="flex items-center gap-4 min-w-0">
            <button onClick={() => setLocation(`/ensembles/${piece.ensembleId}/concerts/${piece.concertId}`)} className="text-muted-foreground hover:text-primary p-2 -ml-2 rounded-full hover:bg-muted" aria-label="Back to concert">
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              {editing ? <div className="flex items-center gap-2"><Input className="h-8" value={title} onChange={e => setTitle(e.target.value)} /><Input className="h-8" value={composer} onChange={e => setComposer(e.target.value)} placeholder="Composer" /><Button size="sm" onClick={() => updatePiece.mutate({ pieceId: id!, data: { title, composer } }, { onSuccess: () => { setEditing(false); toast.success('Piece updated'); window.location.reload(); }, onError: e => toast.error(e.message || 'Unable to update piece') })}>Save</Button></div> : <><h1 className="font-serif font-bold text-lg leading-tight text-foreground truncate">{piece.title}</h1><p className="text-xs font-medium text-muted-foreground truncate">{piece.composer || 'Score library'}</p></>}
            </div>
          </div>
          <div className="flex items-center gap-2">{fileData?.canUploadConductorScore && <><Button size="icon" variant="ghost" onClick={() => setEditing(value => !value)} aria-label="Edit piece"><Pencil className="w-4 h-4" /></Button><Button size="icon" variant="ghost" className="text-destructive" onClick={() => setDeleteOpen(true)} aria-label="Delete piece"><Trash2 className="w-4 h-4" /></Button></>}<Button size="sm" variant="outline" onClick={() => void refreshSignedUrls()}><RefreshCw className="mr-1 h-3.5 w-3.5" /> Refresh viewer</Button>{viewerFile && <Badge variant="outline" className="font-mono text-xs shrink-0">v{viewerFile.versionNumber}</Badge>}</div>
        </header>

        <div className="flex-1 min-h-0 p-4 bg-muted/30">
          {filesLoading ? <Skeleton className="w-full h-full" /> : filesError ? (
            <EmptyState title="Couldn’t load files" detail="Refresh the page and try again." />
          ) : isDirector && activeViewer?.kind === 'roster' ? (
            <AssignmentRosterPanel roster={assignmentData?.roster ?? []} />
          ) : activeOfficialPart ? (
            <OfficialPartAnnotationViewer pieceId={id!} target={{ kind: 'official_part', ...activeOfficialPart }} userId={user?.id} isDirector={isDirector} isSectionLeader={Boolean(officialData?.canViewSectionLibrary)} assignedPartId={displayedOfficialPart?.id} shareableParts={officialData?.parts ?? []} onRefreshSignedUrl={refreshActiveOfficialPdf} />
          ) : isDirector && activeViewer?.kind === 'conductor' && officialData?.conductorScore ? (
            <OfficialPartAnnotationViewer pieceId={id!} target={{ kind: 'conductor_score', ...officialData.conductorScore }} userId={user?.id} isDirector={isDirector} isSectionLeader={false} shareableParts={officialData?.parts ?? []} onRefreshSignedUrl={refreshActiveOfficialPdf} />
          ) : viewerFile ? (
            <PrivatePdfViewer originalFilename={viewerFile.originalFilename} signedUrl={viewerFile.signedUrl} onRefreshSignedUrl={refreshActivePersonalPdf} />
          ) : (
            <EmptyState title={isDirector ? 'No official source selected' : 'No assigned official part'} detail={isDirector ? 'Upload a conductor score or official part, then select it from the official library.' : 'Your director has not assigned an official part for this piece yet.'} />
          )}
        </div>
      </main>

      <aside className="w-80 lg:w-96 border-l border-black/10 bg-card flex flex-col shrink-0">
        <div className="p-5 border-b">
          <h2 className="font-semibold">Score library</h2>
          <p className="text-xs text-muted-foreground mt-1">Private files expire from this viewer after 5 minutes; refresh to request a new link.</p>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {!isDirector && displayedOfficialPart && <button type="button" onClick={() => setActiveViewer({ kind: 'official-part', id: displayedOfficialPart.id })} className="w-full rounded-lg border border-primary bg-primary/5 p-3 text-left"><p className="text-xs font-semibold uppercase tracking-wide text-primary">My assigned part</p><p className="mt-1 text-sm font-medium">{displayedOfficialPart.instrument}{displayedOfficialPart.subtypeLabel ? ` · ${displayedOfficialPart.subtypeLabel}` : ''} · {displayedOfficialPart.partLabel}</p><p className="text-xs text-muted-foreground">v{displayedOfficialPart.versionNumber} · {formatPageCount(displayedOfficialPart.pageCount)}</p></button>}
          {!isDirector && officialData?.canViewSectionLibrary && <section className="space-y-2 rounded-lg border p-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-primary">Section library</p><p className="text-xs text-muted-foreground">Official parts for your instrument section only.</p></div>{officialData.parts.map(part => <button key={part.id} type="button" onClick={() => setActiveViewer({ kind: 'official-part', id: part.id })} className={`w-full rounded border px-2 py-2 text-left text-sm ${activeViewer?.kind === 'official-part' && activeViewer.id === part.id ? 'border-primary bg-primary/5' : 'hover:bg-muted'}`}><span className="font-medium">{part.subtypeLabel ? `${part.subtypeLabel} · ` : ''}{part.partLabel}</span><span className="block truncate text-xs text-muted-foreground">{part.originalFilename} · v{part.versionNumber}</span></button>)}{officialData.parts.length === 0 && <p className="text-sm text-muted-foreground">No official parts are available for this concert section.</p>}</section>}
          {isDirector && officialData && <OfficialLibrary directorData={officialData} roster={assignmentData?.roster ?? []} participants={concertParticipants} tasks={leaderTaskData?.tasks ?? []} activeViewer={activeViewer} onView={setActiveViewer} onEditSource={setOfficialSourcePendingEdit} onDeleteSource={setOfficialSourcePendingDeletion} onAssign={async (membershipId, officialPartId) => { if (officialPartId) await assignOfficialPart.mutateAsync({ pieceId: id!, data: { membershipId, officialPartId } }); else await unassignOfficialPart.mutateAsync({ pieceId: id!, data: { membershipId } }); await Promise.all([refetchAssignments(), refetchOfficial()]); toast.success(officialPartId ? 'Official part assignment saved.' : 'Official part assignment removed.'); }} onDelegate={async (leaderMembershipId, instrument, dueAt) => { await createSectionLeaderTask.mutateAsync({ pieceId: id!, data: { leaderMembershipId, instrument, dueAt } }); await refetchLeaderTasks(); toast.success(`Delegated ${instrument} assignments.`); }} onUpdateDueDate={async (taskId, dueAt) => { await updateSectionLeaderTask.mutateAsync({ taskId, data: { dueAt } }); await refetchLeaderTasks(); toast.success(dueAt ? 'Due date updated.' : 'Due date cleared.'); }} />}
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground pt-2">Personal uploads</p>
          {files.map((file) => {
            const canDelete = fileData?.canUpload && (fileData.canUploadConductorScore || (file.fileKind === 'musician_part' && file.uploaderId === user?.id));
            return (
              <div key={file.id} className={`flex items-start gap-2 rounded-lg border p-3 transition-colors ${selectedFile?.id === file.id ? 'border-primary bg-primary/5' : 'hover:bg-muted/60'}`}>
                <button onClick={() => { setSelectedId(file.id); setActiveViewer({ kind: 'personal', id: file.id }); }} className="flex min-w-0 flex-1 gap-2 text-left">
                  <FileText className="w-4 h-4 mt-0.5 text-primary shrink-0" /><div className="min-w-0">
                    <p className="text-sm font-medium truncate">{file.originalFilename}</p>
                    <p className="text-xs text-muted-foreground mt-1">{file.fileKind === 'conductor_score' ? 'Conductor score' : 'Personal part'} · v{file.versionNumber} · {formatPageCount(file.pageCount)}</p>
                  </div>
                </button>
                {canDelete && <Button type="button" variant="ghost" size="icon" className="shrink-0 text-muted-foreground hover:text-destructive" aria-label={`Delete ${file.originalFilename}`} onClick={() => setFilePendingDeletion(file)}><Trash2 className="h-4 w-4" /></Button>}
              </div>
            );
          })}
          {!filesLoading && files.length === 0 && <p className="text-sm text-center text-muted-foreground py-6">No files you can view yet.</p>}
        </div>

        {(fileData?.canUpload || officialData?.canManageOfficialParts) && <div className="p-4 border-t space-y-3 bg-muted/20">
          <label className="text-sm font-semibold block">Upload PDF</label>
          {officialData?.canManageOfficialParts && (
            <div className="flex gap-2">
              <Button type="button" size="sm" variant={uploadKind === 'official_conductor' ? 'default' : 'outline'} onClick={() => setUploadKind('official_conductor')}>Conductor score</Button>
              <Button type="button" size="sm" variant={uploadKind === 'official_part' ? 'default' : 'outline'} onClick={() => setUploadKind('official_part')}>Official part</Button>
              <Button type="button" size="sm" variant={uploadKind === 'musician_part' ? 'default' : 'outline'} onClick={() => setUploadKind('musician_part')}>My part</Button>
            </div>
          )}
          {uploadKind === 'official_part' && <div className="grid grid-cols-3 gap-2"><Input value={officialInstrument} onChange={event => setOfficialInstrument(event.target.value)} placeholder="Instrument" /><Input value={officialSubtype} onChange={event => setOfficialSubtype(event.target.value)} placeholder="Subtype" /><Input value={officialLabel} onChange={event => setOfficialLabel(event.target.value)} placeholder="Part label" /></div>}
          {!fileData?.canUploadConductorScore && <p className="text-xs text-muted-foreground">Your upload is visible only to you and ensemble directors.</p>}
          <label className="block">
            <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={Boolean(uploadState)} onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void uploadPdf(file);
            }} />
            <Button type="button" className="w-full" disabled={Boolean(uploadState)} asChild>
              <span>{uploadState ? <LoaderCircle className="w-4 h-4 mr-2 animate-spin" /> : <Upload className="w-4 h-4 mr-2" />}{uploadState ? uploadState.label : `Upload ${uploadKind === 'official_conductor' ? 'conductor score' : uploadKind === 'official_part' ? 'official part' : uploadKind === 'conductor_score' ? 'conductor score' : 'my part'}`}</span>
            </Button>
          </label>
          {uploadState && <Progress value={uploadState.progress} className="h-2" aria-label={uploadState.label} />}
          {uploadError && <p role="alert" className="text-xs text-destructive">{uploadError}</p>}
          <p className="text-[11px] text-muted-foreground">PDF only · up to {Math.floor((fileData?.maxUploadBytes ?? MAX_PDF_BYTES) / 1024 / 1024)} MB</p>
        </div>}
      </aside>

      <AlertDialog open={Boolean(filePendingDeletion)} onOpenChange={(open) => { if (!open && !deleteFile.isPending) setFilePendingDeletion(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this PDF?</AlertDialogTitle>
            <AlertDialogDescription>
              {filePendingDeletion ? `“${filePendingDeletion.originalFilename}” will be permanently deleted from private storage and removed from this piece.` : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteFile.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={deleteFile.isPending} onClick={(event) => { event.preventDefault(); void deletePdf(); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleteFile.isPending ? 'Deleting…' : 'Delete PDF'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={Boolean(officialSourcePendingDeletion)} onOpenChange={(open) => { if (!open && !deleteOfficialConductor.isPending && !deleteOfficialPart.isPending) setOfficialSourcePendingDeletion(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Permanently delete this {officialSourcePendingDeletion?.kind === 'conductor' ? 'conductor score' : 'official part'}?</AlertDialogTitle>
            <AlertDialogDescription>
              {officialSourcePendingDeletion ? <>“{officialSourcePendingDeletion.name}” and all of its stored versions and file metadata will be permanently removed from private storage. {officialSourcePendingDeletion.kind === 'part' ? officialSourcePendingDeletion.assignmentCount > 0 ? `${officialSourcePendingDeletion.assignmentCount} assigned ${officialSourcePendingDeletion.assignmentCount === 1 ? 'musician will' : 'musicians will'} be unassigned.` : 'No musicians are currently assigned to this part.' : 'This does not affect personal musician uploads.'}</> : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteOfficialConductor.isPending || deleteOfficialPart.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={deleteOfficialConductor.isPending || deleteOfficialPart.isPending} onClick={(event) => { event.preventDefault(); void deleteOfficialSource(); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleteOfficialConductor.isPending || deleteOfficialPart.isPending ? 'Deleting…' : 'Delete permanently'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={Boolean(officialSourcePendingEdit)} onOpenChange={(open) => { if (!open && !replaceOfficialConductor.isPending && !updateOfficialPart.isPending) setOfficialSourcePendingEdit(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit {officialSourcePendingEdit?.kind === 'conductor' ? 'conductor score details' : 'official part details'}</DialogTitle>
            <DialogDescription>These changes update display metadata only. The private PDF and its version remain unchanged.</DialogDescription>
          </DialogHeader>
          {officialSourcePendingEdit?.kind === 'conductor' ? <label className="grid gap-1 text-sm font-medium">Display filename<Input value={officialSourcePendingEdit.originalFilename} onChange={(event) => setOfficialSourcePendingEdit({ ...officialSourcePendingEdit, originalFilename: event.target.value })} /></label> : officialSourcePendingEdit ? <div className="grid gap-3"><label className="grid gap-1 text-sm font-medium">Instrument<Input value={officialSourcePendingEdit.instrument} onChange={(event) => setOfficialSourcePendingEdit({ ...officialSourcePendingEdit, instrument: event.target.value })} /></label><label className="grid gap-1 text-sm font-medium">Subtype / transposition<Input value={officialSourcePendingEdit.subtypeLabel} onChange={(event) => setOfficialSourcePendingEdit({ ...officialSourcePendingEdit, subtypeLabel: event.target.value })} placeholder="Optional" /></label><label className="grid gap-1 text-sm font-medium">Part label<Input value={officialSourcePendingEdit.partLabel} onChange={(event) => setOfficialSourcePendingEdit({ ...officialSourcePendingEdit, partLabel: event.target.value })} /></label>{officialSourcePendingEdit.instrument.trim() !== (officialData?.parts.find((part) => part.id === officialSourcePendingEdit.id)?.instrument ?? '') && <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Changing the instrument can change section-leader library visibility. {officialSourcePendingEdit.assignmentCount > 0 ? `The ${officialSourcePendingEdit.assignmentCount} existing ${officialSourcePendingEdit.assignmentCount === 1 ? 'assignment stays' : 'assignments stay'} attached to this part; confirm this change intentionally.` : 'No current assignments will be changed.'}</p>}</div> : null}
          <DialogFooter><Button type="button" variant="outline" onClick={() => setOfficialSourcePendingEdit(null)}>Cancel</Button><Button type="button" disabled={replaceOfficialConductor.isPending || updateOfficialPart.isPending || !officialSourcePendingEdit?.originalFilename.trim() || (officialSourcePendingEdit.kind === 'part' && (!officialSourcePendingEdit.instrument.trim() || !officialSourcePendingEdit.partLabel.trim()))} onClick={() => void saveOfficialSourceDetails()}>{replaceOfficialConductor.isPending || updateOfficialPart.isPending ? 'Saving…' : 'Save details'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this piece?</AlertDialogTitle><AlertDialogDescription>This permanently deletes the piece, its file metadata, and its private PDF objects. This cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={event => { event.preventDefault(); deletePiece.mutate({ pieceId: id! }, { onSuccess: () => { toast.success('Piece deleted'); setLocation(`/ensembles/${piece.ensembleId}/concerts/${piece.concertId}`); }, onError: e => toast.error(e.message || 'Unable to delete piece') }); }}>Delete piece</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="h-full flex items-center justify-center"><div className="text-center p-12 max-w-md bg-background border rounded-xl shadow-sm"><FileWarning className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" /><h3 className="font-bold text-lg mb-2">{title}</h3><p className="text-sm text-muted-foreground">{detail}</p></div></div>;
}

function OfficialLibrary({ directorData, roster, participants, tasks, activeViewer, onView, onEditSource, onDeleteSource, onAssign, onDelegate, onUpdateDueDate }: { directorData: any; roster: any[]; participants: any[]; tasks: any[]; activeViewer: ActiveViewer; onView: (view: ActiveViewer) => void; onEditSource: (source: OfficialSourcePendingEdit) => void; onDeleteSource: (source: OfficialSourcePendingDeletion) => void; onAssign: (membershipId: string, officialPartId: string) => Promise<void>; onDelegate: (leaderMembershipId: string, instrument: string, dueAt: string | null) => Promise<void>; onUpdateDueDate: (taskId: string, dueAt: string | null) => Promise<void> }) {
  const [leaderId, setLeaderId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const leader = participants.find((participant: any) => participant.membershipId === leaderId);
  return <section className="space-y-3 rounded-lg border p-3">
    <div><p className="text-xs font-semibold uppercase tracking-wide text-primary">Official library</p><p className="text-xs text-muted-foreground">Director-only sources and participant assignments.</p></div>
    <div className="space-y-1">
      {directorData.conductorScore && <div className="flex gap-1"><button type="button" onClick={() => onView({ kind: 'conductor' })} className={`min-w-0 flex-1 rounded border px-2 py-2 text-left text-sm ${activeViewer?.kind === 'conductor' ? 'border-primary bg-primary/5' : 'hover:bg-muted'}`}><span className="font-medium">Conductor score</span><span className="block truncate text-xs text-muted-foreground">{directorData.conductorScore.originalFilename} · v{directorData.conductorScore.versionNumber}</span></button><OfficialSourceMenu label="conductor score" onEdit={() => onEditSource({ kind: 'conductor', originalFilename: directorData.conductorScore.originalFilename })} onDelete={() => onDeleteSource({ kind: 'conductor', name: directorData.conductorScore.originalFilename, assignmentCount: 0 })} /></div>}
      {directorData.parts.map((part: any) => { const assignmentCount = roster.filter((entry: any) => entry.assignedOfficialPart?.id === part.id).length; return <div key={part.id} className="flex gap-1"><button type="button" onClick={() => onView({ kind: 'official-part', id: part.id })} className={`min-w-0 flex-1 rounded border px-2 py-2 text-left text-sm ${activeViewer?.kind === 'official-part' && activeViewer.id === part.id ? 'border-primary bg-primary/5' : 'hover:bg-muted'}`}><span className="font-medium">{part.instrument}{part.subtypeLabel ? ` / ${part.subtypeLabel}` : ''} / {part.partLabel}</span><span className="block truncate text-xs text-muted-foreground">{part.originalFilename} · v{part.versionNumber}</span></button><OfficialSourceMenu label={`${part.instrument} ${part.partLabel}`} onEdit={() => onEditSource({ kind: 'part', id: part.id, originalFilename: part.originalFilename, instrument: part.instrument, subtypeLabel: part.subtypeLabel ?? '', partLabel: part.partLabel, assignmentCount })} onDelete={() => onDeleteSource({ kind: 'part', id: part.id, name: `${part.instrument}${part.subtypeLabel ? ` / ${part.subtypeLabel}` : ''} / ${part.partLabel}`, assignmentCount })} /></div>; })}
      {!directorData.conductorScore && directorData.parts.length === 0 && <p className="text-sm text-muted-foreground">No official sources yet.</p>}
    </div>
    <div className="border-t pt-3 space-y-2"><Button type="button" size="sm" variant={activeViewer?.kind === 'roster' ? 'default' : 'outline'} className="w-full" onClick={() => onView({ kind: 'roster' })}><Users className="mr-1 h-4 w-4" /> Assignment roster</Button>{activeViewer?.kind === 'roster' && <DirectorAssignmentControls roster={roster} parts={directorData.parts} onAssign={onAssign} />}</div>
    <div className="border-t pt-3 space-y-2"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Delegate section assignments</p><select className="h-8 w-full rounded border bg-background px-2 text-xs" value={leaderId} onChange={event => setLeaderId(event.target.value)}><option value="">Choose a participating section leader</option>{participants.filter((participant: any) => participant.leadershipTitle === 'section_leader' && participant.mainInstrument).map((participant: any) => <option key={participant.membershipId} value={participant.membershipId}>{participant.name} · {participant.mainInstrument}</option>)}</select><label className="block text-xs text-muted-foreground">Optional due date<Input className="mt-1" type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} /></label><Button type="button" size="sm" variant="outline" className="w-full" disabled={!leader} onClick={() => { if (leader) void onDelegate(leader.membershipId, leader.mainInstrument, dueDate ? `${dueDate}T12:00:00.000Z` : null); }}>Delegate this section</Button></div>
    {tasks.length > 0 && <div className="border-t pt-3 space-y-2"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Delegated tasks</p>{tasks.map((task: any) => <TaskDueDateEditor key={task.id} task={task} onSave={onUpdateDueDate} />)}</div>}
  </section>;
}

function OfficialSourceMenu({ label, onEdit, onDelete }: { label: string; onEdit: () => void; onDelete: () => void }) {
  return <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={`Manage ${label}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onSelect={onEdit}><Pencil className="h-4 w-4" />Edit details</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={onDelete}><Trash2 className="h-4 w-4" />Delete permanently</DropdownMenuItem></DropdownMenuContent></DropdownMenu>;
}

function TaskDueDateEditor({ task, onSave }: { task: any; onSave: (taskId: string, dueAt: string | null) => Promise<void> }) {
  const [dueDate, setDueDate] = useState(task.dueAt ? task.dueAt.slice(0, 10) : '');
  const overdue = Boolean(task.dueAt && (task.status === 'pending' || task.status === 'in_progress') && new Date(task.dueAt).getTime() < Date.now());
  return <div className="rounded border p-2 text-xs"><p className="font-medium">{task.instrument} · {task.leaderName} <span className="text-muted-foreground">({task.status})</span></p><div className="mt-2 flex gap-2"><Input type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} /><Button type="button" size="sm" variant="outline" onClick={() => void onSave(task.id, dueDate ? `${dueDate}T12:00:00.000Z` : null)}>Save</Button></div><p className={`mt-1 ${overdue ? 'text-destructive font-medium' : 'text-muted-foreground'}`}>{overdue ? 'Overdue' : dueDate ? `Due ${new Date(`${dueDate}T12:00:00`).toLocaleDateString()}` : 'No due date'}</p></div>;
}

function DirectorAssignmentControls({ roster, parts, onAssign }: { roster: any[]; parts: any[]; onAssign: (membershipId: string, officialPartId: string) => Promise<void> }) {
  return <div className="max-h-96 space-y-3 overflow-y-auto pr-1">{roster.length === 0 ? <p className="text-sm text-muted-foreground">No eligible musicians are participating in this concert.</p> : roster.map((entry: any) => {
    const normalizedInstrument = (entry.ensembleInstrument || '').trim().toLocaleLowerCase();
    const matches = parts.filter((part: any) => normalizedInstrument && part.instrument.trim().toLocaleLowerCase() === normalizedInstrument);
    const overrides = parts.filter((part: any) => !matches.some((match: any) => match.id === part.id));
    return <label key={entry.membershipId} className="block rounded border p-2 text-sm"><span className="block font-medium">{entry.musicianName}</span><span className="block text-xs text-muted-foreground mb-1">{entry.ensembleInstrument || 'Instrument not set'} · {entry.assignedOfficialPart ? `${entry.assignedOfficialPart.instrument} / ${entry.assignedOfficialPart.partLabel}` : 'Unassigned'}</span><select className="h-8 w-full rounded border bg-background px-2 text-xs" value={entry.assignedOfficialPart?.id ?? ''} onChange={event => void onAssign(entry.membershipId, event.target.value)}><option value="">Unassigned</option>{matches.length > 0 && <optgroup label="Matching instrument">{matches.map((part: any) => <option key={part.id} value={part.id}>{part.instrument}{part.subtypeLabel ? ` / ${part.subtypeLabel}` : ''} / {part.partLabel}</option>)}</optgroup>}{overrides.length > 0 && <optgroup label={matches.length ? 'Override: other official parts' : 'Official parts'}>{overrides.map((part: any) => <option key={part.id} value={part.id}>{part.instrument}{part.subtypeLabel ? ` / ${part.subtypeLabel}` : ''} / {part.partLabel}</option>)}</optgroup>}</select></label>;
  })}</div>;
}

function AssignmentRosterPanel({ roster }: { roster: any[] }) {
  return <div className="h-full overflow-y-auto rounded-md border bg-background p-6"><div className="mb-5 flex items-center gap-2"><Users className="h-5 w-5 text-primary" /><div><h2 className="font-serif text-xl font-bold">Official part assignment roster</h2><p className="text-sm text-muted-foreground">Choose or change assignments in the library panel.</p></div></div>{roster.length === 0 ? <p className="rounded border border-dashed p-5 text-sm text-muted-foreground">No participating musicians yet.</p> : <div className="divide-y rounded border">{roster.map((entry: any) => <div key={entry.membershipId} className="p-3"><p className="font-medium">{entry.musicianName}</p><p className="text-sm text-muted-foreground">{entry.ensembleInstrument || 'Instrument not set'} · {entry.assignedOfficialPart ? `${entry.assignedOfficialPart.instrument}${entry.assignedOfficialPart.subtypeLabel ? ` / ${entry.assignedOfficialPart.subtypeLabel}` : ''} / ${entry.assignedOfficialPart.partLabel}` : 'Unassigned'}</p></div>)}</div>}</div>;
}

function formatPageCount(pageCount: number | null) {
  if (pageCount === null) return 'Page count unavailable';
  return `${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`;
}
