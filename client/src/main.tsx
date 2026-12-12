import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';

// 022 — `/p/<token>` is a client's proposal page: it loads that page only,
// never the planner (store, worker, canvas, 3D). Both sides are lazy so
// neither carries the other. No router: this is the app's one other route.
const App = lazy(() => import('./App.tsx'));
const PublicProposal = lazy(() => import('./components/Proposal/PublicProposal'));
const proposal = window.location.pathname.match(/^\/p\/([^/]*)\/?$/);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Suspense fallback={null}>{proposal ? <PublicProposal token={proposal[1]} /> : <App />}</Suspense>
  </React.StrictMode>
);
