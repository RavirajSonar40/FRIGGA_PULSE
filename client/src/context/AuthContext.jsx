import { createContext, useEffect, useState } from 'react';
import { authService } from '../services/auth.service.js';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    authService.me(controller.signal)
      .then(user => { if (!controller.signal.aborted) setUser(user); })
      .catch(() => { if (!controller.signal.aborted) setUser(null); })
      .finally(() => { if (!controller.signal.aborted) setInitializing(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const expire = () => setUser(null);
    window.addEventListener('pulse:session-expired', expire);
    return () => window.removeEventListener('pulse:session-expired', expire);
  }, []);

  async function login(data) {
    const user = await authService.login(data);
    setUser(user);
  }

  async function register(data) {
    const user = await authService.register(data);
    setUser(user);
  }

  async function logout() {
    await authService.logout();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, initializing, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
