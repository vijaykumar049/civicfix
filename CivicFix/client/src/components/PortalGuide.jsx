import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight, Camera, CheckCircle2, ChevronDown, CircleHelp, ClipboardCheck, HardHat,
  Landmark, MapPinned, Menu, Search, ShieldCheck, UserRound, X,
} from 'lucide-react';
import { Brand, LanguageSwitch } from './Brand';
import { useLanguage } from '../context/LanguageContext';

const steps = [
  [Camera, 'guideReport', 'guideReportBody'],
  [MapPinned, 'guideTrack', 'guideTrackBody'],
  [CheckCircle2, 'guideVerify', 'guideVerifyBody'],
];
const questions = ['report', 'track', 'privacy', 'reopen', 'password'];
const roles = [
  ['admin', ShieldCheck], ['officer', Landmark], ['worker', HardHat],
];

export function PortalHeader({ role, show }) {
  const { t } = useLanguage();
  const [menu, setMenu] = useState('');
  const header = useRef(null);
  const location = useLocation();
  useEffect(() => {
    function close(event) {
      if (event.key === 'Escape' || !header.current?.contains(event.target)) setMenu('');
    }
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('focusin', close);
      document.removeEventListener('keydown', close);
    };
  }, []);
  const toggle = key => setMenu(current => current === key ? '' : key);
  const openGuide = name => { setMenu(''); show(name); };
  const quickLinks = <>
    <button onClick={() => openGuide('track')}><Search size={17}/>{t('quickTrackBtn')}</button>
    <button onClick={() => openGuide('help')}><CircleHelp size={17}/>{t('helpCentre')}</button>
  </>;
  return <header ref={header} className="public-header">
    <div className="public-bar">
      <Link to="/login" onClick={() => setMenu('')}><Brand /></Link>
      <nav aria-label={t('menu')} className="public-tools">
        <div className="public-links">{quickLinks}</div>
        <LanguageSwitch />
        <button className="portal-toggle" aria-expanded={menu === 'staff'} onClick={() => toggle('staff')}>
          <Landmark size={17}/>{t('staffPortal')} <ChevronDown size={15}/>
        </button>
        <button className="public-menu-toggle icon-btn" aria-label={t('menu')} aria-expanded={menu === 'mobile'} onClick={() => toggle('mobile')}>
          {menu === 'mobile' ? <X size={22}/> : <Menu size={22}/>}
        </button>
        {menu && <div className={'portal-menu ' + menu}>
          {menu === 'mobile' && <>{quickLinks}<button onClick={() => openGuide('guide')}>
            <ClipboardCheck size={17}/>{t('howWorks')}</button><hr/></>}
          {role !== 'citizen' && <Link to="/login" onClick={() => setMenu('')}><UserRound size={17}/>{t('citizenSignIn')}</Link>}
          {roles.map(([name, Icon]) => <Link key={name} to={'/login/' + name} state={location.state}
            aria-current={name === role ? 'page' : undefined} onClick={() => setMenu('')}>
            <Icon size={17}/>{t(name + 'SignIn')}
          </Link>)}
        </div>}
      </nav>
    </div>
  </header>;
}

export default function PortalGuide({ panel, show }) {
  const dialog = useRef(null);
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; el.close(); };
  }, []);
  function track(event) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get('code').trim().toUpperCase();
    if (!code) return;
    navigate('/login', { state: { from: '/track/' + encodeURIComponent(code) } });
    show('');
  }
  const title = { help: 'helpCentre', track: 'quickTrackBtn', guide: 'howWorks' }[panel];
  return <dialog className="portal-guide" ref={dialog} aria-labelledby="guide-title"
    onCancel={() => show('')} onClick={e => { if (e.target === dialog.current) show(''); }}>
    <div className="guide-content">
      <div className="row"><h2 id="guide-title">{t(title)}</h2>
        <button className="icon-btn" aria-label={t('close')} onClick={() => show('')}><X size={21}/></button>
      </div>
      {panel === 'help' && <div className="faq-list">
        {questions.map(key => <details key={key} name="faq">
          <summary>{t('question_' + key)}<ChevronDown size={17}/></summary>
          <p>{t('answer_' + key)}</p>
        </details>)}
      </div>}
      {panel === 'guide' && <>
        <ol className="guide-steps">
          {steps.map(([Icon, label, body]) => <li key={label}>
            <span className="badge-icon"><Icon size={22}/></span>
            <div><h3>{t(label)}</h3><p>{t(body)}</p></div>
          </li>)}
        </ol>
        <Link className="primary" to="/signup" state={location.state} onClick={() => show('')}>{t('createAccount')}<ArrowRight size={18}/></Link>
      </>}
      {panel === 'track' && <form onSubmit={track} className="stack">
        <p>{t('publicTrackInfo')}</p>
        <label className="auth-field">{t('trackId')}
          <span className="input-box"><Search size={18}/><input autoFocus name="code" placeholder="CFX-AP-2026-…" pattern="[A-Za-z0-9\-]+" maxLength={100} required /></span>
        </label>
        <button type="submit" className="primary">{t('trackLogin')}<ArrowRight size={17}/></button>
      </form>}
    </div>
  </dialog>;
}
