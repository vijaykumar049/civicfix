import React, { useRef } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Copy, Download, Share2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export default function TrackingReceipt({ code }) {
  const canvas = useRef(null);
  const { t } = useLanguage();
  const { addToast } = useAuth();
  const url = window.location.origin + '/track/' + encodeURIComponent(code);
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title:'CivicFix', url });
      else {
        await navigator.clipboard.writeText(url);
        addToast(t('linkCopied'), 'success');
      }
    } catch (err) {
      if (err.name !== 'AbortError') addToast(t('copyManually'), 'warning');
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      addToast(t('copiedId'), 'success');
    } catch { addToast(t('copyManually'), 'warning'); }
  }
  function save() {
    const link = document.createElement('a');
    link.download = 'CivicFix-' + code + '.png';
    link.href = canvas.current.toDataURL('image/png');
    link.click();
  }
  return <div className="tracking-receipt">
    <QRCodeCanvas value={url} size={320}
      style={{width:104,height:104}} marginSize={4} level="M" ref={canvas} title={code}/>
    <div>
      <strong>{code}</strong>
      <p className="muted">{t('qrHelp')}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <button type="button" className="link" onClick={copy}><Copy size={15}/>{t('copyId')}</button>
        <button type="button" className="link" onClick={save}><Download size={15}/>{t('saveQr')}</button>
        <button type="button" className="link" onClick={share}><Share2 size={15}/>{t('shareTracking')}</button>
      </div>
    </div>
  </div>;
}
