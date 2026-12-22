import { lazy, Suspense, useCallback, useState } from 'react';
import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { BannerProvider } from './components/Banner';
import { IconFitness, IconLeague, IconMatchup, IconProfile, IconToday, Logo } from './components/icons';
import { PullToRefresh } from './components/PullToRefresh';
import { useApp } from './data/AppContext';
import { DemoProvider } from './data/DemoProvider';
import { firebaseConfigured, fitbitConfigured, stravaConfigured } from './data/config';
import { captureStravaCallback } from './data/stravaCtx';
import { captureFitnessReturns } from './data/fitbitCtx';
import { AppleHealthImport } from './data/AppleHealthImport';
import { LeagueStep, Onboarding } from './screens/Onboarding';
import { SeasonRules } from './screens/SeasonRules';
import { SignIn } from './screens/SignIn';
import { Today } from './screens/Today';

// Firebase is only loaded when it's used (the demo never needs it).
const FirebaseProvider = lazy(() => import('./data/FirebaseProvider').then((m) => ({ default: m.FirebaseProvider })));
const Matchup = lazy(() => import('./screens/Matchup').then((m) => ({ default: m.Matchup })));
const League = lazy(() => import('./screens/League').then((m) => ({ default: m.League })));
const Profile = lazy(() => import('./screens/Profile').then((m) => ({ default: m.Profile })));
const Chat = lazy(() => import('./screens/Chat').then((m) => ({ default: m.Chat })));
const StravaProvider = lazy(() => import('./data/StravaProvider').then((m) => ({ default: m.StravaProvider })));
const FitbitProvider = lazy(() => import('./data/FitbitProvider').then((m) => ({ default: m.FitbitProvider })));
const Fitness = lazy(() => import('./screens/Fitness').then((m) => ({ default: m.Fitness })));

export function Splash() {
  return (
    <div className="splash">
      <Logo size={64} />
    </div>
  );
}

const DEMO_KEY = 'lockedin-demo';

export default function App() {
  const [demo, setDemo] = useState(() => {
    captureStravaCallback();
    captureFitnessReturns();
    if (new URLSearchParams(window.location.search).has('demo')) sessionStorage.setItem(DEMO_KEY, '1');
    return sessionStorage.getItem(DEMO_KEY) === '1';
  });
  const enterDemo = useCallback(() => {
    sessionStorage.setItem(DEMO_KEY, '1');
    setDemo(true);
  }, []);
  const exitDemo = useCallback(() => {
    sessionStorage.removeItem(DEMO_KEY);
    window.history.replaceState(null, '', '/');
    setDemo(false);
  }, []);

  return (
    <BannerProvider>
      <BrowserRouter>
        <Suspense fallback={<Splash />}>
          {demo ? (
            <DemoProvider onExit={exitDemo}>
              <Shell onDemo={enterDemo} />
            </DemoProvider>
          ) : firebaseConfigured ? (
            <FirebaseProvider>
              <Shell onDemo={enterDemo} />
            </FirebaseProvider>
          ) : (
            <SignIn onDemo={enterDemo} />
          )}
        </Suspense>
      </BrowserRouter>
    </BannerProvider>
  );
}

function Shell({ onDemo }: { onDemo: () => void }) {
  const { state, actions } = useApp();
  const [skipLeague, setSkipLeague] = useState(false);

  if (state.booting) return <Splash />;
  if (!state.authUser) return <SignIn onDemo={onDemo} onSignIn={() => actions.signIn()} />;
  if (state.profile === undefined) return <Splash />;
  if (state.profile === null) return <Onboarding />;
  if (!skipLeague && (state.leagueLost || !state.profile.leagueId)) {
    return (
      <LeagueStep
        onSkip={() => {
          if (state.leagueLost) actions.clearLostLeague();
          setSkipLeague(true);
        }}
      />
    );
  }

  const screens = (
    <Routes>
      <Route path="/chat" element={<Chat />} />
      <Route
        path="*"
        element={
          <>
            <Routes>
              <Route path="/" element={<Today />} />
              <Route path="/matchup" element={<Matchup />} />
              <Route path="/league" element={<League />} />
              <Route path="/fitness" element={<Fitness />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            <BottomNav />
            <SeasonRules />
            <PullToRefresh />
          </>
        }
      />
    </Routes>
  );
  let body = (
    <>
      <AppleHealthImport />
      {screens}
    </>
  );
  if (state.mode === 'firebase' && fitbitConfigured) body = <FitbitProvider>{body}</FitbitProvider>;
  if (state.mode === 'firebase' && stravaConfigured) body = <StravaProvider>{body}</StravaProvider>;
  return body;
}

function BottomNav() {
  const tabs = [
    { to: '/', label: 'Today', Icon: IconToday },
    { to: '/matchup', label: 'Matchup', Icon: IconMatchup },
    { to: '/league', label: 'League', Icon: IconLeague },
    { to: '/fitness', label: 'Fitness', Icon: IconFitness },
    { to: '/profile', label: 'Profile', Icon: IconProfile },
  ];
  return (
    <nav className="nav" aria-label="Main">
      <div className="nav-inner">
        {tabs.map(({ to, label, Icon }) => (
          <NavLink key={to} to={to} end className={({ isActive }) => (isActive ? 'active' : '')}>
            <Icon size={24} />
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
