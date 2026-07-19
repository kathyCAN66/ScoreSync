import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useParams } from 'wouter';
import { useCreatePieceFile, useDeletePieceFile, useGetPiece, useListPieceFiles, useUpdatePiece, useDeletePiece } from '@workspace/api-client-react';
import { ArrowLeft, FileText, Upload, FileWarning, LoaderCircle, Trash2, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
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

type FileKind = 'conductor_score' | 'musician_part';

export default function PieceViewer() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const { data: piece, isLoading: pieceLoading } = useGetPiece(id!);
  const { data: fileData, isLoading: filesLoading, isError: filesError, refetch } = useListPieceFiles(id!);
  const createFile = useCreatePieceFile();
  const deleteFile = useDeletePieceFile();
  const updatePiece = useUpdatePiece(); const deletePiece = useDeletePiece();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filePendingDeletion, setFilePendingDeletion] = useState<typeof files[number] | null>(null);
  const [uploadKind, setUploadKind] = useState<FileKind>('musician_part');
  const [uploadState, setUploadState] = useState<{ label: string; progress: number } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false); const [deleteOpen, setDeleteOpen] = useState(false); const [title, setTitle] = useState(''); const [composer, setComposer] = useState('');

  const files = fileData?.files ?? [];
  const selectedFile = useMemo(
    () => files.find((file) => file.id === selectedId) ?? files[0] ?? null,
    [files, selectedId],
  );

  useEffect(() => {
    if (fileData?.canUploadConductorScore && uploadKind !== 'conductor_score' && !selectedFile) {
      setUploadKind('conductor_score');
    }
  }, [fileData?.canUploadConductorScore, selectedFile, uploadKind]);
  useEffect(() => { if (piece) { setTitle(piece.title); setComposer(piece.composer || ''); } }, [piece]);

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
    const storagePath = `pieces/${id}/${uploadKind}/${user.id}/${crypto.randomUUID()}.pdf`;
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
      await createFile.mutateAsync({
        pieceId: id,
        data: { fileKind: uploadKind, originalFilename: file.name, storagePath },
      });
      setUploadState({ label: 'Upload complete', progress: 100 });
      await refetch();
      toast.success(`${uploadKind === 'conductor_score' ? 'Conductor score' : 'Personal part'} uploaded.`);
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
          <div className="flex items-center gap-2">{fileData?.canUploadConductorScore && <><Button size="icon" variant="ghost" onClick={() => setEditing(value => !value)} aria-label="Edit piece"><Pencil className="w-4 h-4" /></Button><Button size="icon" variant="ghost" className="text-destructive" onClick={() => setDeleteOpen(true)} aria-label="Delete piece"><Trash2 className="w-4 h-4" /></Button></>}{selectedFile && <Badge variant="outline" className="font-mono text-xs shrink-0">v{selectedFile.versionNumber}</Badge>}</div>
        </header>

        <div className="flex-1 min-h-0 p-4 bg-muted/30">
          {filesLoading ? <Skeleton className="w-full h-full" /> : filesError ? (
            <EmptyState title="Couldn’t load files" detail="Refresh the page and try again." />
          ) : selectedFile ? (
            <iframe title={selectedFile.originalFilename} src={selectedFile.signedUrl} className="w-full h-full rounded-md border bg-white shadow-sm" />
          ) : (
            <EmptyState title="No PDF available" detail={fileData?.canUpload ? (fileData.canUploadConductorScore ? 'Upload a conductor score to begin.' : 'Upload your personal PDF part to begin.') : 'This archived score is read-only.'} />
          )}
        </div>
      </main>

      <aside className="w-80 lg:w-96 border-l border-black/10 bg-card flex flex-col shrink-0">
        <div className="p-5 border-b">
          <h2 className="font-semibold">PDF files</h2>
          <p className="text-xs text-muted-foreground mt-1">Private files expire from this viewer after 5 minutes; refresh to request a new link.</p>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {files.map((file) => {
            const canDelete = fileData?.canUpload && (fileData.canUploadConductorScore || (file.fileKind === 'musician_part' && file.uploaderId === user?.id));
            return (
              <div key={file.id} className={`flex items-start gap-2 rounded-lg border p-3 transition-colors ${selectedFile?.id === file.id ? 'border-primary bg-primary/5' : 'hover:bg-muted/60'}`}>
                <button onClick={() => setSelectedId(file.id)} className="flex min-w-0 flex-1 gap-2 text-left">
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

        {fileData?.canUpload && <div className="p-4 border-t space-y-3 bg-muted/20">
          <label className="text-sm font-semibold block">Upload PDF</label>
          {fileData?.canUploadConductorScore && (
            <div className="flex gap-2">
              <Button type="button" size="sm" variant={uploadKind === 'conductor_score' ? 'default' : 'outline'} onClick={() => setUploadKind('conductor_score')}>Conductor score</Button>
              <Button type="button" size="sm" variant={uploadKind === 'musician_part' ? 'default' : 'outline'} onClick={() => setUploadKind('musician_part')}>My part</Button>
            </div>
          )}
          {!fileData?.canUploadConductorScore && <p className="text-xs text-muted-foreground">Your upload is visible only to you and ensemble directors.</p>}
          <label className="block">
            <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={Boolean(uploadState)} onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void uploadPdf(file);
            }} />
            <Button type="button" className="w-full" disabled={Boolean(uploadState)} asChild>
              <span>{uploadState ? <LoaderCircle className="w-4 h-4 mr-2 animate-spin" /> : <Upload className="w-4 h-4 mr-2" />}{uploadState ? uploadState.label : `Upload ${uploadKind === 'conductor_score' ? 'conductor score' : 'my part'}`}</span>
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
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this piece?</AlertDialogTitle><AlertDialogDescription>This permanently deletes the piece, its file metadata, and its private PDF objects. This cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={event => { event.preventDefault(); deletePiece.mutate({ pieceId: id! }, { onSuccess: () => { toast.success('Piece deleted'); setLocation(`/ensembles/${piece.ensembleId}/concerts/${piece.concertId}`); }, onError: e => toast.error(e.message || 'Unable to delete piece') }); }}>Delete piece</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="h-full flex items-center justify-center"><div className="text-center p-12 max-w-md bg-background border rounded-xl shadow-sm"><FileWarning className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" /><h3 className="font-bold text-lg mb-2">{title}</h3><p className="text-sm text-muted-foreground">{detail}</p></div></div>;
}

function formatPageCount(pageCount: number | null) {
  if (pageCount === null) return 'Page count unavailable';
  return `${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`;
}
