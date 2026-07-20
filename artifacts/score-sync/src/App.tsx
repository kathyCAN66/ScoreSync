import React, { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Route, Switch, Router as WouterRouter, useLocation } from 'wouter';
import { AuthProvider } from '@/contexts/AuthContext';
import AppLayout from '@/components/layout';

import Login from '@/pages/login';
import Dashboard from '@/pages/dashboard';
import EnsembleDetail from '@/pages/ensemble';
import ConcertDetail from '@/pages/concert';
import PieceViewer from '@/pages/piece';
import { SectionLeaderTaskDashboard, SectionLeaderTaskDetail } from '@/pages/section-leader-tasks';
import PendingSuggestionsPage from '@/pages/pending-suggestions';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: false,
    },
  },
});

function RootRedirect() {
  const [, setLocation] = useLocation();
  useEffect(() => {
    setLocation('/dashboard');
  }, [setLocation]);
  return null;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
            <Switch>
              <Route path="/login" component={Login} />
              
              <Route path="*">
                <AppLayout>
                  <Switch>
                    <Route path="/" component={RootRedirect} />
                    <Route path="/dashboard" component={Dashboard} />
                    <Route path="/ensembles/:id" component={EnsembleDetail} />
                    <Route path="/ensembles/:ensembleId/concerts/:concertId" component={ConcertDetail} />
                    <Route path="/pieces/:id" component={PieceViewer} />
                    <Route path="/section-leader/tasks" component={SectionLeaderTaskDashboard} />
                    <Route path="/section-leader/tasks/:taskId" component={SectionLeaderTaskDetail} />
                    <Route path="/pending-suggestions" component={PendingSuggestionsPage} />
                    <Route component={NotFound} />
                  </Switch>
                </AppLayout>
              </Route>
            </Switch>
          </WouterRouter>
          <Toaster position="top-right" richColors />
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
