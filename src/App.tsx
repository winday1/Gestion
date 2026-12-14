/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { ActivateAccountPage } from './components/ActivateAccountPage.tsx';
import { PublicPortal } from './components/PublicPortal.tsx';
import { WorkspaceShell } from './components/WorkspaceShell.tsx';
import { apiFetch, setSessionToken } from './lib/api.ts';
import { clearSupabaseClientSession, setSupabaseClientSession } from './lib/supabaseClient.ts';
import type { SupabaseSessionTokens, UserProfile } from './shared/types.ts';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [loginPrefillEmail, setLoginPrefillEmail] = useState<string | null>(null);
  const [justActivated, setJustActivated] = useState(false);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToActivate = (token?: string) => {
    const targetUrl = token ? `/activate?token=${encodeURIComponent(token)}` : '/activate';
    window.history.pushState({}, '', targetUrl);
    setPathname('/activate');
  };

  const navigateToLogin = (email?: string, activated?: boolean) => {
    const qs = new URLSearchParams();
    if (activated) qs.set('activated', '1');
    if (email) qs.set('email', email);
    const targetUrl = qs.toString() ? `/?${qs.toString()}` : '/';
    window.history.pushState({}, '', targetUrl);
    setLoginPrefillEmail(email || null);
    setJustActivated(Boolean(activated));
    setPathname('/');
  };

  const navigateHome = () => {
    window.history.pushState({}, '', '/');
    setLoginPrefillEmail(null);
    setJustActivated(false);
    setPathname('/');
  };

  const handleAuthenticated = (
    token: string,
    authenticatedUser: UserProfile,
    supabaseSession?: SupabaseSessionTokens
  ) => {
    setSessionToken(token);
    void setSupabaseClientSession(supabaseSession);
    setUser(authenticatedUser);
    if (window.location.pathname !== '/') {
      window.history.replaceState({}, '', '/');
      setPathname('/');
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore if session already expired
    }
    void clearSupabaseClientSession();
    setSessionToken(null);
    setUser(null);
  };

  if (!user && pathname === '/activate') {
    const params = new URLSearchParams(window.location.search);
    return (
      <ActivateAccountPage
        initialToken={params.get('token') || ''}
        onGoToLogin={navigateToLogin}
        onBackHome={navigateHome}
      />
    );
  }

  if (!user) {
    return (
      <PublicPortal
        onAuthenticated={handleAuthenticated}
        onGoToActivate={navigateToActivate}
        prefillEmail={loginPrefillEmail}
        justActivated={justActivated}
      />
    );
  }

  return <WorkspaceShell user={user} onUserChange={setUser} onLogout={handleLogout} />;
}
