import React, { useState, useRef, useEffect } from 'react';
import { MessageSquare, X, Send, Mic, MicOff, Bot, RotateCcw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';

const QUICK_PROMPTS = ['botPothole', 'botWater', 'botSafety'];

export default function CivicBotWidget() {
  const { t, lang } = useLanguage();
  const initial = { role: 'bot', text: t('botIntro'), actions: [] };
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState('auto');
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState([]);
  const recognitionRef = useRef(null);
  const endRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy, open]);

  useEffect(() => {
    if (!open) return;
    const escape = event => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('keydown', escape);
      recognitionRef.current?.abort();
    };
  }, [open]);

  const sendMessage = async (textOverride) => {
    const query = (textOverride ?? input).trim();
    if (!query || busy) return;

    setMessages((prev) => [...prev, { role: 'user', text: query }]);
    if (!textOverride) setInput('');
    setBusy(true);

    try {
      const history = messages.slice(-8).map((m) => ({ role: m.role, text: m.text }));
      const { data } = await api.post('/ai/civicbot', { message: query, language, history });
      setMessages((prev) => [
        ...prev,
        {
          role: 'bot',
          text: data.reply,
          actions: data.suggestedActions || [],
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'bot',
          text: t('unavailable'),
          actions: [],
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const toggleVoice = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'bot',
          text: t('voiceUnavailable'),
          actions: [],
        },
      ]);
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = (language === 'auto' ? lang : language) + '-IN';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput(transcript);
        sendMessage(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    try { rec.start(); } catch { setListening(false); }
  };

  return (
    <div className="civicbot">
      {open ? (
        <div role="region" aria-label="CivicBot" className="bot-sheet civic-card flex flex-col overflow-hidden shadow-2xl border border-emerald-200 dark:border-slate-700">
          {/* Header */}
          <div className="bg-[#103d39] text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#006856] flex items-center justify-center">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <div className="font-display font-semibold text-sm">CivicBot</div>
                <div className="text-[10px] text-emerald-400">EN · తెలుగు · हिन्दी</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label="CivicBot language"
                className="bg-slate-800 text-xs rounded-lg px-2 py-1 text-slate-200 border border-slate-700"
              >
                <option value="auto">Auto</option>
                <option value="en">EN</option>
                <option value="te">తెలుగు</option>
                <option value="hi">हिन्दी</option>
              </select>
              <button
                type="button"
                onClick={() => setMessages([])}
                title="Clear chat"
                aria-label="Clear chat"
                className="text-slate-400 hover:text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => setOpen(false)} aria-label={t('close')} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div role="log" aria-live="polite" className="flex-1 overflow-y-auto p-3 space-y-3 bg-slate-50 dark:bg-slate-950/70">
            {[initial, ...messages].map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                    m.role === 'user'
                      ? 'bg-[#006856] text-white rounded-br-sm'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm'
                  }`}
                >
                  {m.text}
                  {m.actions && m.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {m.actions.map((act) => (
                        <button
                          key={act.path}
                          onClick={() => {
                            setOpen(false);
                            navigate(act.path);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950 text-[#00715e] dark:text-blue-300 font-semibold text-[11px] hover:bg-blue-100"
                        >
                          {act.label} →
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && <div className="text-xs text-slate-400 italic">{t('pleaseWait')}</div>}
            <div ref={endRef} />
          </div>

          {/* Quick prompts */}
          <div className="px-3 py-1.5 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex gap-1.5 overflow-x-auto">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                onClick={() => sendMessage(t(q))}
                className="shrink-0 text-[11px] px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 text-slate-700 dark:text-slate-300"
              >
                {t(q)}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-2.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={toggleVoice}
              aria-label={t('voice')} title={t('voice')}
              className={`p-2 rounded-xl border ${
                listening
                  ? 'bg-rose-50 border-rose-300 text-rose-600 animate-pulse'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label={t('botAsk')} placeholder={t('botAsk')}
              className="flex-1 min-w-0 bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#00715e]"
            />
            <button
              type="submit" aria-label={t('botSend')}
              disabled={busy || !input.trim()}
              className="p-2 rounded-xl bg-[#006856] text-white disabled:opacity-50 hover:bg-emerald-800"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      ) : (
        <button
          onClick={() => setOpen(true)}
          aria-label="CivicBot"
          className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-[#006856] hover:bg-emerald-800 text-white font-semibold text-sm shadow-xl transition-transform hover:scale-105"
        >
          <MessageSquare className="w-5 h-5" />
          <span className="hidden sm:inline">CivicBot</span>
        </button>
      )}
    </div>
  );
}
