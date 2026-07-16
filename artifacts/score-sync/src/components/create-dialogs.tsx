import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';

import {
  useCreateEnsemble,
  useCreateConcert,
  useCreatePiece,
  getGetDashboardQueryKey,
  getListEnsemblesQueryKey,
  getGetEnsembleQueryKey,
  getGetConcertQueryKey,
  getGetEnsembleStatsQueryKey
} from '@workspace/api-client-react';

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
