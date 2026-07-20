import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocation, Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { LayoutDashboard, LogOut, Music, Users, ClipboardList } from 'lucide-react';
import { useListEnsembles, useListMySectionLeaderTasks, useListPendingAnnotationSuggestions } from '@workspace/api-client-react';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, logout, isAuthenticated, isLoading, profileError } = useAuth();
  const [location, setLocation] = useLocation();
  
  // Use enabled to prevent fetching before we are fully authenticated and hydrated
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: ensembles } = useListEnsembles({ query: { enabled: isAuthenticated && !isLoading && !profileError } as any });
  const { data: sectionTasks } = useListMySectionLeaderTasks({ query: { enabled: isAuthenticated && !isLoading && !profileError } as any });
  const { data: pendingSuggestions = [] } = useListPendingAnnotationSuggestions({ query: { enabled: isAuthenticated && !isLoading && !profileError } as any });
  const safeEnsembles = Array.isArray(ensembles) ? ensembles : [];

  // Guard against unauthenticated access — but wait until the initial
  // Supabase session check resolves so we don't flash-redirect on page load.
  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      setLocation('/login');
    }
  }, [isLoading, isAuthenticated, setLocation]);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Music className="h-8 w-8 animate-pulse text-primary" />
          <span className="text-sm">Loading…</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) return null;

  if (profileError) {
    return (
      <div className="flex h-screen items-center justify-center bg-background p-6">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-semibold">Profile unavailable</h1>
          <p className="mt-3 text-muted-foreground">{profileError}</p>
          <Button className="mt-6" onClick={logout}>Log out</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 border-r bg-sidebar flex flex-col shrink-0 shadow-sm z-10">
        <div className="p-6 border-b border-sidebar-border bg-sidebar/50">
          <h1 className="text-2xl font-serif font-bold text-primary flex items-center gap-3">
            <Music className="h-6 w-6" /> ScoreSync
          </h1>
        </div>
        
        <nav className="flex-1 overflow-y-auto p-4 space-y-1">
          <Link 
            href="/dashboard" 
            className={`flex items-center gap-3 p-3 rounded-md transition-colors text-sm font-medium ${
              location === '/dashboard' 
                ? 'bg-primary/10 text-primary' 
                : 'text-sidebar-foreground hover:bg-accent/10 hover:text-foreground'
            }`}
          >
            <LayoutDashboard className="h-4 w-4" /> Dashboard
          </Link>
          <Link href="/section-leader/tasks" className={`flex items-center gap-3 p-3 rounded-md transition-colors text-sm font-medium ${location.startsWith('/section-leader/tasks') ? 'bg-primary/10 text-primary' : 'text-sidebar-foreground hover:bg-accent/10 hover:text-foreground'}`}>
            <ClipboardList className="h-4 w-4" /> Section tasks
            {(sectionTasks?.unreadCount ?? 0) > 0 && <span aria-label={`${sectionTasks!.unreadCount} new section leader tasks`} className="ml-auto min-w-5 rounded-full bg-primary px-1.5 py-0.5 text-center text-[10px] font-bold text-primary-foreground">{sectionTasks!.unreadCount}</span>}
          </Link>
          {(user?.role === 'director' || pendingSuggestions.length > 0) && <Link href="/pending-suggestions" className={`flex items-center gap-3 p-3 rounded-md transition-colors text-sm font-medium ${location === '/pending-suggestions' ? 'bg-primary/10 text-primary' : 'text-sidebar-foreground hover:bg-accent/10 hover:text-foreground'}`}>
            <ClipboardList className="h-4 w-4" /> Pending suggestions
            {user?.role !== 'director' && pendingSuggestions.length > 0 && <span aria-label={`${pendingSuggestions.length} pending annotation suggestions`} className="ml-auto min-w-5 rounded-full bg-amber-500 px-1.5 py-0.5 text-center text-[10px] font-bold text-white">{pendingSuggestions.length}</span>}
          </Link>}
          
          <div className="pt-8 pb-3 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-widest">
            My Ensembles
          </div>
          
          {safeEnsembles.map(e => {
            const isActive = location.startsWith(`/ensembles/${e.id}`);
            return (
              <Link 
                key={e.id} 
                href={`/ensembles/${e.id}`} 
                className={`flex items-center gap-3 p-3 rounded-md transition-colors text-sm font-medium ${
                  isActive 
                    ? 'bg-primary/10 text-primary' 
                    : 'text-sidebar-foreground hover:bg-accent/10 hover:text-foreground'
                }`}
              >
                <div className="w-4 h-4 rounded-sm flex-shrink-0" style={{ backgroundColor: e.coverColor || '#ccc' }} />
                <span className="truncate">{e.name}</span>
              </Link>
            );
          })}
        </nav>
        
        <div className="p-4 border-t border-sidebar-border bg-sidebar/50 flex items-center gap-3">
          <Avatar className="h-9 w-9 border border-sidebar-border">
            <AvatarImage src={user?.avatarUrl || ''} />
            <AvatarFallback className="bg-primary/10 text-primary font-bold">
              {user?.name.slice(0, 1).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium truncate text-foreground">{user?.name}</div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">{user?.role}</div>
          </div>
          <Button variant="ghost" size="icon" onClick={logout} title="Log out" className="text-muted-foreground hover:text-destructive shrink-0">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </aside>
      
      {/* Main content */}
      <main className="flex-1 flex flex-col h-full overflow-hidden bg-background">
        {children}
      </main>
    </div>
  );
}
