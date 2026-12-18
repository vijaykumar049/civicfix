import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Bell, X, CheckCheck, LogOut, Menu, UserRound, Moon, Sun, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { Brand, LanguageSwitch } from './Brand';
import CivicBotWidget from './CivicBotWidget';

export default function Layout({ children }) {
  const { t } = useLanguage();
  const { user, logout, notifications, unreadCount, markAllRead, markNotificationRead, addToast, toasts, dismissToast } = useAuth();
  const { dark, toggleTheme } = useTheme();
  const [panel, setPanel] = useState('');
  const [busy, setBusy] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const role = user.role;
  const home = role === 'citizen' ? '/dashboard' : '/' + role;
  const links = [[home,'navDashboard'], ...(role === 'citizen' ? [['/report','navReport']] : []),
    ...(role === 'admin' ? [['/admin/verification-queue','portalVerification']] : []),
    ['/map','navMap'], ['/track','navTrack'], ['/community','navCommunity'], ['/transparency','navTransparency']];
  const open = name => setPanel(old => old === name ? '' : name);
  useEffect(() => { setPanel(''); }, [pathname]);
  useEffect(() => {
    function close(e) { if (e.key === 'Escape' || (e.type === 'click' && !e.composedPath().some(node => node.classList?.contains('nav-shell')))) setPanel(''); }
    window.addEventListener('keydown', close); window.addEventListener('click', close);
    return () => { window.removeEventListener('keydown', close); window.removeEventListener('click', close); };
  }, []);
  async function signOut() {
    setBusy(true);
    await logout();
    navigate('/login', { replace: true });
  }
  const nav = links.map(([path,key]) => <NavLink end={path === home} key={path} to={path} onClick={() => setPanel('')}>{t(key)}</NavLink>);
  const profile = <><Link to="/profile"><UserRound size={17}/>{t('profile')}</Link>
    <button onClick={toggleTheme}>{dark ? <Sun size={17}/> : <Moon size={17}/>}{dark ? t('lightMode') : t('darkMode')}</button>
    <button onClick={signOut} disabled={busy}><LogOut size={17}/>{t('signOut')}</button></>;
  return <>
    <header className="nav-shell"><div className="nav-row">
      <Link to={home}><Brand /></Link>
      <nav>{nav}</nav>
      <div className="nav-tools">
        <LanguageSwitch />
        <button className="icon-btn" aria-label={t('notifications')} aria-expanded={panel === 'notices'} onClick={() => open('notices')}><Bell size={20}/>{unreadCount > 0 && <b>{Math.min(99,unreadCount)}</b>}</button>
        <button className="avatar" aria-label={t('profile')} onClick={() => open('user')}>{user.name.slice(0,1).toUpperCase()}</button>
        <button className="icon-btn menu-btn" aria-label={t('menu')} onClick={() => open('menu')}>{panel === 'menu' ? <X size={20}/> : <Menu size={20}/>}</button>
      </div>
      {['user','menu'].includes(panel) && <div className="nav-pop menu-list"><strong className="truncate">{user.name}</strong>{panel === 'menu' && nav}{profile}</div>}
      {panel === 'notices' && <div className="nav-pop notices">
        <div className="flex justify-between items-center gap-3"><strong>{t('notifications')}</strong>
          <button className="link" onClick={() => markAllRead().catch(() => addToast(t('unavailable'),'error'))}><CheckCheck size={16}/>{t('markAllRead')}</button></div>
        {!notifications.length && <p className="muted">{t('noNotifications')}</p>}
        {notifications.map(n => <button key={n._id} className={n.isRead ? '' : 'unread'} onClick={async () => {
          try { if(!n.isRead) await markNotificationRead(n._id); } catch { addToast(t('unavailable'), 'error'); }
          if(n.complaintCode) { setPanel(''); navigate('/track/' + encodeURIComponent(n.complaintCode)); }
        }}><strong>{n.title}</strong><span>{n.message}</span><small>{new Date(n.createdAt).toLocaleString()}</small></button>)}
      </div>}
    </div></header>
    <main className="app-content">{children}</main>
    <div className="toasts" aria-live="polite">{toasts.map(toast => <button key={toast.id} className={'notice ' + toast.type} onClick={() => dismissToast(toast.id)}>
      {toast.type === 'error' ? <AlertTriangle size={18}/> : <CheckCircle2 size={18}/>}<span>{toast.message}</span><X size={16}/>
    </button>)}</div>
    {role === 'citizen' && !['/report','/track'].includes(pathname) && <CivicBotWidget />}
  </>;
}
