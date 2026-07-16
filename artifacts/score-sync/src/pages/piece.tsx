import React from 'react';
import { useParams } from 'wouter';
import { useGetPiece, useGetPiecePages, useListAnnotations, useListVersions } from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ArrowLeft, MessageSquare, History, FileWarning, Layers } from 'lucide-react';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

export default function PieceViewer() {
  const { id } = useParams<{ id: string }>();
  const { data: piece, isLoading: pieceLoading } = useGetPiece(id!);
  const { data: pages, isLoading: pagesLoading } = useGetPiecePages(id!);
  const { data: annotations } = useListAnnotations(id!);
  const { data: versions } = useListVersions(id!);

  if (pieceLoading || !piece) return <div className="p-8 w-full"><Skeleton className="h-[80vh] w-full" /></div>;

  return (
    <div className="flex h-full overflow-hidden bg-[#e0deda]">
      {/* Main Viewer Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden relative">
        <header className="h-16 border-b border-black/10 bg-background flex items-center px-6 shrink-0 justify-between shadow-sm z-10">
          <div className="flex items-center gap-6">
            <button 
              onClick={() => window.history.back()} 
              className="text-muted-foreground hover:text-primary transition-colors flex items-center justify-center p-2 -ml-2 rounded-full hover:bg-muted"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="h-6 w-px bg-border hidden md:block"></div>
            <div>
              <h1 className="font-serif font-bold text-lg leading-tight text-foreground">{piece.title}</h1>
              <p className="text-xs font-medium text-muted-foreground">{piece.composer}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
             <Badge variant="outline" className="font-mono text-xs"><Layers className="w-3 h-3 mr-1"/> v{piece.versionCount}</Badge>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4 md:p-8 flex flex-col items-center gap-8 pb-32 w-full custom-scrollbar">
          {pagesLoading && <Skeleton className="w-full max-w-4xl aspect-[1/1.414] shadow-md rounded-md" />}
          {pages?.length === 0 && (
            <div className="text-center p-16 mt-12 w-full max-w-md bg-background border rounded-xl shadow-sm">
              <FileWarning className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
              <h3 className="font-bold text-lg mb-2 text-foreground">No pages available</h3>
              <p className="text-sm text-muted-foreground">Upload a PDF version to view the sheet music.</p>
            </div>
          )}
          {pages?.map((page) => (
            <div key={page.pageNumber} className="relative group w-full max-w-4xl shadow-xl bg-white aspect-[1/1.414] mx-auto border border-black/5 ring-1 ring-black/5">
              <img
                src={page.imageUrl}
                alt={`Page ${page.pageNumber}`}
                className="w-full h-full object-cover"
                loading="lazy"
              />
              <div className="absolute bottom-4 right-4 bg-black/70 backdrop-blur-sm text-white text-xs font-bold px-3 py-1.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity">
                Page {page.pageNumber}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Right Sidebar - Tabs */}
      <aside className="w-80 lg:w-96 border-l border-black/10 bg-card flex flex-col shrink-0 shadow-[-4px_0_15px_-5px_rgba(0,0,0,0.05)] z-20">
        <Tabs defaultValue="annotations" className="flex flex-col h-full">
          <div className="p-4 border-b bg-card">
            <TabsList className="grid w-full grid-cols-2 bg-muted/50 p-1 rounded-lg">
              <TabsTrigger value="annotations" className="rounded-md font-semibold text-xs"><MessageSquare className="w-4 h-4 mr-2" /> Annotations</TabsTrigger>
              <TabsTrigger value="versions" className="rounded-md font-semibold text-xs"><History className="w-4 h-4 mr-2" /> Versions</TabsTrigger>
            </TabsList>
          </div>

          <div className="flex-1 overflow-y-auto bg-muted/10">
            <TabsContent value="annotations" className="m-0 p-5 space-y-4 focus-visible:outline-none focus-visible:ring-0">
              <div className="bg-primary/5 text-primary p-4 rounded-xl text-xs font-medium border border-primary/20 shadow-sm mb-6 leading-relaxed">
                <strong className="block mb-1 text-sm font-bold">Coming soon!</strong> 
                Drawing annotations directly on the sheet music will be supported. Showing placeholder list for now.
              </div>

              {annotations?.length === 0 && <p className="text-sm text-muted-foreground text-center mt-10 font-medium">No annotations yet.</p>}
              {annotations?.map(ann => (
                <div key={ann.id} className="bg-card border rounded-xl p-4 shadow-sm text-sm transition-shadow hover:shadow-md">
                  <div className="flex justify-between items-center mb-3">
                    <Badge variant="secondary" className="text-[10px] uppercase tracking-wider font-bold text-primary bg-primary/10 border-none">
                      {ann.type.replace('_', ' ')}
                    </Badge>
                    <span className="text-xs font-bold text-muted-foreground bg-muted px-2 py-0.5 rounded-sm">Pg {ann.pageNumber}</span>
                  </div>
                  <p className="mb-4 text-foreground leading-relaxed">{ann.content}</p>
                  <div className="flex justify-between items-center text-xs text-muted-foreground font-medium pt-3 border-t">
                    <div className="flex items-center gap-2">
                      <Avatar className="w-6 h-6 border">
                        <AvatarImage src={ann.authorAvatarUrl || ''} />
                        <AvatarFallback className="bg-muted text-[10px]">{ann.authorName.slice(0, 1)}</AvatarFallback>
                      </Avatar>
                      {ann.authorName}
                    </div>
                    {format(new Date(ann.createdAt), 'MMM d')}
                  </div>
                </div>
              ))}
            </TabsContent>

            <TabsContent value="versions" className="m-0 p-5 space-y-4 focus-visible:outline-none focus-visible:ring-0">
              <div className="bg-primary/5 text-primary p-4 rounded-xl text-xs font-medium border border-primary/20 shadow-sm mb-6 leading-relaxed">
                <strong className="block mb-1 text-sm font-bold">Uploads coming soon!</strong> 
                You will be able to upload new PDF versions of this piece. Showing history placeholder for now.
              </div>

              {versions?.length === 0 && <p className="text-sm text-muted-foreground text-center mt-10 font-medium">No versions available.</p>}
              {versions?.map(ver => (
                <div key={ver.id} className="bg-card border rounded-xl p-4 shadow-sm text-sm relative overflow-hidden">
                  {ver.isCurrent && <div className="absolute top-0 left-0 w-1 h-full bg-accent" />}
                  <div className="flex justify-between items-start mb-2 pl-2">
                    <span className="font-bold font-mono text-primary text-base">v{ver.versionNumber}</span>
                    {ver.isCurrent && <Badge className="text-[10px] bg-accent text-accent-foreground uppercase tracking-widest border-none">Current</Badge>}
                  </div>
                  <p className="font-bold text-foreground mb-1 pl-2">{ver.label}</p>
                  {ver.changelog && <p className="text-muted-foreground text-xs mb-4 pl-2 leading-relaxed">"{ver.changelog}"</p>}
                  <div className="text-xs text-muted-foreground flex justify-between items-center mt-3 pt-3 border-t">
                    <span className="font-medium">By {ver.uploadedBy}</span>
                    <span className="font-mono">{format(new Date(ver.uploadedAt), 'MMM d, yyyy')}</span>
                  </div>
                </div>
              ))}
            </TabsContent>
          </div>
        </Tabs>
      </aside>
    </div>
  );
}
