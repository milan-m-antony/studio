import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

interface ErrorBoundaryState {
  error: Error | null;
}

class StudioErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[StudioErrorBoundary]', error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#07080d] p-6 text-center text-zinc-100">
          <div className="max-w-lg rounded-2xl border border-rose-500/35 bg-zinc-900/90 p-6 shadow-2xl">
            <h2 className="text-base font-bold text-rose-400">Studio Render Interrupted</h2>
            <p className="mt-2 font-mono text-xs text-zinc-300 break-words">
              {this.state.error.message || 'Unknown render error'}
            </p>
            <div className="mt-4 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => this.setState({ error: null })}
                className="rounded-lg bg-[#F5CE4E] px-4 py-2 text-xs font-bold text-[#0A0B0E] hover:brightness-105"
              >
                Recover Studio
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StudioErrorBoundary>
      <App />
    </StudioErrorBoundary>
  </StrictMode>
);
