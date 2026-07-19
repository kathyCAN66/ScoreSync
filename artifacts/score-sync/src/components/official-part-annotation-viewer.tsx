import { useEffect, useMemo, useRef, useState } from 'react';
import { useCreateAnnotation, useDeleteAnnotation, useGetAnnotationPreferences, useListAnnotations, usePublishAnnotations, useUpdateAnnotation, useUpdateAnnotationPreferences } from '@workspace/api-client-react';
import { MessageSquarePlus, Pencil, Send, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

type Target = { kind: 'official_part'; id: string; versionNumber: number; originalFilename: string; signedUrl: string; pageCount: number | null } | { kind: 'conductor_score'; versionNumber: number; originalFilename: string; signedUrl: string; pageCount: number | null };
type Draft = { pageNumber: number; x: number; y: number; type: 'text' | 'symbol'; value: string; measureNumber: string; color: string; id?: string };
type Filter = 'mine' | 'shared' | 'all';
const COLORS = ['#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#2563eb', '#7c3aed', '#db2777'];
const SYMBOLS = ['●', '▲', '★', '!', '?', '↗', '↘'];
const DIRECTOR_SHARED_COLOR = '#7c3aed';
const SECTION_LEADER_SHARED_COLOR = '#16a34a';

export function OfficialPartAnnotationViewer({ pieceId, target, userId, isDirector, isSectionLeader, assignedPartId, onRefreshSignedUrl }: { pieceId: string; target: Target; userId?: string; isDirector: boolean; isSectionLeader: boolean; assignedPartId?: string; onRefreshSignedUrl: () => Promise<string | null> }) {
  const pagesRef = useRef<HTMLDivElement>(null);
  const signedUrlRetryRef = useRef(0);
  const isPart = target.kind === 'official_part';
  const canPersonal = isDirector || (isPart && (isSectionLeader || assignedPartId === target.id));
  const canShared = isPart && (isDirector || isSectionLeader);
  const [mode, setMode] = useState<'personal' | 'shared'>(isDirector ? 'shared' : 'personal');
  const [filter, setFilter] = useState<Filter>(isDirector ? 'shared' : 'mine');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [renderKey, setRenderKey] = useState(0);
  const [selectedForPublish, setSelectedForPublish] = useState<string[]>([]);
  const [preferredColor, setPreferredColor] = useState('#2563eb');
  const [pdfUrl, setPdfUrl] = useState(target.signedUrl);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const { data: annotations = [], refetch } = useListAnnotations(pieceId);
  const { data: preferences } = useGetAnnotationPreferences();
  const createAnnotation = useCreateAnnotation(); const updateAnnotation = useUpdateAnnotation(); const deleteAnnotation = useDeleteAnnotation();
  const updatePreferences = useUpdateAnnotationPreferences(); const publishAnnotations = usePublishAnnotations();
  const personalColor = preferredColor;
  const sharedColor = isDirector ? DIRECTOR_SHARED_COLOR : SECTION_LEADER_SHARED_COLOR;
  const targetAnnotations = useMemo(() => annotations.filter(annotation => annotation.targetKind === target.kind && annotation.officialPartVersion === target.versionNumber && (target.kind === 'conductor_score' || annotation.officialPartId === target.id)), [annotations, target]);
  const visibleAnnotations = useMemo(() => targetAnnotations.filter(annotation => filter === 'mine' ? annotation.authorId === userId && annotation.visibility === 'personal' : filter === 'shared' ? annotation.visibility === 'shared' : true), [filter, targetAnnotations, userId]);
  const canPublish = canShared && selectedForPublish.length > 0;

  useEffect(() => { if (!canShared && mode === 'shared') setMode('personal'); }, [canShared, mode]);
  useEffect(() => { if (!isDirector && filter === 'all') setFilter('mine'); }, [filter, isDirector]);
  useEffect(() => { setSelectedForPublish([]); }, [target.kind, target.versionNumber, isPart ? target.id : 'conductor']);
  useEffect(() => { if (preferences?.personalColor) setPreferredColor(preferences.personalColor); }, [preferences?.personalColor]);
  // A replacement PDF is a new retry scope; a refreshed URL for the same PDF
  // is not, otherwise a failed retry could loop through React Query updates.
  useEffect(() => { signedUrlRetryRef.current = 0; setPdfError(null); }, [target.kind, target.versionNumber, isPart ? target.id : 'conductor']);
  useEffect(() => { setPdfUrl(target.signedUrl); }, [target.signedUrl]);

  useEffect(() => {
    let cancelled = false; let loadingTask: { promise: Promise<any>; destroy: () => Promise<void> } | null = null; const container = pagesRef.current; if (!container) return; container.replaceChildren();
    void (async () => { try {
      const pdfjs = await import('pdfjs-dist'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.mjs', import.meta.url).toString();
      loadingTask = pdfjs.getDocument({ url: pdfUrl });
      const pdf = await loadingTask.promise;
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber); if (cancelled) return;
        const base = page.getViewport({ scale: 1 }); const width = Math.min(900, Math.max(360, container.clientWidth - 40)); const viewport = page.getViewport({ scale: width / base.width });
        const pageBox = document.createElement('div'); pageBox.className = 'relative mx-auto mb-5 w-fit bg-white shadow-md'; pageBox.dataset.page = String(pageNumber);
        const canvas = document.createElement('canvas'); canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height); canvas.style.width = `${Math.ceil(viewport.width)}px`; canvas.style.height = `${Math.ceil(viewport.height)}px`;
        pageBox.appendChild(canvas); container.appendChild(pageBox); await page.render({ canvas, viewport }).promise; if (cancelled) return;
        const overlay = document.createElement('button'); overlay.type = 'button'; overlay.className = 'absolute inset-0 h-full w-full cursor-crosshair bg-transparent'; overlay.setAttribute('aria-label', `Place annotation on page ${pageNumber}`);
        overlay.onclick = (event) => { if (!adding || (mode === 'personal' ? !canPersonal : !canShared)) return; const rect = overlay.getBoundingClientRect(); setDraft({ pageNumber, x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height, type: 'text', value: '', measureNumber: '', color: mode === 'shared' ? sharedColor : personalColor }); };
        pageBox.appendChild(overlay);
      }
      if (!cancelled) setRenderKey(value => value + 1);
    } catch (error) {
      if (cancelled) return;
      // PDF.js reports a failed signed Storage URL as an UnexpectedResponseException.
      // Refresh only once; any later failure is surfaced with an explicit action.
      const message = error instanceof Error ? error.message : 'Could not render PDF.';
      const status = typeof error === 'object' && error !== null && 'status' in error ? Number((error as { status?: unknown }).status) : undefined;
      const signedUrlFailure = status === 400 || status === 401 || status === 403 || /unexpected server response \((400|401|403)\)|signed.*url|expired/i.test(message);
      try { await loadingTask?.destroy(); } catch { /* PDF.js may already have destroyed the task. */ }
      if (signedUrlFailure && signedUrlRetryRef.current === 0) {
        signedUrlRetryRef.current = 1;
        try {
          const freshUrl = await onRefreshSignedUrl();
          if (!cancelled && freshUrl) { setPdfError(null); setPdfUrl(freshUrl); return; }
        } catch { /* Show the manual recovery action below. */ }
      }
      if (!cancelled) setPdfError('This private PDF link is no longer valid. Refresh the PDF to request a new secure link.');
    } })();
    return () => { cancelled = true; void loadingTask?.destroy().catch(() => undefined); };
  }, [adding, canPersonal, canShared, mode, onRefreshSignedUrl, pdfUrl, personalColor, sharedColor, target]);

  useEffect(() => { const container = pagesRef.current; if (!container) return; container.querySelectorAll('[data-annotation-marker]').forEach(marker => marker.remove()); for (const annotation of visibleAnnotations) { const page = container.querySelector<HTMLElement>(`[data-page="${annotation.pageNumber}"]`); if (!page) continue; const marker = document.createElement('span'); marker.dataset.annotationMarker = 'true'; marker.textContent = annotation.type === 'symbol' ? annotation.value : '●'; marker.title = `M. ${annotation.measureNumber}: ${annotation.value}`; marker.className = 'pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white px-1 text-sm font-bold shadow'; marker.style.left = `${annotation.x * 100}%`; marker.style.top = `${annotation.y * 100}%`; marker.style.color = annotation.color; marker.style.backgroundColor = 'white'; page.appendChild(marker); } }, [renderKey, visibleAnnotations]);

  async function save() {
    if (!draft || !draft.value.trim() || !/^\d+$/.test(draft.measureNumber)) { toast.error('Enter a measure number and annotation content.'); return; }
    const data = { targetKind: target.kind, officialPartId: isPart ? target.id : null, officialPartVersion: target.versionNumber, pageNumber: draft.pageNumber, x: draft.x, y: draft.y, measureNumber: Number(draft.measureNumber), type: draft.type, value: draft.value, color: mode === 'shared' ? sharedColor : draft.color, visibility: mode } as const;
    try { if (draft.id) await updateAnnotation.mutateAsync({ pieceId, annotationId: draft.id, data }); else await createAnnotation.mutateAsync({ pieceId, data }); setDraft(null); setAdding(false); await refetch(); toast.success(draft.id ? 'Annotation updated.' : 'Annotation saved.'); } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save annotation.'); }
  }
  async function remove(id: string) { try { await deleteAnnotation.mutateAsync({ pieceId, annotationId: id }); await refetch(); toast.success('Annotation deleted.'); } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not delete annotation.'); } }
  async function publish() { try { await publishAnnotations.mutateAsync({ pieceId, data: { annotationIds: selectedForPublish } }); setSelectedForPublish([]); await refetch(); toast.success('Shared copies published; your personal notes remain unchanged.'); } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not publish annotations.'); } }
  async function refreshPdf() { setPdfError(null); try { const freshUrl = await onRefreshSignedUrl(); if (!freshUrl) throw new Error('No refreshed link was returned.'); signedUrlRetryRef.current = 1; setPdfUrl(freshUrl); } catch { setPdfError('Could not refresh this private PDF. Check your access and try again.'); } }

  const filterLabel = filter === 'mine' ? 'My notes' : filter === 'shared' ? (isSectionLeader && !isDirector ? 'Section shared notes' : 'Shared notes') : 'All relevant notes';
  return <div className="flex h-full min-w-0">
    <section className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-l-md border bg-muted/30">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-3 py-2"><div className="min-w-0"><p className="truncate text-sm font-medium">{target.originalFilename} <span className="text-muted-foreground">· v{target.versionNumber}</span></p><div className="mt-1 flex gap-1"><Button size="sm" variant={mode === 'personal' ? 'default' : 'outline'} disabled={!canPersonal} onClick={() => setMode('personal')}>Personal mode</Button>{canShared && <Button size="sm" variant={mode === 'shared' ? 'default' : 'outline'} onClick={() => setMode('shared')}>{isDirector ? 'Shared to part' : 'Shared to section'}</Button>}</div></div><Button size="sm" variant={adding ? 'default' : 'outline'} disabled={mode === 'personal' ? !canPersonal : !canShared} onClick={() => { setAdding(value => !value); setDraft(null); }}><MessageSquarePlus className="mr-1 h-4 w-4" />{adding ? 'Click a page' : 'Add annotation'}</Button></div>
      <div ref={pagesRef} className="flex-1 overflow-auto p-4" />
      {pdfError && <div className="absolute inset-0 flex items-center justify-center bg-background/90 p-6"><div className="max-w-sm rounded-md border bg-card p-4 text-center shadow-sm"><p className="text-sm text-muted-foreground">{pdfError}</p><Button className="mt-3" size="sm" onClick={() => void refreshPdf()}>Refresh PDF</Button></div></div>}
    </section>
    <aside className="w-72 shrink-0 overflow-y-auto border border-l-0 bg-card p-3"><div className="mb-3"><h2 className="font-semibold">Annotations</h2><div className="mt-2 flex flex-wrap gap-1"><Button size="sm" variant={filter === 'mine' ? 'default' : 'outline'} onClick={() => setFilter('mine')}>My notes</Button><Button size="sm" variant={filter === 'shared' ? 'default' : 'outline'} onClick={() => setFilter('shared')}>{isSectionLeader && !isDirector ? 'Section shared' : 'Shared notes'}</Button>{isDirector && <Button size="sm" variant={filter === 'all' ? 'default' : 'outline'} onClick={() => setFilter('all')}>All relevant</Button>}</div></div>{canShared && <div className="mb-3 flex items-center justify-between gap-2 rounded border p-2"><span className="text-xs text-muted-foreground">{selectedForPublish.length} selected</span><Button size="sm" disabled={!canPublish || publishAnnotations.isPending} onClick={() => void publish()}><Send className="mr-1 h-3 w-3" />Publish</Button></div>}{visibleAnnotations.length === 0 ? <p className="text-sm text-muted-foreground">No {filterLabel.toLowerCase()} for this PDF.</p> : visibleAnnotations.map(annotation => { const isOwnPersonal = canShared && annotation.authorId === userId && annotation.visibility === 'personal' && annotation.targetKind === 'official_part'; const canManage = annotation.authorId === userId || (isDirector && annotation.visibility === 'shared'); return <article key={annotation.id} className="mb-2 rounded border-l-4 bg-muted/30 p-2 text-sm" style={{ borderLeftColor: annotation.color }}>{isOwnPersonal && <label className="mb-1 flex items-center gap-1 text-xs"><input type="checkbox" checked={selectedForPublish.includes(annotation.id)} onChange={() => setSelectedForPublish(ids => ids.includes(annotation.id) ? ids.filter(id => id !== annotation.id) : [...ids, annotation.id])} /> Select to publish</label>}<div className="flex items-start gap-1"><p className="min-w-0 flex-1 font-medium">M. {annotation.measureNumber} · p. {annotation.pageNumber}</p>{canManage && <><Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Edit annotation" onClick={() => { setMode(annotation.visibility); setDraft({ id: annotation.id, pageNumber: annotation.pageNumber, x: annotation.x, y: annotation.y, type: annotation.type, value: annotation.value, measureNumber: String(annotation.measureNumber), color: annotation.color }); }}><Pencil className="h-3 w-3" /></Button><Button size="icon" variant="ghost" className="h-6 w-6 text-destructive" aria-label="Delete annotation" onClick={() => void remove(annotation.id)}><Trash2 className="h-3 w-3" /></Button></>}</div><p className="mt-1 break-words">{annotation.value}</p><p className="mt-1 text-xs text-muted-foreground">{annotation.authorName} · {annotation.authorRole.replace('_', ' ')} · {annotation.visibility === 'shared' ? 'Shared' : 'Personal'}{annotation.publishedFromAnnotationId ? ' · Published copy' : ''}</p></article>; })}<div className="mt-4 border-t pt-3"><p className="mb-2 text-xs font-medium text-muted-foreground">Personal default color</p><div className="flex gap-1">{COLORS.map(color => <button key={color} type="button" aria-label={`Use ${color} as personal default`} className={`h-5 w-5 rounded-full border-2 ${personalColor === color ? 'border-foreground' : 'border-transparent'}`} style={{ backgroundColor: color }} onClick={() => { setPreferredColor(color); void updatePreferences.mutateAsync({ data: { personalColor: color } }).then(() => toast.success('Personal default color saved.')).catch(error => toast.error(error instanceof Error ? error.message : 'Could not save color.')); }} />)}</div></div></aside>
    <Dialog open={Boolean(draft)} onOpenChange={open => { if (!open) setDraft(null); }}><DialogContent><DialogHeader><DialogTitle>{draft?.id ? 'Edit annotation' : 'Add annotation'}</DialogTitle><DialogDescription>Page {draft?.pageNumber} · normalized location is saved for this exact PDF version.</DialogDescription></DialogHeader>{draft && <div className="space-y-3"><div className="flex gap-2"><Button type="button" size="sm" variant={draft.type === 'text' ? 'default' : 'outline'} onClick={() => setDraft({ ...draft, type: 'text', value: '' })}>Text</Button><Button type="button" size="sm" variant={draft.type === 'symbol' ? 'default' : 'outline'} onClick={() => setDraft({ ...draft, type: 'symbol', value: SYMBOLS[0] })}>Symbol</Button></div><label className="grid gap-1 text-sm font-medium">Measure number<Input inputMode="numeric" value={draft.measureNumber} onChange={event => setDraft({ ...draft, measureNumber: event.target.value })} /></label>{draft.type === 'text' ? <label className="grid gap-1 text-sm font-medium">Text<textarea className="min-h-20 rounded-md border bg-background p-2 text-sm" maxLength={500} value={draft.value} onChange={event => setDraft({ ...draft, value: event.target.value })} /></label> : <div className="flex flex-wrap gap-2">{SYMBOLS.map(symbol => <Button key={symbol} type="button" variant={draft.value === symbol ? 'default' : 'outline'} onClick={() => setDraft({ ...draft, value: symbol })}>{symbol}</Button>)}</div>}{mode === 'personal' && <div><p className="mb-1 text-sm font-medium">Color</p><div className="flex gap-2">{COLORS.map(color => <button key={color} type="button" aria-label={`Use ${color}`} className={`h-7 w-7 rounded-full border-2 ${draft.color === color ? 'border-foreground' : 'border-transparent'}`} style={{ backgroundColor: color }} onClick={() => setDraft({ ...draft, color })} />)}</div></div>}<p className="text-sm text-muted-foreground">{mode === 'shared' ? `Shared notes use the ${isDirector ? 'director' : 'section-leader'} color.` : 'This note is personal.'}</p></div>}<DialogFooter><Button type="button" variant="outline" onClick={() => setDraft(null)}><X className="mr-1 h-4 w-4" />Cancel</Button><Button type="button" disabled={createAnnotation.isPending || updateAnnotation.isPending} onClick={() => void save()}>{createAnnotation.isPending || updateAnnotation.isPending ? 'Saving…' : 'Save annotation'}</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}
