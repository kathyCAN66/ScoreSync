import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useLocation } from 'wouter';
import { toast } from 'sonner';
import { Music } from 'lucide-react';

import { useLogin } from '@workspace/api-client-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';

const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required')
});

export default function Login() {
  const { login, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const loginMutation = useLogin();

  React.useEffect(() => {
    if (isAuthenticated) {
      setLocation('/dashboard');
    }
  }, [isAuthenticated, setLocation]);

  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' }
  });

  const onSubmit = (values: z.infer<typeof loginSchema>) => {
    loginMutation.mutate({ data: values }, {
      onSuccess: (result) => {
        login(result);
        toast.success('Welcome to ScoreSync!');
      },
      onError: (err) => {
        toast.error(err.error || 'Login failed');
      }
    });
  };

  return (
    <div className="min-h-screen flex bg-background">
      {/* Left Form Side */}
      <div className="w-full lg:w-1/2 flex flex-col justify-center px-8 sm:px-16 md:px-24 xl:px-32">
        <div className="max-w-md w-full mx-auto">
          <div className="flex items-center gap-3 mb-16">
            <div className="bg-primary text-primary-foreground p-2.5 rounded-xl shadow-sm">
              <Music className="w-6 h-6" />
            </div>
            <h1 className="text-3xl font-serif font-bold tracking-tight text-foreground">ScoreSync</h1>
          </div>

          <h2 className="text-4xl font-serif font-bold mb-3 tracking-tight">Sign in</h2>
          <p className="text-muted-foreground mb-10 text-lg">Access your digital sheet music library.</p>

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-foreground">Email</FormLabel>
                    <FormControl>
                      <Input placeholder="director@scoresync.app" className="h-12 bg-white" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-foreground">Password</FormLabel>
                    <FormControl>
                      <Input type="password" placeholder="••••••••" className="h-12 bg-white" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" className="w-full h-12 text-lg mt-4 shadow-sm" disabled={loginMutation.isPending}>
                {loginMutation.isPending ? 'Signing in...' : 'Sign in'}
              </Button>
            </form>
          </Form>

          <div className="mt-16 p-5 bg-card border rounded-xl shadow-sm">
            <h4 className="font-semibold mb-3 text-foreground font-serif">Demo Credentials</h4>
            <div className="space-y-3 text-sm text-muted-foreground">
              <div className="flex justify-between items-center border-b pb-2">
                <span>Director Role</span>
                <code className="bg-muted px-2 py-1 rounded font-mono text-xs font-semibold text-primary">director@scoresync.app</code>
              </div>
              <div className="flex justify-between items-center border-b pb-2">
                <span>Musician Role</span>
                <code className="bg-muted px-2 py-1 rounded font-mono text-xs font-semibold text-primary">musician@scoresync.app</code>
              </div>
              <div className="pt-1 text-xs italic opacity-80">
                Password can be any value
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Hero Side */}
      <div className="hidden lg:block lg:w-1/2 bg-primary relative overflow-hidden">
        {/* Abstract subtle musical pattern using a repeating gradient */}
        <div className="absolute inset-0 opacity-[0.15]" 
             style={{ backgroundImage: 'repeating-linear-gradient(0deg, transparent, transparent 19px, #fff 19px, #fff 20px)' }} />
        <div className="absolute inset-0 bg-gradient-to-t from-primary via-primary/80 to-transparent" />
        
        <div className="relative h-full flex items-center justify-center p-16">
          <blockquote className="max-w-xl text-center text-primary-foreground">
            <p className="text-4xl font-serif leading-tight font-medium mb-8">
              "To play a wrong note is insignificant; to play without passion is inexcusable."
            </p>
            <footer className="text-xl font-sans tracking-wide opacity-90">
              — LUDWIG VAN BEETHOVEN
            </footer>
          </blockquote>
        </div>
      </div>
    </div>
  );
}
