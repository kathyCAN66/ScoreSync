import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Copy, Link2, Plus, RefreshCw } from 'lucide-react';
import { useLocation } from 'wouter';

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';

import {
  useCreateEnsemble,
  useCreateConcert,
  useCreatePiece,
  useGenerateEnsembleJoinCode,
  useGetEnsembleJoinCode,
  useJoinEnsemble,
  usePreviewEnsembleJoin,
  useRevokeEnsembleJoinCode,
  getGetDashboardQueryKey,
  getGetEnsembleJoinCodeQueryKey,
  getListEnsemblesQueryKey,
  getGetEnsembleQueryKey,
  getGetConcertQueryKey,
  getGetEnsembleStatsQueryKey
} from '@workspace/api-client-react';

const joinCodeSchema = z.object({
  code: z.string().trim().min(6, 'Enter the full join code').max(32),
  grade: z.string().trim().min(1, 'Select or enter your grade').max(32),
  mainInstrument: z.string().trim().min(1, 'Select or search for your main instrument').max(120),
});

export function JoinEnsembleDialog() {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<{ ensembleId: string; ensembleName: string; instruments: { id: string; name: string; isDefault: boolean }[] } | null>(null);
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const joinEnsemble = useJoinEnsemble();
  const previewJoin = usePreviewEnsembleJoin();
  const form = useForm<z.infer<typeof joinCodeSchema>>({
    resolver: zodResolver(joinCodeSchema),
    defaultValues: { code: '', grade: '', mainInstrument: '' },
  });

  const onSubmit = (values: z.infer<typeof joinCodeSchema>) => {
    joinEnsemble.mutate({ data: { code: values.code.toUpperCase(), grade: values.grade.trim(), mainInstrument: values.mainInstrument.trim() } }, {
      onSuccess: (result) => {
        queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListEnsemblesQueryKey() });
        toast.success(`Joined ${result.ensembleName}`);
        setOpen(false);
        form.reset();
        setPreview(null);
        setLocation(`/ensembles/${result.ensembleId}`);
      },
      onError: (err) => toast.error(err.message || 'Unable to join this ensemble'),
    });
  };
  const verifyCode = async () => {
    if (!await form.trigger('code')) return;
    previewJoin.mutate({ data: { code: form.getValues('code').toUpperCase() } }, {
      onSuccess: (result) => { setPreview(result); toast.success(`Code verified for ${result.ensembleName}`); },
      onError: (err) => toast.error(err.message || 'Unable to verify this join code'),
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="font-serif"><Link2 className="w-4 h-4 mr-2" /> Join ensemble</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Join an ensemble</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">Ask your director for an active ensemble join code.</p>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 mt-2">
            <FormField control={form.control} name="code" render={({ field }) => (
              <FormItem>
                <FormLabel>Join code</FormLabel>
                <FormControl><Input className="font-mono uppercase tracking-[0.2em]" placeholder="ABC12345" autoComplete="off" {...field} onChange={(event) => { field.onChange(event); setPreview(null); }} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
            {preview && <><p className="rounded-md bg-muted px-3 py-2 text-sm font-medium">Joining {preview.ensembleName}</p><FormField control={form.control} name="grade" render={({ field }) => (
              <FormItem>
                <FormLabel>Grade</FormLabel>
                <FormControl><Input list="grade-options" placeholder="e.g. 10" autoComplete="off" {...field} /></FormControl>
                <datalist id="grade-options">{['6', '7', '8', '9', '10', '11', '12', 'College', 'Adult'].map((grade) => <option key={grade} value={grade} />)}</datalist>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="mainInstrument" render={({ field }) => (
              <FormItem>
                <FormLabel>Main instrument</FormLabel>
                <FormControl><Input list="ensemble-instruments" placeholder="Search instruments" autoComplete="off" {...field} /></FormControl>
                <datalist id="ensemble-instruments">{preview.instruments.map((instrument) => <option key={instrument.id} value={instrument.name} />)}</datalist>
                <p className="text-xs text-muted-foreground">Choose from this ensemble's current instrument catalog.</p>
                <FormMessage />
              </FormItem>
            )} /></>}
            <Button type={preview ? 'submit' : 'button'} onClick={preview ? undefined : verifyCode} className="w-full" disabled={previewJoin.isPending || joinEnsemble.isPending}>
              {previewJoin.isPending ? 'Verifying…' : joinEnsemble.isPending ? 'Joining…' : preview ? 'Join ensemble' : 'Verify code'}
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

export function JoinCodeManager({ ensembleId }: { ensembleId: string }) {
  const { data: joinCode } = useGetEnsembleJoinCode(ensembleId);
  const queryClient = useQueryClient();
  const generateCode = useGenerateEnsembleJoinCode();
  const revokeCode = useRevokeEnsembleJoinCode();
  const refresh = () => queryClient.invalidateQueries({ queryKey: getGetEnsembleJoinCodeQueryKey(ensembleId) });

  const generate = () => generateCode.mutate({ ensembleId }, {
    onSuccess: () => { refresh(); toast.success(joinCode?.code ? 'Join code regenerated' : 'Join code created'); },
    onError: (err) => toast.error(err.message || 'Unable to create a join code'),
  });
  const revoke = () => revokeCode.mutate({ ensembleId }, {
    onSuccess: () => { refresh(); toast.success('Join code revoked'); },
    onError: (err) => toast.error(err.message || 'Unable to revoke the join code'),
  });
  const copy = async () => {
    if (!joinCode?.code) return;
    await navigator.clipboard.writeText(joinCode.code);
    toast.success('Join code copied');
  };

  return (
    <div className="mt-6 rounded-xl border bg-muted/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-foreground">Musician join code</p>
          {joinCode?.code ? (
            <p className="mt-1 font-mono text-lg tracking-[0.16em] text-primary">{joinCode.code}</p>
          ) : <p className="mt-1 text-sm text-muted-foreground">No active code. Generate one to invite musicians.</p>}
        </div>
        <div className="flex gap-2">
          {joinCode?.code && <Button size="sm" variant="outline" onClick={copy}><Copy className="w-3.5 h-3.5 mr-1.5" /> Copy</Button>}
          <Button size="sm" variant="outline" onClick={generate} disabled={generateCode.isPending}><RefreshCw className="w-3.5 h-3.5 mr-1.5" /> {joinCode?.code ? 'Regenerate' : 'Generate'}</Button>
          {joinCode?.code && <Button size="sm" variant="ghost" onClick={revoke} disabled={revokeCode.isPending}>Revoke</Button>}
        </div>
      </div>
      {joinCode?.code && joinCode.expiresAt && <p className="mt-2 text-xs text-muted-foreground">Expires {new Date(joinCode.expiresAt).toLocaleString()}.</p>}
    </div>
  );
}

// --- ENSEMBLE ---
const ensembleSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  description: z.string().optional(),
  coverColor: z.string().optional()
});

export function CreateEnsembleDialog() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const createEnsemble = useCreateEnsemble();
  
  const form = useForm<z.infer<typeof ensembleSchema>>({
    resolver: zodResolver(ensembleSchema),
    defaultValues: { name: '', description: '', coverColor: '#6e3025' }
  });

  const onSubmit = (values: z.infer<typeof ensembleSchema>) => {
    createEnsemble.mutate({ data: values }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListEnsemblesQueryKey() });
        toast.success('Ensemble created');
        setOpen(false);
        form.reset();
      },
      onError: (err) => toast.error(err.message || 'Failed to create ensemble')
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="font-serif"><Plus className="w-4 h-4 mr-2" /> New Ensemble</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create New Ensemble</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 mt-4">
            <FormField control={form.control} name="name" render={({ field }) => (
              <FormItem><FormLabel>Name</FormLabel><FormControl><Input placeholder="e.g. City Symphony Orchestra" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="description" render={({ field }) => (
              <FormItem><FormLabel>Description</FormLabel><FormControl><Textarea placeholder="A brief description..." {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="coverColor" render={({ field }) => (
              <FormItem><FormLabel>Cover Color</FormLabel><FormControl><Input type="color" className="h-10 w-24 p-1 cursor-pointer" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <div className="flex justify-end pt-4">
              <Button type="submit" disabled={createEnsemble.isPending}>
                {createEnsemble.isPending ? 'Creating...' : 'Create Ensemble'}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// --- CONCERT ---
const concertSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  venue: z.string().optional(),
  description: z.string().optional(),
  date: z.string().optional()
});

export function CreateConcertDialog({ ensembleId }: { ensembleId: string }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const createConcert = useCreateConcert();
  
  const form = useForm<z.infer<typeof concertSchema>>({
    resolver: zodResolver(concertSchema),
    defaultValues: { title: '', venue: '', description: '', date: '' }
  });

  const onSubmit = (values: z.infer<typeof concertSchema>) => {
    createConcert.mutate({ ensembleId, data: values }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetEnsembleQueryKey(ensembleId) });
        queryClient.invalidateQueries({ queryKey: getGetEnsembleStatsQueryKey(ensembleId) });
        toast.success('Concert folder created');
        setOpen(false);
        form.reset();
      },
      onError: (err) => toast.error(err.message || 'Failed to create concert')
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="font-serif bg-background"><Plus className="w-4 h-4 mr-2" /> New Concert</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Concert Folder</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 mt-4">
            <FormField control={form.control} name="title" render={({ field }) => (
              <FormItem><FormLabel>Title</FormLabel><FormControl><Input placeholder="e.g. Spring Masterworks" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <div className="grid grid-cols-2 gap-4">
              <FormField control={form.control} name="date" render={({ field }) => (
                <FormItem><FormLabel>Date</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="venue" render={({ field }) => (
                <FormItem><FormLabel>Venue</FormLabel><FormControl><Input placeholder="e.g. Symphony Hall" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
            </div>
            <FormField control={form.control} name="description" render={({ field }) => (
              <FormItem><FormLabel>Description</FormLabel><FormControl><Textarea placeholder="Program notes..." {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <div className="flex justify-end pt-4">
              <Button type="submit" disabled={createConcert.isPending}>
                {createConcert.isPending ? 'Creating...' : 'Create Concert Folder'}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// --- PIECE ---
const pieceSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  composer: z.string().optional(),
  arranger: z.string().optional(),
  instrument: z.string().optional()
});

export function CreatePieceDialog({ concertId }: { concertId: string }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const createPiece = useCreatePiece();
  
  const form = useForm<z.infer<typeof pieceSchema>>({
    resolver: zodResolver(pieceSchema),
    defaultValues: { title: '', composer: '', arranger: '', instrument: '' }
  });

  const onSubmit = (values: z.infer<typeof pieceSchema>) => {
    createPiece.mutate({ concertId, data: values }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetConcertQueryKey(concertId) });
        toast.success('Piece created');
        setOpen(false);
        form.reset();
      },
      onError: (err) => toast.error(err.message || 'Failed to create piece')
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="font-serif"><Plus className="w-4 h-4 mr-2" /> Add Piece</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Piece to Concert</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 mt-4">
            <FormField control={form.control} name="title" render={({ field }) => (
              <FormItem><FormLabel>Title</FormLabel><FormControl><Input placeholder="e.g. Symphony No. 5" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <div className="grid grid-cols-2 gap-4">
              <FormField control={form.control} name="composer" render={({ field }) => (
                <FormItem><FormLabel>Composer</FormLabel><FormControl><Input placeholder="e.g. L. van Beethoven" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="arranger" render={({ field }) => (
                <FormItem><FormLabel>Arranger</FormLabel><FormControl><Input placeholder="Optional" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
            </div>
            <FormField control={form.control} name="instrument" render={({ field }) => (
              <FormItem><FormLabel>Target Instrument</FormLabel><FormControl><Input placeholder="e.g. Violin I (Optional)" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <div className="flex justify-end pt-4">
              <Button type="submit" disabled={createPiece.isPending}>
                {createPiece.isPending ? 'Adding...' : 'Add Piece'}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
