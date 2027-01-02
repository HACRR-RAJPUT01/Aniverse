import React, {Component, type ErrorInfo, type ReactNode} from 'react';
import {AlertTriangle, Home, RotateCcw} from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering error occurred.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled UI error boundary:', error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({hasError: false, errorMessage: ''});
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#0B0C10] text-white flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl bg-[#13151B] border border-white/[0.08] p-6 sm:p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#FF5F1F]/15 border border-[#FF5F1F]/35 text-[#FF7E42]">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-xl font-bold text-white">Something went wrong</h1>
            <p className="text-sm text-[#9CA3B4] leading-relaxed">
              This screen ran into an unexpected error. Try reloading the page or returning home.
            </p>
          </div>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#FF5F1F] px-4 text-sm font-semibold text-white hover:bg-[#FF7E42] transition-colors"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reload Page
            </button>
            <a
              href="/"
              onClick={this.handleReset}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#1A1D26] border border-white/10 px-4 text-sm font-medium text-white hover:bg-[#252A38] transition-colors"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              Go Home
            </a>
          </div>
        </div>
      </div>
    );
  }
}
