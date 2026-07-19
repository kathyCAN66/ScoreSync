import { useEffect, useRef, useState } from 'react';
import { useCreateAnnotation, useDeleteAnnotation, useListAnnotations, useUpdateAnnotation } from '@workspace/api-client-react';
import { MessageSquarePlus, Pencil, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

type Part = { id: string; versionNumber: number; originalFilename: string; signedUrl: string; pageCount: number | null };
type Draft = { pageNumber: number; x: number; y: number; type: 'text' | 'symbol'; value: string; measureNumber: string; color: string; visibility: 'personal' | 'shared'; id?: string };
const COLORS = ['#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#2563eb', '#7c3aed', '#db2777'];
const SYMBOLS = ['●', '▲', '★', '!', '?', '↗', '↘'];

export function OfficialPartAnnotationViewer({ pieceId, part, userId, isDirector, isSectionLeader, assignedPartId }: { pieceId: string; part: Part; userId?: string; isDirector: boolean; isSectionLeader: boolean; assignedPartId?: string }) {
  const pagesRef = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [renderKey, setRenderKey] = useState(0);
  const { data: annotations = [], refetch } = useListAnnotations(pieceId);
  const createAnnotation = useCreateAnnotation();
  const updateAnnotation = useUpdateAnnotation();
  const deleteAnnotation = useDeleteAnnotation();
  const pageAnnotations = annotations.filter(a => a.officialPartId === part.id && a.officialPartVersion === part.versionNumber);
  const sidebarAnnotations = annotations.filter(a => a.officialPartId === part.id).sort((a, b) => a.measureNumber - b.measureNumber || a.pageNumber - b.pageNumber);
  const canPersonal = !isDirector && assignedPartId === part.id;
  const canShared = isDirector || isSectionLeader;

  useEffect(() => {
    let cancelled = false;
    const container = pagesRef.current;
    if (!container) return;
    container.replaceChildren();
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.mjs', import.meta.url).toString();
        const pdf = await pdfjs.getDocument({ url: part.signedUrl }).promise;
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          const page = await pdf.getPage(pageNumber);
          if (cancelled) return;
          const base = page.getViewport({ scale: 1 });
          const width = Math.min(900, Math.max(360, container.clientWidth - 40));
          const scale = width / base.width;
          const viewport = page.getViewport({ scale });
          const pageBox = document.createElement('div');
          pageBox.className = 'relative mx-auto mb-5 w-fit bg-white shadow-md';
          pageBox.dataset.page = String(pageNumber);
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
          canvas.style.width = `${Math.ceil(viewport.width)}px`; canvas.style.height = `${Math.ceil(viewport.height)}px`;
          pageBox.appendChild(canvas); container.appendChild(pageBox);
          await page.render({ canvas, viewport }).promise;
          if (cancelled) return;
          const overlay = document.createElement('button');
          overlay.type = 'button'; overlay.className = 'absolute inset-0 h-full w-full cursor-crosshair bg-transparent';
          overlay.setAttribute('aria-label', `Place annotation on page ${pageNumber}`);
          overlay.onclick = (event) => {
            if (!adding || (!canPersonal && !canShared)) return;
            const rect = overlay.getBoundingClientRect();
            setDraft({ pageNumber, x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height, type: 'text', value: '', measureNumber: '', color: COLORS[0], visibility: canPersonal ? 'personal' : 'shared' });
          };
          pageBox.appendChild(overlay);
        }
        if (!cancelled) setRenderKey(value => value + 1);
      } catch (error) { if (!cancelled) toast.error(error instanceof Error ? `Could not render PDF: ${error.message}` : 'Could not render PDF. Refresh the private link and try again.'); }
    })();
    return () => { cancelled = true; };
  }, [part.id, part.signedUrl, part.versionNumber, adding, canPersonal, canShared]);

  useEffect(() => {
    const container = pagesRef.current; if (!container) return;
    container.querySelectorAll('[data-annotation-marker]').forEach(marker => marker.remove());
    for (const annotation of pageAnnotations) {
      const page = container.querySelector<HTMLElement>(`[data-page="${annotation.pageNumber}"]`); if (!page) continue;
      const marker = document.createElement('span'); marker.dataset.annotationMarker = 'true'; marker.textContent = annotation.type === 'symbol' ? annotation.value : '●';
      marker.title = `M. ${annotation.measureNumber}: ${annotation.value}`;
      marker.className = 'pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white px-1 text-sm font-bold shadow';
      marker.style.left = `${annotation.x * 100}%`; marker.style.top = `${annotation.y * 100}%`; marker.style.color = annotation.color; marker.style.backgroundColor = 'white';
      page.appendChild(marker);
    }
  }, [pageAnnotations, renderKey]);

  async function save() {
    if (!draft || !draft.value.trim() || !/^\d+$/.test(draft.measureNumber)) { toast.error('Enter a measure number and annotation content.'); return; }
    if (draft.visibility === 'personal' && !canPersonal) { toast.error('Personal annotations require your assigned official part.'); return; }
    if (draft.visibility === 'shared' && !canShared) { toast.error('Only directors and section leaders can add shared annotations.'); return; }
    const data = { officialPartId: part.id, officialPartVersion: part.versionNumber, pageNumber: draft.pageNumber, x: draft.x, y: draft.y, measureNumber: Number(draft.measureNumber), type: draft.type, value: draft.value, color: draft.color, visibility: draft.visibility } as const;
    try {
      if (draft.id) await updateAnnotation.mutateAsync({ pieceId, annotationId: draft.id, data });
      else await createAnnotation.mutateAsync({ pieceId, data });
      setDraft(null); setAdding(false); await refetch(); toast.success(draft.id ? 'Annotation updated.' : 'Annotation saved.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save annotation.'); }
  }
  async function remove(id: string) { try { await deleteAnnotation.mutateAsync({ pieceId, annotationId: id }); await refetch(); toast.success('Annotation deleted.'); } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not delete annotation.'); } }

  return <div className="flex h-full min-w-0">
    <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-l-md border bg-muted/30">
      <div className="flex items-center justify-between border-b bg-background px-3 py-2"><p className="truncate text-sm font-medium">{part.originalFilename} <span className="text-muted-foreground">· v{part.versionNumber}</span></p><Button size="sm" variant={adding ? 'default' : 'outline'} disabled={!canPersonal && !canShared} onClick={() => { setAdding(value => !value); setDraft(null); }}><MessageSquarePlus className="mr-1 h-4 w-4" />{adding ? 'Click a page' : 'Add annotation'}</Button></div>
      <div ref={pagesRef} className="flex-1 overflow-auto p-4" />
    </section>
    <aside className="w-72 shrink-0 overflow-y-auto border border-l-0 bg-card p-3"><div className="mb-3"><h2 className="font-semibold">Annotations</h2><p className="text-xs text-muted-foreground">Sorted by measure and page.</p></div>{sidebarAnnotations.length === 0 ? <p className="text-sm text-muted-foreground">No annotations for this official part.</p> : sidebarAnnotations.map(annotation => { const onCurrentVersion = annotation.officialPartVersion === part.versionNumber; const canManage = onCurrentVersion && (annotation.authorId === userId || (isDirector && annotation.visibility === 'shared')); return <article key={annotation.id} className={`mb-2 rounded border-l-4 bg-muted/30 p-2 text-sm ${onCurrentVersion ? '' : 'opacity-70'}`} style={{ borderLeftColor: annotation.color }}><div className="flex items-start gap-1"><p className="min-w-0 flex-1 font-medium">M. {annotation.measureNumber} · p. {annotation.pageNumber}{!onCurrentVersion && <span className="ml-1 text-xs text-amber-700">Other PDF version</span>}</p>{canManage && <><Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Edit annotation" onClick={() => setDraft({ id: annotation.id, pageNumber: annotation.pageNumber, x: annotation.x, y: annotation.y, type: annotation.type, value: annotation.value, measureNumber: String(annotation.measureNumber), color: annotation.color, visibility: annotation.visibility })}><Pencil className="h-3 w-3" /></Button><Button size="icon" variant="ghost" className="h-6 w-6 text-destructive" aria-label="Delete annotation" onClick={() => void remove(annotation.id)}><Trash2 className="h-3 w-3" /></Button></>}</div><p className="mt-1 break-words">{annotation.value}</p><p className="mt-1 text-xs text-muted-foreground">{annotation.authorName} · {annotation.authorRole.replace('_', ' ')} · <span className={annotation.visibility === 'shared' ? 'text-primary font-medium' : ''}>{annotation.visibility === 'shared' ? 'Shared' : 'Personal'}</span></p></article>; })}</aside>
    <Dialog open={Boolean(draft)} onOpenChange={(open) => { if (!open) setDraft(null); }}><DialogContent><DialogHeader><DialogTitle>{draft?.id ? 'Edit annotation' : 'Add annotation'}</DialogTitle><DialogDescription>Page {draft?.pageNumber} · normalized location is saved for this exact PDF version.</DialogDescription></DialogHeader>{draft && <div className="space-y-3"><div className="flex gap-2"><Button type="button" size="sm" variant={draft.type === 'text' ? 'default' : 'outline'} onClick={() => setDraft({ ...draft, type: 'text', value: '' })}>Text</Button><Button type="button" size="sm" variant={draft.type === 'symbol' ? 'default' : 'outline'} onClick={() => setDraft({ ...draft, type: 'symbol', value: SYMBOLS[0] })}>Symbol</Button></div><label className="grid gap-1 text-sm font-medium">Measure number<Input inputMode="numeric" value={draft.measureNumber} onChange={event => setDraft({ ...draft, measureNumber: event.target.value })} /></label>{draft.type === 'text' ? <label className="grid gap-1 text-sm font-medium">Text<textarea className="min-h-20 rounded-md border bg-background p-2 text-sm" maxLength={500} value={draft.value} onChange={event => setDraft({ ...draft, value: event.target.value })} /></label> : <div className="flex flex-wrap gap-2">{SYMBOLS.map(symbol => <Button key={symbol} type="button" variant={draft.value === symbol ? 'default' : 'outline'} onClick={() => setDraft({ ...draft, value: symbol })}>{symbol}</Button>)}</div>}<div><p className="mb-1 text-sm font-medium">Color</p><div className="flex gap-2">{COLORS.map(color => <button key={color} type="button" aria-label={`Use ${color}`} className={`h-7 w-7 rounded-full border-2 ${draft.color === color ? 'border-foreground' : 'border-transparent'}`} style={{ backgroundColor: color }} onClick={() => setDraft({ ...draft, color })} />)}</div></div><div className="flex gap-2">{canPersonal && <Button type="button" size="sm" variant={draft.visibility === 'personal' ? 'default' : 'outline'} onClick={() => setDraft({ ...draft, visibility: 'personal' })}>Personal</Button>}{canShared && <Button type="button" size="sm" variant={draft.visibility === 'shared' ? 'default' : 'outline'} onClick={() => setDraft({ ...draft, visibility: 'shared' })}>Shared</Button>}</div></div>}<DialogFooter><Button type="button" variant="outline" onClick={() => setDraft(null)}><X className="mr-1 h-4 w-4" />Cancel</Button><Button type="button" disabled={createAnnotation.isPending || updateAnnotation.isPending} onClick={() => void save()}>{createAnnotation.isPending || updateAnnotation.isPending ? 'Saving…' : 'Save annotation'}</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}
