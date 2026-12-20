// If a page hits an unexpected error, show a friendly message instead of a blank screen.
import { Component } from 'react';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error) {
    console.error('Page error:', error);
  }
  componentDidUpdate(prev) {
    // moving to another page clears the error
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="container empty" style={{ padding: '80px 20px' }}>
        <h2>Something went wrong on this page</h2>
        <p className="muted">Please reload. If it keeps happening, message us on WhatsApp — your cart is saved.</p>
        <div className="row" style={{ gap: 10, justifyContent: 'center', marginTop: 12 }}>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button>
          <a className="btn btn-outline" href="/">Go to home page</a>
        </div>
        <p className="tiny muted" style={{ marginTop: 18 }}>{String(this.state.error?.message || '')}</p>
      </div>
    );
  }
}
