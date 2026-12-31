import React, { useEffect, useState, useRef } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Search, Home, Map, Plus, Users, ScanLine, Bell, X, CheckCheck, LogOut, Menu, UserRound, Moon,
  Sun, CheckCircle2, AlertTriangle, LayoutGrid, BarChart3, ShieldCheck, ChevronDown, SquarePen,
  CircleHelp, ArrowLeftToLine, ArrowRightToLine, BellOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { Brand, LanguageSwitch } from './Brand';
import QuickSearch from './QuickSearch';
import CivicBotWidget from './CivicBotWidget';
import PortalGuide from './PortalGuide';
import '../styles/workspace.css';
import '../styles/navigation.css';
import '../styles/staff.css';

const icons = { navDashboard:LayoutGrid, navReport:SquarePen, navMap:Map, navCommunity:Users,
  navTrack:ScanLine, navTransparency:BarChart3, portalVerification:ShieldCheck };
const portal = { citizen:'portalCitizen', officer:'portalOfficer', admin:'portalAdmin', worker:'portalWorker' };
const dock = [
  ['/dashboard','homeShort',Home], ['/map','mapShort',Map], ['/report','reportShort',Plus],
  ['/track','trackShort',ScanLine], ['/community','peopleShort',Users],
];

export default function Layout({ children }) {
  const { t } = useLanguage();
  const { user, logout, notifications, unreadCount, markAllRead, markNotificationRead, addToast, toasts, dismissToast } = useAuth();
  const { dark, toggleTheme } = useTheme();
  const [panel, setPanel] = useState('');
  const [compact, setCompact] = useState(() => localStorage.getItem('civicfix_nav') === 'compact');
  const popup = useRef(null);
  function resizeNav() {
    localStorage.setItem('civicfix_nav', compact ? 'full' : 'compact');
    setCompact(!compact);
  }
  const [busy, setBusy] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const role = user.role;
  const home = role === 'citizen' ? '/dashboard' : '/' + role;
  const links = [[home,'navDashboard'], ...(role === 'citizen' ? [['/report','navReport']] : []),
    ...(role === 'admin' ? [['/admin/verification-queue','portalVerification']] : []),
    ['/map','navMap'], ['/track','navTrack'], ['/community','navCommunity'], ['/transparency','navTransparency']];
  const mobileLinks = role === 'citizen' ? dock : [
    [home, 'homeShort', Home],
    ...(role === 'admin' ? [['/admin/verification-queue','reviewShort',ShieldCheck]] : []),
    ['/map','mapShort',Map], ['/track','trackShort',ScanLine], ['/profile','profileShort',UserRound],
  ];
  const open = name => setPanel(old => old === name ? '' : name);
  useEffect(() => { setPanel(''); }, [pathname]);
  useEffect(() => {
    if (popup.current) popup.current.focus({preventScroll:true});
  }, [panel]);
  useEffect(() => {
    function close(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPanel(current => current === 'find' ? '' : 'find');
        return;
      }
      if (e.key === 'Escape' && popup.current) {
        document.querySelector('.nav-tools [aria-expanded="true"]')?.focus();
        setPanel('');
      } else if (e.type === 'click' && !e.composedPath().some(node =>
        node.classList?.contains('nav-shell') || node.classList?.contains('quick-dialog') || node.classList?.contains('portal-guide'))) setPanel('');
    }
    window.addEventListener('keydown', close); window.addEventListener('click', close);
    return () => { window.removeEventListener('keydown', close); window.removeEventListener('click', close); };
  }, []);
  async function signOut() {
    setBusy(true);
    await logout();
    navigate('/login', { replace: true });
  }
  const nav = links.map(([path,key]) => {
    const Icon = icons[key];
    return <NavLink end={path === home} key={path} to={path} title={t(key)} aria-label={t(key)} onClick={() => setPanel('')}>
      <Icon size={19} aria-hidden="true"/><span>{t(key)}</span>
    </NavLink>;
  });
  const help = <button type="button" title={t('helpCentre')} aria-label={t('helpCentre')} onClick={() => open('help')}>
    <CircleHelp size={19} aria-hidden="true"/><span>{t('helpCentre')}</span>
  </button>;
  const profile = <>{help}<Link to="/profile"><UserRound size={17}/>{t('profile')}</Link>
    <button onClick={toggleTheme}>{dark ? <Sun size={17}/> : <Moon size={17}/>}{dark ? t('lightMode') : t('darkMode')}</button>
    <button onClick={signOut} disabled={busy}><LogOut size={17}/>{t('signOut')}</button></>;
  return <div className={'workspace' + (compact ? ' is-compact' : '')}>
    <a className="skip-main" href="#workspace-main">{t('skipMain')}</a>
    <header className="nav-shell"><div className="nav-row">
      <div className="workspace-rail">
        <Link to={home} className="rail-logo" aria-label="CivicFix"><Brand /></Link>
        <nav aria-label={t('menu')}>
          <div className="nav-label">{t(portal[role])}</div>
          {nav}
          <div className="nav-rule"/>
          <NavLink to="/profile" title={t('profile')} aria-label={t('profile')}><UserRound size={19}/><span>{t('profile')}</span></NavLink>
          {help}
        </nav>
        <div className="rail-art" aria-hidden="true"/>
        <button className="rail-resize" onClick={resizeNav} title={t(compact ? 'expandMenu' : 'compactMenu')}
          aria-label={t(compact ? 'expandMenu' : 'compactMenu')} aria-expanded={!compact}>
          {compact ? <ArrowRightToLine size={17}/> : <ArrowLeftToLine size={17}/>}{!compact && t('compactMenu')}
        </button>
      </div>
      <Link to={home} className="mobile-logo"><Brand /></Link>
      <div className="nav-tools">
        <button className="icon-btn find-trigger" aria-label={t('quickFind')} aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k"
          title={t('quickFind') + ' (Ctrl / ⌘ K)'} onClick={() => open('find')}><Search size={19}/><span>{t('jumpSearch')}</span><kbd>{navigator.platform?.includes('Mac') ? '⌘' : 'Ctrl'} K</kbd></button>
        <button className="icon-btn theme-toggle" title={t(dark ? 'lightMode' : 'darkMode')}
          aria-label={t(dark ? 'lightMode' : 'darkMode')} onClick={toggleTheme}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button>
        <LanguageSwitch />
        {role === 'citizen' && pathname !== '/report' && !pathname.startsWith('/track') && <CivicBotWidget />}
        <button className="icon-btn" aria-label={t('notifications')} aria-expanded={panel === 'notices'} onClick={() => open('notices')}><Bell size={20}/>{unreadCount > 0 && <b>{Math.min(99,unreadCount)}</b>}</button>
        <button className="avatar" aria-expanded={panel === 'user'} aria-label={t('profile')} onClick={() => open('user')}>
          <span>{user.name.slice(0,1).toUpperCase()}</span>
          <span className="account-name"><strong>{user.name}</strong><small>{t(portal[role])}</small></span>
          <ChevronDown size={15}/></button>
        <button className="icon-btn menu-btn" aria-expanded={panel === 'menu'} aria-label={t('menu')} onClick={() => open('menu')}>{panel === 'menu' ? <X size={20}/> : <Menu size={20}/>}</button>
      </div>
      {['user','menu'].includes(panel) && <div ref={popup} tabIndex={-1} className="nav-pop menu-list">
        <strong className="truncate">{user.name}<small>{t(portal[role])}</small></strong>{panel === 'menu' && <>
        <button className="menu-find" onClick={() => open('find')}><Search size={17}/>{t('quickFind')}</button>{nav}
      </>}{profile}</div>}
      {panel === 'notices' && <div ref={popup} tabIndex={-1} className="nav-pop notices">
        <div className="flex justify-between items-center gap-3"><strong>{t('notifications')}</strong>
          {!!unreadCount && <button className="link" onClick={() => markAllRead().catch(() => addToast(t('unavailable'),'error'))}><CheckCheck size={16}/>{t('markAllRead')}</button>}</div>
        {!notifications.length && <p className="muted empty-alerts"><BellOff size={22} />{t('noNotifications')}</p>}
        {notifications.map(n => <button key={n._id} className={n.isRead ? '' : 'unread'} onClick={async () => {
          try { if(!n.isRead) await markNotificationRead(n._id); } catch { addToast(t('unavailable'), 'error'); }
          if(n.complaintCode) { setPanel(''); navigate('/track/' + encodeURIComponent(n.complaintCode)); }
        }}><strong>{n.title}</strong><span>{n.message}</span><small>{new Date(n.createdAt).toLocaleString()}</small></button>)}
      </div>}
    </div></header>
    {panel === 'help' && <PortalGuide panel="help" show={setPanel}/>}
    {panel === 'find' && <QuickSearch links={links} citizen={role === 'citizen'} onClose={() => setPanel('')} />}
    <main id="workspace-main" tabIndex={-1} className={'app-content ' + role + '-content'}>{children}</main>
    <nav className="mobile-dock" aria-label={t('quickActions')}>
      {mobileLinks.map(([path, key, Icon]) => <NavLink key={path} end={path === home} to={path} onClick={() => setPanel('')}>
        <span><Icon size={21} aria-hidden="true"/></span>{t(key)}
      </NavLink>)}
    </nav>
    <div className="toasts" aria-live="polite">{toasts.map(toast => <button key={toast.id} className={'notice ' + toast.type} onClick={() => dismissToast(toast.id)}>
      {toast.type === 'error' ? <AlertTriangle size={18}/> : <CheckCircle2 size={18}/>}<span>{toast.message}</span><X size={16}/>
    </button>)}</div>
  </div>;
}
