import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ListChecks, CircleCheck, CircleX, ClipboardList, Clock3, LocateFixed, MapPin, Pin, Plus, SearchX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import AreaUpdates from '../components/AreaUpdates';
import { ComplaintLink, ReportFilters, filterReports, useMyComplaints, usePins } from '../components/ComplaintTools';

const icons = { all: ClipboardList, active: Clock3, resolved: CircleCheck, rejected: CircleX, pinned: Pin };

export default function CitizenDashboard() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { reports, state, retry } = useMyComplaints();
  const { pins, togglePin } = usePins();
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState('newest');
  const groups = { all: reports, active: [], resolved: [], rejected: [], pinned: [] };
  for (const c of reports) {
    if (['Citizen Verified', 'Resolved'].includes(c.status)) groups.resolved.push(c);
    else if (c.status === 'Rejected') groups.rejected.push(c);
    else groups.active.push(c);
    if (pins.includes(c.complaintId)) groups.pinned.push(c);
  }
  const awaitingReview = reports.find(c => c.status === 'Resolved');
  const visible = filterReports(groups[tab], query, order, t, pins);
  function clearFilters() { setTab('all'); setQuery(''); setOrder('newest'); }
  return <div className="page dashboard">
    <section className="city-welcome">
      {user.city && <div className="city-name"><MapPin size={15}/>{user.city}</div>}
      <h1>{t('welcome')}, {user.name.trim().split(/\s+/)[0]}!</h1>
      <div className="flex gap-3 flex-wrap">
        <Link className="primary" to="/report"><Plus size={19}/>{t('quickReport')}</Link>
        <Link className="secondary" to="/map?nearby=1"><LocateFixed size={18}/>{t('quickLocateGps')}</Link>
      </div>
    </section>
    <AreaUpdates key={user.id}/>
    {state === 'loading' ? <div className="skeleton h-48" role="status" aria-label={t('pleaseWait')}/> :
     state === 'error' ? <div className="notice error row">{t('unavailable')}<button onClick={retry} className="secondary">{t('retry')}</button></div> :
      <>
        <div className="report-summary" role="group" aria-label={t('myReports')}>
          {Object.entries(groups).map(([key, items]) => {
            if (key === 'rejected' && !items.length && tab !== key) return null;
            const Icon = icons[key];
            return <button key={key} className={'summary-' + key} aria-pressed={tab === key} onClick={() => setTab(key)}>
              <span className="badge-icon"><Icon size={21}/></span>
              <span>{t(key)}<b>{items.length}</b></span>
            </button>;
          })}
        </div>
        {awaitingReview && tab === 'all' && !query && <Link className="review-callout" to={'/track/' + awaitingReview.complaintId + '#verify-repair'}>
          <ListChecks size={22}/>
          <span><strong>{t('reviewFirst')}</strong><small>{awaitingReview.title}</small></span>
          <span>{t('verifyRepair')}<ArrowRight size={17}/></span>
        </Link>}
        <section className="panel complaints-panel">
          <div className="row">
            <h2 aria-live="polite">{t('myReports')} <small>({visible.length})</small></h2>
            {reports.length > 0 && <ReportFilters {...{query, setQuery, order, setOrder}} />}
          </div>
          {!visible.length ? <div className="empty-reports">
            <span className="badge-icon">{!reports.length ? <ClipboardList size={30}/> : <SearchX size={26}/>}</span>
            <h3>{t(reports.length ? 'noMatches' : 'noReports')}</h3>
            {reports.length ? <>
              {tab === 'pinned' && !groups.pinned.length && <p className="muted">{t('pinHint')}</p>}
              <button className="link" onClick={clearFilters}>{t('clearFilters')}</button>
            </> : <><p className="muted">{t('reportPrompt')}</p>
              <Link className="link" to="/report">{t('quickReport')}<ArrowRight size={17}/></Link></>}
          </div> : visible.map(c => {
            const pinned = pins.includes(c.complaintId);
            const label = t(pinned ? 'unpinReport' : 'pinReport');
            return <article className="complaint-row" key={c._id}>
              <ComplaintLink report={c} />
              <button className="icon-btn pin" title={label} aria-label={label + ' ' + c.complaintId}
                aria-pressed={pinned} onClick={() => togglePin(c.complaintId)}>
                <Pin size={17} fill={pinned ? 'currentColor' : 'none'}/>
              </button>
            </article>;
          })}
        </section>
      </>}
  </div>;
}
