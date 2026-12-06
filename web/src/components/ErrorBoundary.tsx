import { Component, type ReactNode } from 'react';

interface State { error: Error | null }
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) {
    // Hook for Sentry etc. Never log tokens or personal data here.
    console.error('UI error', error.message);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
        <h1 className="text-lg font-semibold text-slate-800">Something went wrong</h1>
        <p className="mt-1 max-w-md text-sm text-slate-500">An unexpected error occurred. Your data is safe. Please reload the page.</p>
        <button className="mt-4 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white" onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  }
}
