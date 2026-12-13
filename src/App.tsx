/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { PublicPortal } from './components/PublicPortal.tsx';
import { WorkspaceShell } from './components/WorkspaceShell.tsx';
import { apiFetch, setSessionToken } from './lib/api.ts';
import type { UserProfile } from './shared/types.ts';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);

  const handleAuthenticated = (token: string, authenticatedUser: UserProfile) => {
    setSessionToken(token);
    setUser(authenticatedUser);
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore if session already expired
    }
    setSessionToken(null);
    setUser(null);
  };

  if (!user) {
    return <PublicPortal onAuthenticated={handleAuthenticated} />;
  }

  return <WorkspaceShell user={user} onUserChange={setUser} onLogout={handleLogout} />;
}
