import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(readable) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        readable = `Sync error (${parsed.operationType || 'operation'}): ${parsed.error}`;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Vortex ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-screen bg-[#111215] text-[#f2f3f5] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#1e1f22] border border-white/10 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-[#f23f43]">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="font-display font-bold text-lg text-white">Something went wrong</h1>
            </div>
            <p className="text-sm text-[#b5bac1] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#5865f2] hover:bg-[#4752c4] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload Vortex</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
