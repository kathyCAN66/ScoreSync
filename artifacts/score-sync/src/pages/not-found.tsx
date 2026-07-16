import { Link } from "wouter";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background text-foreground">
      <h1 className="text-6xl font-serif font-bold text-primary mb-4">404</h1>
      <h2 className="text-2xl mb-8">Page Not Found</h2>
      <Link href="/dashboard" className="block">
        <Button>Return Home</Button>
      </Link>
    </div>
  );
}
