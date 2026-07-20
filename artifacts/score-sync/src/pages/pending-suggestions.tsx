import { useQueryClient } from '@tanstack/react-query';
import { useListPendingAnnotationSuggestions, useReviewAnnotationSuggestion, getListPendingAnnotationSuggestionsQueryKey } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';

export default function PendingSuggestionsPage() {
  const { data: suggestions = [], isLoading } = useListPendingAnnotationSuggestions();
  const review = useReviewAnnotationSuggestion();
  const queryClient = useQueryClient();
  const act = async (pieceId: string, annotationId: string, action: 'approve' | 'disregard') => {
    try {
      await review.mutateAsync({ pieceId, annotationId, data: { action } });
      await queryClient.invalidateQueries({ queryKey: getListPendingAnnotationSuggestionsQueryKey() });
      toast.success(action === 'approve' ? 'Suggestion approved.' : 'Suggestion disregarded.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to review suggestion.');
    }
  };
  if (isLoading) return <div className="p-8 space-y-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-28 w-full" /></div>;
  return <div className="h-full overflow-y-auto p-8 max-w-4xl mx-auto w-full"><h1 className="font-serif text-3xl font-bold">Pending suggestions</h1><p className="mt-2 text-muted-foreground">Suggestions awaiting your review in the official parts you manage.</p><div className="mt-6 space-y-3">{suggestions.length === 0 ? <p className="rounded border border-dashed p-6 text-sm text-muted-foreground">No pending suggestions in your review scope.</p> : suggestions.map((suggestion) => <article key={suggestion.id} className="rounded-lg border-l-4 border-amber-500 bg-amber-50/40 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{suggestion.sourceOfficialPartLabel}</p><p className="mt-1 text-sm text-muted-foreground">{suggestion.authorName} · M. {suggestion.measureNumber} · p. {suggestion.pageNumber}</p></div><div className="flex gap-2"><Button size="sm" disabled={review.isPending} onClick={() => void act(suggestion.pieceId, suggestion.id, 'approve')}>Approve</Button><Button size="sm" variant="outline" disabled={review.isPending} onClick={() => void act(suggestion.pieceId, suggestion.id, 'disregard')}>Disregard</Button></div></div><p className="mt-3 whitespace-pre-wrap text-sm">{suggestion.value}</p></article>)}</div></div>;
}
