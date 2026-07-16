import React from 'react';
import { useGetDashboard } from '@workspace/api-client-react';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Link } from 'wouter';
import { format } from 'date-fns';
import { CreateEnsembleDialog } from '@/components/create-dialogs';
import { Skeleton } from '@/components/ui/skeleton';
import { FolderHeart, Users, Music } from 'lucide-react';

export default function Dashboard() {
  const { isDirector, user } = useAuth();
  const { data, isLoading } = useGetDashboard();

  if (isLoading) return (
    <div className="p-8 space-y-8 max-w-7xl mx-auto w-full">
      <Skeleton className="h-24 w-1/3" />
      <div className="grid grid-cols-3 gap-6"><Skeleton className="h-32"/><Skeleton className="h-32"/><Skeleton className="h-32"/></div>
      <div className="grid grid-cols-3 gap-8"><Skeleton className="col-span-2 h-96"/><Skeleton className="col-span-1 h-96"/></div>
    </div>
  );

  return (
    <div className="p-8 lg:p-12 overflow-y-auto h-full w-full max-w-7xl mx-auto">
      <header className="flex justify-between items-end mb-10">
        <div>
          <h1 className="text-4xl lg:text-5xl font-serif font-bold text-foreground tracking-tight">
            Welcome back, {user?.name.split(' ')[0]}
          </h1>
          <p className="text-muted-foreground mt-3 text-lg">Here's what's happening in your music library.</p>
        </div>
        {isDirector && <CreateEnsembleDialog />}
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
        <Card className="shadow-sm border-primary/10">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-sans font-medium text-muted-foreground uppercase tracking-wider">Total Ensembles</CardTitle>
            <Users className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-4xl font-serif font-bold text-foreground">{data?.stats.totalEnsembles}</p>
          </CardContent>
        </Card>
        <Card className="shadow-sm border-primary/10">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-sans font-medium text-muted-foreground uppercase tracking-wider">Concert Folders</CardTitle>
            <FolderHeart className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-4xl font-serif font-bold text-foreground">{data?.stats.totalConcerts}</p>
          </CardContent>
        </Card>
        <Card className="shadow-sm border-primary/10">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-sans font-medium text-muted-foreground uppercase tracking-wider">Pieces Managed</CardTitle>
            <Music className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            <p className="text-4xl font-serif font-bold text-foreground">{data?.stats.totalPieces}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
        <div className="lg:col-span-2 space-y-6">
          <h2 className="text-2xl font-serif font-bold text-foreground mb-4">Your Ensembles</h2>
          {data?.ensembles.length === 0 ? (
            <div className="text-center p-16 border border-dashed rounded-xl bg-muted/20 text-muted-foreground">
              <Users className="w-12 h-12 mx-auto mb-4 opacity-20" />
              <p className="text-lg font-medium text-foreground">No ensembles yet.</p>
              <p className="text-sm">Join an ensemble or create your own.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {data?.ensembles.map(ens => (
                <Link key={ens.id} href={`/ensembles/${ens.id}`} className="block group">
                  <Card className="h-full hover:-translate-y-1 hover:shadow-md transition-all duration-200 cursor-pointer overflow-hidden border-transparent hover:border-primary/20">
                    <div className="h-3 w-full" style={{ backgroundColor: ens.coverColor || '#ccc' }} />
                    <CardHeader>
                      <CardTitle className="group-hover:text-primary transition-colors">{ens.name}</CardTitle>
                      <CardDescription className="line-clamp-2 mt-2">{ens.description}</CardDescription>
                    </CardHeader>
                    <CardContent className="text-xs text-muted-foreground font-medium flex gap-4">
                      <span>{ens.memberCount} Members</span>
                      <span>{ens.concertCount} Concerts</span>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>
        
        <div className="lg:col-span-1">
          <h2 className="text-2xl font-serif font-bold text-foreground mb-6">Recent Activity</h2>
          <div className="space-y-4">
            {data?.recentActivity.length === 0 ? (
              <p className="text-muted-foreground text-sm italic p-4 bg-muted/20 rounded-lg text-center">No recent activity.</p>
            ) : (
              data?.recentActivity.map(act => (
                <div key={act.id} className="p-4 bg-card border rounded-xl shadow-sm relative pl-6 overflow-hidden">
                  <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary/20" />
                  <p className="text-sm font-medium text-foreground leading-snug">{act.description}</p>
                  <p className="text-xs text-muted-foreground mt-2 font-medium">
                    {format(new Date(act.timestamp), 'MMM d, h:mm a')}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
