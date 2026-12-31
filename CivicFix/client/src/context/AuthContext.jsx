import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useLanguage } from './LanguageContext';
import api from '../services/api';

const AuthContext = createContext(null);
const tokenKey = 'civicfix_token';
const token = () => localStorage.getItem(tokenKey);
export function AuthProvider({ children }) {
  const { lang, changeLanguage } = useLanguage();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(token()));
  const [sessionError, setSessionError] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toasts, setToasts] = useState([]);
  const [revision, setRevision] = useState(0);
  const dismissToast = useCallback(id => setToasts(prev => prev.filter(t => t.id !== id)), []);
  const addToast = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev.slice(-2), { id, message, type }]);
    setTimeout(() => dismissToast(id), 4500);
  }, [dismissToast]);

  const clear = useCallback(() => {
    localStorage.removeItem(tokenKey);
    localStorage.removeItem('civicfix_user');
    setUser(null);
    setNotifications([]);
    setToasts([]);
    setUnreadCount(0);
    setSessionError(false);
    setLoading(false);
  }, []);
  const refreshMe = useCallback(async () => {
    const previous = token();
    if (!previous) { clear(); return; }
    try {
      const { data } = await api.get('/auth/me', { timeout: 60000 });
      if (previous === token()) {
        setUser(data.user);
        setSessionError(false);
      }
    } catch (error) {
      if (previous !== token()) return;
      if ([401, 403].includes(error.response?.status)) clear();
      else setSessionError(true);
    } finally {
      if (previous === token()) setLoading(false);
    }
  }, [clear]);
  function retrySession() {
    setSessionError(false);
    setLoading(true);
    refreshMe();
  }
  useEffect(() => {
    localStorage.removeItem('civicfix_user');
    refreshMe();
    const sync = e => { if (!e.key || e.key === tokenKey) { setLoading(true); setUser(null); setNotifications([]); refreshMe(); } };
    window.addEventListener('storage', sync);
    window.addEventListener('civicfix:expired', clear);
    return () => { window.removeEventListener('storage', sync); window.removeEventListener('civicfix:expired', clear); };
  }, [refreshMe, clear]);

  const fetchNotifications = useCallback(async () => {
    const previous = token();
    if (!previous) return;
    try {
      const { data } = await api.get('/notifications', { params: { lang } });
      if (token() !== previous) return;
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch { /* API interceptor handles expired sessions. */ }
  }, [lang]);

  useEffect(() => {
    if (!user?.id || !token() || user.mustChangePassword) return;
    const apiOrigin = new URL(api.defaults.baseURL || '/api', window.location.origin).origin;
    fetchNotifications();
    let current = true;
    let socket;
    let reconnected = false;
    // The real-time client is only used by a signed-in workspace.
    import('socket.io-client').then(({ io }) => {
      if (!current || !token()) return;
      socket = io(import.meta.env.VITE_SOCKET_URL || apiOrigin, { auth: { token: token() } });
      socket.on('connect', () => {
        if (reconnected) fetchNotifications();
        reconnected = true;
      });
      socket.on('notification:new', n => {
        fetchNotifications();
        setRevision(v => v + 1);
        if (user.role !== 'admin') addToast(n.localized?.[lang]?.title || n.title);
      });
      socket.on('complaint:created', () => setRevision(v => v + 1));
      socket.on('complaint:updated', () => setRevision(v => v + 1));
      socket.on('complaint:emergency', () => setRevision(v => v + 1));
      socket.on('admin:activity', () => setRevision(v => v + 1));
      socket.on('disconnect', reason => { if (reason === 'io server disconnect') refreshMe(); });
      socket.on('connect_error', err => { if (err.message === 'Sign in required.') refreshMe(); });
    }).catch(() => { /* Notification polling remains available on a poor connection. */ });
    const interval = setInterval(() => { if (!document.hidden) fetchNotifications(); }, 45000);
    window.addEventListener('focus', fetchNotifications);
    return () => { current = false; clearInterval(interval); window.removeEventListener('focus', fetchNotifications); socket?.disconnect(); };
  }, [user?.id, user?.role, user?.mustChangePassword, fetchNotifications, refreshMe, addToast, lang]);

  function accept(data) {
    localStorage.setItem(tokenKey, data.token);
    if (!localStorage.getItem('civicfix_lang')) changeLanguage(data.user.preferredLanguage || 'en');
    setSessionError(false);
    setUser(data.user);
    return data.user;
  }
  const login = async (email, password, role = 'citizen') => accept((await api.post('/auth/login/' + role, { email, password })).data);
  const loginWithGoogle = async (credential, signal) => {
    const { data } = await api.post('/auth/google', { credential, preferredLanguage: lang }, { signal, timeout: 75000 });
    if (!signal?.aborted) return accept(data);
  };
  const register = async payload => accept((await api.post('/auth/register', payload)).data);
  const changePassword = async (currentPassword, newPassword) =>
    accept((await api.post('/auth/change-password', { currentPassword, newPassword })).data);
  const logout = async () => {
    try { await api.post('/auth/logout', {}, { timeout: 4000 }); } catch { /* Always clear this device. */ }
    clear();
  };
  const markNotificationRead = async id => { await api.patch('/notifications/' + id + '/read'); await fetchNotifications(); };
  const markAllRead = async () => { await api.post('/notifications/read-all'); await fetchNotifications(); };
  return <AuthContext.Provider value={{ user, loading, sessionError, retrySession, login, loginWithGoogle, register, changePassword, logout, refreshMe, notifications, unreadCount,
      fetchNotifications, markNotificationRead, markAllRead, toasts, addToast, dismissToast, revision }}>
    {children}
  </AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);
