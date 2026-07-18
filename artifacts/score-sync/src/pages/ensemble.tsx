import React, { useState } from 'react';
import { useParams, Link } from 'wouter';
import { useGetEnsemble, useGetEnsembleStats, useListEnsembleMembers, useListEnsembleInstruments, useCreateEnsembleInstrument, useUpdateEnsembleInstrument, useDeleteEnsembleInstrument, useUpdateEnsembleMember, useUpdateMyEnsembleMembership, useRemoveEnsembleMember, getListEnsembleMembersQueryKey, getListEnsembleInstrumentsQueryKey } from '@workspace/api-client-react';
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
import { Users, Music, FileText, CalendarDays, ChevronRight, UserCog, UserMinus } from 'lucide-react';

export default function EnsembleDetail() {
  const { id } = useParams<{ id: string }>();
  const { isDirector, user } = useAuth();

  const { data: ensemble, isLoading: ensLoading } = useGetEnsemble(id!);
  const { data: stats } = useGetEnsembleStats(id!);
  const { data: members } = useListEnsembleMembers(id!);
  const { data: instruments } = useListEnsembleInstruments(id!);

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
          {isDirector && <InstrumentCatalog ensembleId={id!} instruments={instruments ?? []} />}
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {members?.map(member => (
            <RosterMember key={member.id} ensembleId={id!} member={member} instruments={instruments?.map((instrument) => instrument.name) ?? []} canEdit={isDirector} isSelf={member.userId === user?.id} />
          ))}
        </div>
      </aside>
    </div>
  );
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
