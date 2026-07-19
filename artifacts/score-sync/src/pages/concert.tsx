import React from 'react';
import { useParams, Link } from 'wouter';
import { useGetConcert, useListEnsembleMembers, useListConcertParticipants, useAddConcertParticipant, useAddAllConcertParticipants, useRemoveConcertParticipant, getListConcertParticipantsQueryKey } from '@workspace/api-client-react';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { format } from 'date-fns';
import { CreatePieceDialog } from '@/components/create-dialogs';
import { Music, ArrowLeft, ChevronRight, MapPin, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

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

        {isDirector && <ConcertRoster concertId={concert.id} ensembleId={ensembleId!} />}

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

function ConcertRoster({ concertId, ensembleId }: { concertId: string; ensembleId: string }) {
  const queryClient = useQueryClient();
  const { data: participants = [], isLoading } = useListConcertParticipants(concertId);
  const { data: members = [] } = useListEnsembleMembers(ensembleId);
  const addParticipant = useAddConcertParticipant();
  const addAll = useAddAllConcertParticipants();
  const removeParticipant = useRemoveConcertParticipant();
  const available = members.filter((member) => member.role === 'musician' && !participants.some((participant) => participant.membershipId === member.id));
  const refresh = () => queryClient.invalidateQueries({ queryKey: getListConcertParticipantsQueryKey(concertId) });
  const add = (membershipId: string) => addParticipant.mutate({ concertId, data: { membershipId } }, {
    onSuccess: () => { refresh(); toast.success('Musician added to concert'); },
    onError: (error) => toast.error(error.message || 'Unable to add musician'),
  });
  const addEveryone = () => addAll.mutate({ concertId }, {
    onSuccess: ({ addedCount }) => { refresh(); toast.success(addedCount ? `${addedCount} musician${addedCount === 1 ? '' : 's'} added` : 'All musicians are already assigned'); },
    onError: (error) => toast.error(error.message || 'Unable to add musicians'),
  });
  const remove = (membershipId: string) => removeParticipant.mutate({ concertId, membershipId }, {
    onSuccess: () => { refresh(); toast.success('Musician removed from concert'); },
    onError: (error) => toast.error(error.message || 'Unable to remove musician'),
  });

  return <section className="mb-12 rounded-xl border bg-card p-6">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div><h2 className="text-2xl font-serif font-bold">Concert Roster</h2><p className="mt-1 text-sm text-muted-foreground">Only assigned musicians can open this concert and its pieces.</p></div>
      <Button variant="outline" onClick={addEveryone} disabled={!available.length || addAll.isPending}>{addAll.isPending ? 'Adding…' : 'Add all ensemble members'}</Button>
    </div>
    <div className="mt-5 flex gap-2">
      <Select onValueChange={add} disabled={!available.length || addParticipant.isPending}>
        <SelectTrigger aria-label="Add musician to concert"><SelectValue placeholder={available.length ? 'Add an individual musician' : 'All musicians assigned'} /></SelectTrigger>
        <SelectContent>{available.map((member) => <SelectItem key={member.id} value={member.id}>{member.name}{member.mainInstrument ? ` · ${member.mainInstrument}` : ''}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    {isLoading ? <Skeleton className="mt-5 h-24 w-full" /> : participants.length === 0 ? <p className="mt-5 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No musicians assigned yet.</p> : <div className="mt-5 divide-y rounded-lg border">
      {participants.map((participant) => <div key={participant.membershipId} className="flex items-center gap-3 p-3">
        <div className="min-w-0 flex-1"><p className="font-medium">{participant.name}</p><p className="text-sm text-muted-foreground">{participant.mainInstrument || 'Instrument not set'}</p></div>
        {participant.leadershipTitle === 'section_leader' && <Badge variant="secondary">Section leader</Badge>}
        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => remove(participant.membershipId)} disabled={removeParticipant.isPending}>Remove</Button>
      </div>)}
    </div>}
  </section>;
}

function formatScoreStatus(scoreUploaded: boolean, pageCount: number | null) {
  if (!scoreUploaded) return 'No score uploaded';
  if (pageCount === null) return 'Page count unavailable';
  return `${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`;
}
