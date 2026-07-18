import React from 'react';
import { useParams, Link } from 'wouter';
import { useGetConcert } from '@workspace/api-client-react';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { format } from 'date-fns';
import { CreatePieceDialog } from '@/components/create-dialogs';
import { Music, ArrowLeft, ChevronRight, MapPin, Calendar } from 'lucide-react';

export default function ConcertDetail() {
  const { ensembleId, concertId } = useParams<{ ensembleId: string, concertId: string }>();
  const { isDirector } = useAuth();
  const { data: concert, isLoading } = useGetConcert(concertId!);

  if (isLoading || !concert) return <div className="p-8 w-full max-w-5xl mx-auto"><Skeleton className="h-64 w-full" /></div>;

  return (
    <div className="h-full overflow-y-auto bg-background p-8 lg:p-12">
      <div className="max-w-5xl mx-auto">
        <div className="mb-8">
          <Link href={`/ensembles/${ensembleId}`} className="text-sm font-medium text-muted-foreground hover:text-primary inline-flex items-center transition-colors">
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to Ensemble
          </Link>
        </div>

        <header className="mb-14">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
            <div className="flex-1">
              <h1 className="text-4xl lg:text-5xl font-serif font-bold text-foreground tracking-tight mb-4">{concert.title}</h1>
              <div className="flex flex-wrap items-center text-foreground mt-3 gap-6 text-sm font-medium">
                {concert.date && (
                  <span className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-primary" />
                    {format(new Date(concert.date), 'MMMM d, yyyy')}
                  </span>
                )}
                {concert.venue && (
                  <span className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-primary" />
                    {concert.venue}
                  </span>
                )}
              </div>
              {concert.description && <p className="mt-6 text-muted-foreground text-lg leading-relaxed max-w-3xl">{concert.description}</p>}
            </div>
            {isDirector && <CreatePieceDialog concertId={concert.id} />}
          </div>
        </header>

        <section>
          <div className="flex items-center justify-between mb-6 pb-4 border-b">
            <h2 className="text-2xl font-serif font-bold text-foreground flex items-center gap-3">
              <Music className="w-6 h-6 text-primary" /> Program Repertoire
            </h2>
            <span className="text-sm font-semibold text-muted-foreground uppercase tracking-widest">{concert.pieces?.length || 0} Pieces</span>
          </div>
          
          {concert.pieces?.length === 0 ? (
             <div className="p-16 text-center border border-dashed rounded-xl bg-muted/20 text-muted-foreground">
               <Music className="w-12 h-12 mx-auto mb-4 opacity-20" />
               <p className="text-lg font-medium text-foreground">No pieces added to this concert yet.</p>
             </div>
          ) : (
             <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
               {concert.pieces?.map(piece => (
                 <Link key={piece.id} href={`/pieces/${piece.id}`} className="block group">
                   <Card className="h-full hover:border-primary/40 transition-all duration-200 hover:shadow-lg bg-card">
                     <CardHeader>
                       <CardTitle className="text-xl font-bold group-hover:text-primary transition-colors leading-tight">{piece.title}</CardTitle>
                       <CardDescription className="font-medium text-foreground/80 mt-1">{piece.composer || 'Unknown Composer'}</CardDescription>
                       {piece.arranger && <CardDescription className="text-xs italic mt-1">arr. {piece.arranger}</CardDescription>}
                     </CardHeader>
                     <CardContent>
                       <div className="flex justify-between items-center text-xs font-bold text-muted-foreground uppercase tracking-widest pt-4 border-t">
                         <span>{formatScoreStatus(piece.scoreUploaded, piece.pageCount)}</span>
                         <ChevronRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-all translate-x-[-10px] group-hover:translate-x-0 text-primary" />
                       </div>
                     </CardContent>
                   </Card>
                 </Link>
               ))}
             </div>
          )}
        </section>
      </div>
    </div>
  );
}

function formatScoreStatus(scoreUploaded: boolean, pageCount: number | null) {
  if (!scoreUploaded) return 'No score uploaded';
  if (pageCount === null) return 'Page count unavailable';
  return `${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`;
}
