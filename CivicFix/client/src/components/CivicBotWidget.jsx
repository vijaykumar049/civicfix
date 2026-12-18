import React, { useState, useRef, useEffect } from 'react';
import { MessageSquare, X, Send, Mic, MicOff, Bot, RotateCcw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';

const QUICK_PROMPTS = [
  'How do I report a pothole?',
  'Which department handles water leakage?',
  'Monsoon flood safety tips',
  'రోడ్డు గుంతల ఫిర్యాదు ఎలా చేయాలి?',
  'नाली जाम की शिकायत कैसे करें?',
];

const INITIAL_MESSAGE = {
  role: 'bot',
  text: 'Hello! I am **CivicBot** powered by **Gemini AI** (English, తెలుగు, हिन्दी). Ask me anything — general questions, safety tips, civic guidance, or check a `CFX-...` tracking ID.',
  actions: [],
};

export default function CivicBotWidget() {
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState('auto');
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [providerLabel, setProviderLabel] = useState('Gemini AI');
  const [messages, setMessages] = useState([INITIAL_MESSAGE]);
  const recognitionRef = useRef(null);
  const endRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy, open]);

  const sendMessage = async (textOverride) => {
    const query = (textOverride ?? input).trim();
    if (!query || busy) return;

    setMessages((prev) => [...prev, { role: 'user', text: query }]);
    if (!textOverride) setInput('');
    setBusy(true);

    try {
      const history = messages.slice(-8).map((m) => ({ role: m.role, text: m.text }));
      const { data } = await api.post('/ai/civicbot', { message: query, language, history });
      if (data.provider === 'gemini') setProviderLabel('Gemini AI');
      else if (data.provider === 'database') setProviderLabel('Live DB');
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
          text: 'CivicBot could not reach the server right now. Please try again in a moment.',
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
          text: 'Voice-to-text is not supported in this browser. Please type your question.',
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
    rec.lang = language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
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
    rec.start();
  };

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {open ? (
        <div className="w-[340px] sm:w-[420px] h-[540px] civic-card flex flex-col overflow-hidden shadow-2xl border border-blue-200 dark:border-slate-700">
          {/* Header */}
          <div className="bg-[#0F172A] text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#006856] flex items-center justify-center">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <div className="font-display font-semibold text-sm">CivicBot AI Assistant</div>
                <div className="text-[10px] text-emerald-400">EN • తెలుగు • हिन्दी • {providerLabel}</div>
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
                onClick={() => setMessages([INITIAL_MESSAGE])}
                title="Clear chat"
                aria-label="Clear chat"
                className="text-slate-400 hover:text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => setOpen(false)} aria-label="Close CivicBot" className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-slate-50 dark:bg-slate-950/70">
            {messages.map((m, i) => (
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
                          className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950 text-[#2563EB] dark:text-blue-300 font-semibold text-[11px] hover:bg-blue-100"
                        >
                          {act.label} →
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && <div className="text-xs text-slate-400 italic">Gemini AI is thinking...</div>}
            <div ref={endRef} />
          </div>

          {/* Quick prompts */}
          <div className="px-3 py-1.5 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex gap-1.5 overflow-x-auto">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                onClick={() => sendMessage(q)}
                className="shrink-0 text-[11px] px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 text-slate-700 dark:text-slate-300"
              >
                {q}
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
              title="Voice input"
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
              placeholder="Ask anything or paste CFX-..."
              className="flex-1 bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="p-2 rounded-xl bg-[#006856] text-white disabled:opacity-50 hover:bg-blue-700"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      ) : (
        <button
          onClick={() => setOpen(true)}
          aria-label="Open CivicBot AI Assistant"
          className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-[#006856] hover:bg-blue-700 text-white font-semibold text-sm shadow-xl transition-transform hover:scale-105"
        >
          <MessageSquare className="w-5 h-5" />
          <span className="hidden sm:inline">CivicBot AI</span>
        </button>
      )}
    </div>
  );
}
