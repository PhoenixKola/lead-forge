import { Component, type ErrorInfo, type ReactNode } from 'react';
import { LoadError } from './layout.tsx';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  override render() {
    const { error } = this.state;
    return error ? (
      <LoadError error={error} retry={() => this.setState({ error: null })} />
    ) : (
      this.props.children
    );
  }
}
