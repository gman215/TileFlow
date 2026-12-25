import React, { Suspense, lazy, useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';

declare global {
  interface Window {
    /** 036 — index.html's own "Loading…" and "could not start" */
    __boot?: { done: () => void; fail: (words?: string) => void };
  }
}

// 022 — `/p/<token>` is a client's proposal page: it loads that page only,
// never the planner (store, worker, canvas, 3D). Both sides are lazy so
// neither carries the other. No router: this is the app's one other route.
const App = lazy(() => import('./App.tsx'));
const PublicProposal = lazy(() => import('./components/Proposal/PublicProposal'));
const proposal = window.location.pathname.match(/^\/p\/([^/]*)\/?$/);

/** 036 — beside the page inside Suspense, so its effect runs when the page is really there. */
function Started() {
  useEffect(() => window.__boot?.done(), []);
  return null;
}

/**
 * 036 R3 — the last boundary: the page's own file did not load, or nothing inside
 * caught an error. For both routes, so it says nothing of the planner (which has
 * its own, `Shell/AppBoundary`).
 */
class LastBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    window.__boot?.fail(document.getElementById('boot')?.hidden ? 'Something went wrong and this page stopped. Press Reload to open it again.' : undefined);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LastBoundary>
      <Suspense fallback={null}>
        {proposal ? <PublicProposal token={proposal[1]} /> : <App />}
        <Started />
      </Suspense>
    </LastBoundary>
  </React.StrictMode>
);
