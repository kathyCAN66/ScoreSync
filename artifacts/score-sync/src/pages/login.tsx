import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useLocation } from 'wouter';
import { toast } from 'sonner';
import { Mail, Music } from 'lucide-react';

import { useAuth, type UserRole } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';

// ── Schemas ──────────────────────────────────────────────────────────────────

const signInSchema = z.object({
  email: z.string().email('Please enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

const signUpSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Please enter a valid email'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(['director', 'musician'] as const),
});

type SignInValues = z.infer<typeof signInSchema>;
type SignUpValues = z.infer<typeof signUpSchema>;

// ── Component ────────────────────────────────────────────────────────────────

export default function Login() {
  const { login, signUp, isAuthenticated, isLoading } = useAuth();
  const [, setLocation] = useLocation();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [isPending, setIsPending] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');

  React.useEffect(() => {
    if (!isLoading && isAuthenticated) setLocation('/dashboard');
  }, [isAuthenticated, isLoading, setLocation]);

  // ── Sign-in form ───────────────────────────────────────────────────────────

  const signInForm = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSignIn = async (values: SignInValues) => {
    setIsPending(true);
    try {
      await login(values.email, values.password);
      setLocation('/dashboard');
      toast.success('Welcome back to ScoreSync!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setIsPending(false);
    }
  };

  // ── Sign-up form ───────────────────────────────────────────────────────────

  const signUpForm = useForm<SignUpValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { name: '', email: '', password: '', role: 'musician' },
  });

  const onSignUp = async (values: SignUpValues) => {
    setIsPending(true);
    try {
      const { needsConfirmation } = await signUp(
        values.email,
        values.password,
        values.name,
        values.role as UserRole,
      );
      if (needsConfirmation) {
        setPendingEmail(values.email);
        setPendingConfirmation(true);
      } else {
        toast.success('Account created! Welcome to ScoreSync.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sign-up failed');
    } finally {
      setIsPending(false);
    }
  };

  // ── "Check your email" state ───────────────────────────────────────────────

  if (pendingConfirmation) {
    return (
      <div className="min-h-screen flex bg-background">
        <div className="w-full lg:w-1/2 flex flex-col justify-center px-8 sm:px-16 md:px-24 xl:px-32">
          <div className="max-w-md w-full mx-auto">
            <div className="flex items-center gap-3 mb-16">
              <div className="bg-primary text-primary-foreground p-2.5 rounded-xl shadow-sm">
                <Music className="w-6 h-6" />
              </div>
              <h1 className="text-3xl font-serif font-bold tracking-tight text-foreground">ScoreSync</h1>
            </div>

            <div className="flex flex-col items-center text-center py-8">
              <div className="bg-primary/10 text-primary rounded-full p-5 mb-6">
                <Mail className="w-10 h-10" />
              </div>
              <h2 className="text-3xl font-serif font-bold mb-3">Check your email</h2>
              <p className="text-muted-foreground text-lg mb-2">
                We sent a confirmation link to
              </p>
              <p className="font-semibold text-foreground mb-8">{pendingEmail}</p>
              <p className="text-sm text-muted-foreground max-w-sm">
                Click the link in the email to confirm your account. Once confirmed,
                come back here and sign in.
              </p>
            </div>

            <Button
              variant="outline"
              className="w-full mt-4"
              onClick={() => {
                setPendingConfirmation(false);
                setMode('signin');
                signInForm.setValue('email', pendingEmail);
              }}
            >
              Go to sign in
            </Button>
          </div>
        </div>

        <div className="hidden lg:block lg:w-1/2 bg-primary relative overflow-hidden">
          <div
            className="absolute inset-0 opacity-[0.15]"
            style={{
              backgroundImage:
                'repeating-linear-gradient(0deg, transparent, transparent 19px, #fff 19px, #fff 20px)',
            }}
          />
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

  // ── Main login/signup form ─────────────────────────────────────────────────

  return (
    <div className="min-h-screen flex bg-background">
      {/* ── Left form panel ─────────────────────────────────────────────── */}
      <div className="w-full lg:w-1/2 flex flex-col justify-center px-8 sm:px-16 md:px-24 xl:px-32">
        <div className="max-w-md w-full mx-auto">
          {/* Logo */}
          <div className="flex items-center gap-3 mb-16">
            <div className="bg-primary text-primary-foreground p-2.5 rounded-xl shadow-sm">
              <Music className="w-6 h-6" />
            </div>
            <h1 className="text-3xl font-serif font-bold tracking-tight text-foreground">
              ScoreSync
            </h1>
          </div>

          {/* Mode toggle */}
          <div className="flex rounded-lg border bg-muted p-1 mb-10">
            <button
              type="button"
              onClick={() => setMode('signin')}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
                mode === 'signin'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
                mode === 'signup'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Create account
            </button>
          </div>

          {/* ── Sign-in form ─────────────────────────────────────────────── */}
          {mode === 'signin' && (
            <>
              <h2 className="text-4xl font-serif font-bold mb-3 tracking-tight">Welcome back</h2>
              <p className="text-muted-foreground mb-10 text-lg">
                Sign in to your sheet music library.
              </p>

              <Form {...signInForm}>
                <form onSubmit={signInForm.handleSubmit(onSignIn)} className="space-y-6">
                  <FormField
                    control={signInForm.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email</FormLabel>
                        <FormControl>
                          <Input
                            type="email"
                            autoComplete="email"
                            placeholder="you@example.com"
                            className="h-12 bg-white"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={signInForm.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Password</FormLabel>
                        <FormControl>
                          <Input
                            type="password"
                            autoComplete="current-password"
                            placeholder="••••••••"
                            className="h-12 bg-white"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <Button
                    type="submit"
                    className="w-full h-12 text-lg mt-4 shadow-sm"
                    disabled={isPending}
                  >
                    {isPending ? 'Signing in…' : 'Sign in'}
                  </Button>
                </form>
              </Form>

              <p className="mt-8 text-center text-sm text-muted-foreground">
                Don't have an account?{' '}
                <button
                  type="button"
                  className="text-primary font-medium hover:underline"
                  onClick={() => setMode('signup')}
                >
                  Create one
                </button>
              </p>
            </>
          )}

          {/* ── Sign-up form ─────────────────────────────────────────────── */}
          {mode === 'signup' && (
            <>
              <h2 className="text-4xl font-serif font-bold mb-3 tracking-tight">Create account</h2>
              <p className="text-muted-foreground mb-10 text-lg">
                Join your ensemble's digital library.
              </p>

              <Form {...signUpForm}>
                <form onSubmit={signUpForm.handleSubmit(onSignUp)} className="space-y-5">
                  <FormField
                    control={signUpForm.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Full name</FormLabel>
                        <FormControl>
                          <Input
                            autoComplete="name"
                            placeholder="Jane Smith"
                            className="h-12 bg-white"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={signUpForm.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email</FormLabel>
                        <FormControl>
                          <Input
                            type="email"
                            autoComplete="email"
                            placeholder="you@example.com"
                            className="h-12 bg-white"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={signUpForm.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Password</FormLabel>
                        <FormControl>
                          <Input
                            type="password"
                            autoComplete="new-password"
                            placeholder="At least 6 characters"
                            className="h-12 bg-white"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Role picker */}
                  <FormField
                    control={signUpForm.control}
                    name="role"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>I am a…</FormLabel>
                        <div className="grid grid-cols-2 gap-3 mt-1">
                          {(
                            [
                              {
                                value: 'director',
                                label: 'Director',
                                description: 'Manage ensembles, concerts & repertoire',
                              },
                              {
                                value: 'musician',
                                label: 'Musician',
                                description: 'Browse and read my sheet music parts',
                              },
                            ] as const
                          ).map(({ value, label, description }) => (
                            <button
                              key={value}
                              type="button"
                              onClick={() => field.onChange(value)}
                              className={`text-left p-4 rounded-lg border-2 transition-colors ${
                                field.value === value
                                  ? 'border-primary bg-primary/5'
                                  : 'border-border bg-white hover:border-primary/40'
                              }`}
                            >
                              <div className="font-semibold text-sm text-foreground">{label}</div>
                              <div className="text-xs text-muted-foreground mt-1">{description}</div>
                            </button>
                          ))}
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <Button
                    type="submit"
                    className="w-full h-12 text-lg mt-2 shadow-sm"
                    disabled={isPending}
                  >
                    {isPending ? 'Creating account…' : 'Create account'}
                  </Button>
                </form>
              </Form>

              <p className="mt-8 text-center text-sm text-muted-foreground">
                Already have an account?{' '}
                <button
                  type="button"
                  className="text-primary font-medium hover:underline"
                  onClick={() => setMode('signin')}
                >
                  Sign in
                </button>
              </p>
            </>
          )}
        </div>
      </div>

      {/* ── Right hero panel ────────────────────────────────────────────────── */}
      <div className="hidden lg:block lg:w-1/2 bg-primary relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.15]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, transparent, transparent 19px, #fff 19px, #fff 20px)',
          }}
        />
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
