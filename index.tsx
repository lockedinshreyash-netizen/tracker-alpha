import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { landingWillShow } from './landing/gate';
import { setLandingClock } from './landing/clock';
import { installScrollCalm } from './ui/scrollCalm';
import { installStaleDeployReload } from './ui/staleDeploy';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const params = new URLSearchParams(location.search);

// Glass and endless animations hold still while the page scrolls (ui/scrollCalm.ts).
installScrollCalm();
// A tab older than the latest deploy reloads onto it when a lazy screen's code is gone (ui/staleDeploy.ts).
installStaleDeployReload();

/* DEV: `?notesglass=<look>` tries a glass behind Notes in the real app, for this tab (notes/glass/looks.ts). */
if (import.meta.env.DEV && params.get('notesglass') && params.get('notesglass') !== 'debug') {
  try { sessionStorage.setItem('dev_notesglass', params.get('notesglass')!); } catch { /* blocked */ }
}

/* Dev-only contact sheet for the share cards (`?share=debug`). Lazily imported
   so it never reaches a production bundle, and checked before App mounts so the
   harness is not sitting behind the landing page and the onboarding tour. */
if (import.meta.env.DEV && params.get('share') === 'debug') {
  import('./share/DebugCards').then(({ default: DebugCards }) => ReactDOM.createRoot(rootElement).render(<DebugCards />));
} else if (import.meta.env.DEV && params.get('cbt') === 'debug') {
  // The CBT exam, review and error test on a fixture bank, no database.
  import('./cbt/DebugCbt').then(({ default: DebugCbt }) => ReactDOM.createRoot(rootElement).render(<DebugCbt />));
} else if (import.meta.env.DEV && params.get('assistant') === 'debug') {
  // Ask Alpha on made-up students with canned answers, no key and no network.
  import('./assistant/DebugAssistant').then(({ default: DebugAssistant }) => ReactDOM.createRoot(rootElement).render(<DebugAssistant />));
} else if (import.meta.env.DEV && params.get('decks') === 'debug') {
  // Alpha Decks' review, editor and import preview on fixture cards, no database.
  import('./decks/DebugDecks').then(({ default: DebugDecks }) => ReactDOM.createRoot(rootElement).render(<DebugDecks />));
} else if (import.meta.env.DEV && params.get('store') === 'debug') {
  // The Alpha Store: kits, sheets, packs, the openings, the reader and the console, on fixtures.
  import('./store/DebugStore').then(({ default: DebugStore }) => ReactDOM.createRoot(rootElement).render(<DebugStore />));
} else if (import.meta.env.DEV && params.get('sfx') === 'debug') {
  // Every sound effect through the real player, for tuning levels.
  import('./sound/DebugSounds').then(({ default: DebugSounds }) => ReactDOM.createRoot(rootElement).render(<DebugSounds />));
} else if (import.meta.env.DEV && params.get('keep') === 'debug') {
  // Every way Alpha keeps itself close: the keep step per platform, the nudge step and plan.
  import('./install/DebugKeep').then(({ default: DebugKeep }) => ReactDOM.createRoot(rootElement).render(<DebugKeep />));
} else if (import.meta.env.DEV && params.get('analytics') === 'debug') {
  // The console's Analytics section in every state, on fixtures, no database.
  import('./analytics/DebugAnalytics').then(({ default: DebugAnalytics }) => ReactDOM.createRoot(rootElement).render(<DebugAnalytics />));
} else if (import.meta.env.DEV && params.get('book') === 'debug') {
  // The reader's design board: every state on phone and laptop, on fixtures, nothing written.
  import('./reader/DebugReader').then(({ default: DebugReader }) => ReactDOM.createRoot(rootElement).render(<DebugReader />));
} else if (import.meta.env.DEV && params.get('chat') === 'debug') {
  // The shared chat bubble's gestures and menu on a fixture thread, no database.
  import('./chat/DebugChat').then(({ default: DebugChat }) => ReactDOM.createRoot(rootElement).render(<DebugChat />));
} else if (import.meta.env.DEV && params.get('support') === 'debug') {
  // Founder notes end to end: the Support page beside Console → Notes, on in-memory RPCs.
  import('./support/DebugSupport').then(({ default: DebugSupport }) => ReactDOM.createRoot(rootElement).render(<DebugSupport />));
} else if (import.meta.env.DEV && params.get('access') === 'debug') {
  // Invite-only: every Gate state, the member card and Console → Access, on in-memory RPCs.
  import('./access/DebugAccess').then(({ default: DebugAccess }) => ReactDOM.createRoot(rootElement).render(<DebugAccess />));
} else if (import.meta.env.DEV && params.get('learn') === 'sync') {
  // Two devices side by side: the shelf syncing and a PDF crossing, no database.
  import('./learn/DebugSync').then(({ default: DebugSync }) => ReactDOM.createRoot(rootElement).render(<DebugSync />));
} else if (import.meta.env.DEV && params.get('learn') === 'debug') {
  // Alpha Video on its own: the YouTube player, its controls and keys, every error, the link reader.
  import('./video/DebugVideo').then(({ default: DebugVideo }) => ReactDOM.createRoot(rootElement).render(<DebugVideo />));
} else if (import.meta.env.DEV && params.get('glass') === 'debug') {
  // The day-30 wallpapers full screen under a mock page, either theme (Glass first).
  import('./rewards/DebugGlass').then(({ default: DebugGlass }) => ReactDOM.createRoot(rootElement).render(<DebugGlass />));
} else if (import.meta.env.DEV && params.get('notesglass') === 'debug') {
  // Notes on glass: every look over a campus, in the real workspace, with live controls.
  import('./notes/glass/DebugNotesGlass').then(({ default: DebugNotesGlass }) => ReactDOM.createRoot(rootElement).render(<DebugNotesGlass />));
} else if (import.meta.env.DEV && params.get('campus') === 'debug') {
  // Dream Campus Collection: every campus drawing as a plate, either theme.
  import('./campus/DebugCampus').then(({ default: DebugCampus }) => ReactDOM.createRoot(rootElement).render(<DebugCampus />));
} else if (import.meta.env.DEV && params.get('festive') === 'debug') {
  // Every festive theme in real device-width frames, with working fireworks.
  import('./festive/DebugFestive').then(({ default: DebugFestive }) => ReactDOM.createRoot(rootElement).render(<DebugFestive />));
} else {
  const app = (
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
  /* The production build ships the landing page pre-rendered inside #root
     (scripts/prerenderLanding.ts). A visitor who will see it gets it hydrated
     in place — same nodes, so nothing flashes and the CSS entrance does not
     replay — starting from the build's clock so the first render matches.
     Anyone else (returning, signed in, invited) never saw it: index.html's
     inline script hid it before first paint, and it is cleared here. */
  const built = rootElement.dataset.lpBuilt;
  if (built && landingWillShow()) {
    setLandingClock(Number(built));
    ReactDOM.hydrateRoot(rootElement, app);
  } else {
    if (built) rootElement.replaceChildren();
    // The class only existed to hide the static copy. If App later decides to
    // show the landing after all (a stored session that turned out expired),
    // its own render must be visible.
    document.documentElement.classList.remove('lp-skip');
    ReactDOM.createRoot(rootElement).render(app);
  }
}
