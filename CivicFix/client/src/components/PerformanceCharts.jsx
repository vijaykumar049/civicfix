import React, { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import '../styles/insights.css';

const palette = ['#067767','#e09a3b','#4786bf','#9475bc','#d4604d','#35a790','#718b46','#526093','#ba6784','#9b783e','#638791'];

// Keep the base explicit. An escalated case can also be resolved, so those
// counts belong in the text column, never in a third stacked segment.
export function OutcomeChart({ rows = [], labelKey = 'code', escalations = false }) {
  const { t } = useLanguage();
  const [percent, setPercent] = useState(false);
  const max = Math.max(1,...rows.map(row => row.total));
  const series = rows.map(row => ({...row, rate: row.total ? (row.resolved / row.total) : null}))
    .sort((a,b) => (percent ? (b.rate ?? -1) - (a.rate ?? -1) : 0) || b.total - a.total);
  return <div className="outcomes">
    <div className="row">
      <div className="chart-key">
        <span>{t('resolved')}</span>
        <span>{t('otherReports')}</span>
      </div>
      <div className="view-switch" role="group" aria-label={t('dataView')}>
        <button aria-pressed={!percent} onClick={() => setPercent(false)}>{t('count')}</button>
        <button aria-pressed={percent} onClick={() => setPercent(true)}>{t('rate')} %</button>
      </div>
    </div>
    <ul className="outcome-bars" aria-live="polite">
      {series.map(row => {
        const label = row[labelKey] || t('uncategorized');
        return <li key={row.departmentId || label}>
          <div className="row">
            <span>{row.name || label}</span>
            <strong>{percent ? row.rate == null ? '—' : Math.round(row.rate * 100) + '%' : row.resolved + ' / ' + row.total}</strong>
          </div>
          <div className="bar-rail" aria-hidden="true">
            <div style={{width:(percent ? (row.total ? 100 : 0) : 100 * row.total / max) + '%'}}>
              <div style={{width:((row.rate || 0) * 100) + '%'}}/>
            </div>
          </div>
          <small className={escalations || percent ? '' : 'sr-only'}>
            {t('resolved')} {row.resolved} · {t('otherReports')} {row.total - row.resolved}
            {escalations && ' · ' + t('escalated') + ' ' + row.escalated}
          </small>
        </li>;
      })}
    </ul>
    {!series.length && <p className="muted">{t('noResults')}</p>}
  </div>;
}

export function CategoryChart({ items }) {
  const { t } = useLanguage();
  const [selection, select] = useState('');
  const data = [...items].sort((a,b) => b.count - a.count);
  const total = data.reduce((sum,item) => sum + item.count, 0);
  const chosen = data.find(item => item.category === selection);
  if (!total) return <p className="muted">{t('noResults')}</p>;
  let offset = 0;
  return <div className="category-chart">
    <div className="chart-ring">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        {data.map(({ category, count }, index) => {
          const length = count / total * 100;
          const start = offset;
          offset += length;
          return <circle key={category} cx="60" cy="60" r="47" pathLength="100" fill="none"
            stroke={palette[index % palette.length]} strokeWidth={category === selection ? 18 : 14}
            strokeDasharray={Math.max(length * .8, length - (data.length > 1 ? .48 : 0)) + ' 100'}
            strokeDashoffset={-start} opacity={!chosen || category === selection ? 1 : .32}/>;
        })}
      </svg>
      <div aria-live="polite">
        <strong>{chosen ? Math.round(100 * chosen.count / total) + '%' : total}</strong>
        <span>{chosen ? chosen.count + ' / ' + total : t('caseCount')}</span>
      </div>
    </div>
    <ul>
      {data.map(({category,count},index) => <li key={category}>
        <button onClick={() => select(category === selection ? '' : category)} aria-pressed={category === selection}>
          <i style={{backgroundColor:palette[index % palette.length]}}/>
          <span>{t(category)}</span><b>{count}</b>
        </button>
      </li>)}
    </ul>
  </div>;
}
