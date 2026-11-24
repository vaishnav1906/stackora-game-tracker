import { report } from "@/lib/errorReporting";
import { Component, ErrorInfo, ReactNode } from "react";

/** If a screen crashes, report it and offer a reload instead of a blank page. The table itself is safe on the server. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    report(error, info.componentStack?.split("\n").slice(0, 4).join(" ").trim());
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="min-h-screen grid place-items-center px-6 text-center" role="alert">
        <div className="flex max-w-sm flex-col items-center gap-3">
          <h1 className="font-display text-2xl">Something went wrong</h1>
          <p className="text-sm text-muted-foreground">
            The table is safe: every chip is kept on the server. Reload to pick up where you left off.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-2 h-12 rounded-2xl bg-gradient-raise px-6 text-sm font-bold uppercase tracking-wide text-gold-foreground shadow-gold-glow"
          >
            Reload
          </button>
        </div>
      </main>
    );
  }
}
