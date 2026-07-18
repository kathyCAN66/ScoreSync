import React from 'react';
import { useParams, Link } from 'wouter';
import { useGetEnsemble, useGetEnsembleStats, useListEnsembleMembers } from '@workspace/api-client-react';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { format } from 'date-fns';
import { CreateConcertDialog, JoinCodeManager } from '@/components/create-dialogs';
import { Users, Music, FileText, CalendarDays, ChevronRight } from 'lucide-react';

export default function EnsembleDetail() {
  const { id } = useParams<{ id: string }>();
  const { isDirector } = useAuth();

  const { data: ensemble, isLoading: ensLoading } = useGetEnsemble(id!);
  const { data: stats } = useGetEnsembleStats(id!);
  const { data: members } = useListEnsembleMembers(id!);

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
                  <h1 className="text-4xl lg:text-5xl font-serif font-bold tracking-tight text-foreground">{ensemble.name}</h1>
                  <p className="text-muted-foreground mt-3 text-lg leading-relaxed max-w-2xl">{ensemble.description}</p>
                </div>
              </div>
              {isDirector && <CreateConcertDialog ensembleId={ensemble.id} />}
            </div>

            {isDirector && <JoinCodeManager ensembleId={ensemble.id} />}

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
            <h2 className="text-2xl font-serif font-bold text-foreground">Concert Folders</h2>
            {ensemble.concerts?.length === 0 ? (
              <div className="p-16 text-center border border-dashed rounded-xl bg-muted/20 text-muted-foreground">
                <FolderHeart className="w-12 h-12 mx-auto mb-4 opacity-20" />
                <p className="text-lg font-medium text-foreground">No concerts planned.</p>
                <p className="text-sm">Concert folders group the pieces you are rehearsing.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {ensemble.concerts?.map(concert => (
                  <Link key={concert.id} href={`/ensembles/${ensemble.id}/concerts/${concert.id}`} className="block group">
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
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right Sidebar - Members */}
      <aside className="w-80 lg:w-96 border-l bg-card flex flex-col h-full shrink-0 shadow-sm z-10">
        <div className="p-6 border-b bg-card">
          <h3 className="font-serif font-bold text-lg flex items-center gap-2 text-foreground">
            <Users className="w-5 h-5 text-primary" /> Personnel
          </h3>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {members?.map(member => (
            <div key={member.id} className="flex items-center gap-4 group">
              <Avatar className="w-10 h-10 border border-border">
                <AvatarImage src={member.avatarUrl || ''} />
                <AvatarFallback className="bg-primary/10 text-primary font-bold">
                  {member.name.slice(0, 1).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate text-foreground">{member.name}</p>
                <p className="text-xs text-muted-foreground truncate font-medium">
                  {member.instrument || (member.role === 'director' ? 'Conductor' : 'Musician')}
                </p>
              </div>
              {member.role === 'director' && (
                <Badge variant="outline" className="text-[10px] uppercase tracking-wider text-primary border-primary/20 bg-primary/5">Dir</Badge>
              )}
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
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
