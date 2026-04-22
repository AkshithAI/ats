import { Component } from 'react';

/**
 * React Error Boundary — catches rendering errors and displays a recovery UI
 * instead of a blank white screen. Wraps the entire app at the top level.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary] Caught:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    window.location.hash = '#/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', minHeight: '100vh', padding: '2rem',
          fontFamily: 'Inter, system-ui, sans-serif', textAlign: 'center',
          background: 'var(--bg-primary, #0a0f1e)', color: 'var(--text-primary, #e2e8f0)',
        }}>
          <h1 style={{ fontSize: '1.5rem', marginBottom: '0.75rem' }}>Something went wrong</h1>
          <p style={{ color: 'var(--text-muted, #94a3b8)', marginBottom: '1.5rem', maxWidth: '400px' }}>
            An unexpected error occurred. Please try refreshing or going back to the home page.
          </p>
          <button
            onClick={this.handleReset}
            style={{
              padding: '0.5rem 1.5rem', borderRadius: '8px', border: 'none',
              background: 'var(--accent-primary, #6366f1)', color: 'white',
              cursor: 'pointer', fontSize: '0.875rem', fontWeight: 600,
            }}
          >
            Go Home
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
