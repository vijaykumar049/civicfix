import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Languages, Sparkles, Volume2, Loader2 } from 'lucide-react';
import api, { extractErrorMessage } from '../services/api';
import { SUPPORTED_LANGUAGES } from '../context/LanguageContext';

export default function VoiceComplaintRecorder({
  language = 'en',
  onLanguageChange,
  onAutoFill,
  onToast,
}) {
  const [languages, setLanguages] = useState(SUPPORTED_LANGUAGES);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState('');
  const [processing, setProcessing] = useState(false);
  const [voiceResult, setVoiceResult] = useState(null);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recognitionRef = useRef(null);
  const timerRef = useRef(null);
  const transcriptRef = useRef('');

  useEffect(() => {
    api
      .get('/ai/languages')
      .then((res) => {
        if (Array.isArray(res.data?.languages) && res.data.languages.length > 0) {
          setLanguages(res.data.languages);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      clearInterval(timerRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaRecorderRef.current?.state === 'recording') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const currentLangMeta = languages.find((l) => l.code === language) || languages[0];

  const runVoiceIntake = async (blobToUpload, textToProcess, durSeconds) => {
    if (!blobToUpload && !String(textToProcess || '').trim()) {
      onToast?.('Record voice or enter text in your language first.', 'info');
      return;
    }
    setProcessing(true);
    try {
      const form = new FormData();
      if (blobToUpload) {
        form.append('audio', blobToUpload, `voice-${Date.now()}.webm`);
      }
      form.append('transcript', textToProcess || '');
      form.append('language', language);
      form.append('durationSeconds', String(durSeconds || 0));

      const { data } = await api.post('/ai/voice-intake', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setVoiceResult(data);
      if (data.originalText && !textToProcess) {
        setTranscript(data.originalText);
        transcriptRef.current = data.originalText;
      }

      onAutoFill?.({
        language: data.originalLanguage || language,
        category: data.suggestedCategory,
        title: data.translatedTitle,
        description: data.suggestedDescription || data.translatedEnglishText || data.originalText,
        priority: data.suggestedPriority,
        voiceMetadata: {
          hasVoiceRecording: data.hasVoiceRecording,
          audioUrl: data.audioUrl,
          audioMimeType: data.audioMimeType,
          durationSeconds: data.durationSeconds,
          originalLanguage: data.originalLanguage,
          originalText: data.originalText,
          translatedEnglishText: data.translatedEnglishText,
          translatedTitle: data.translatedTitle,
          translationProvider: data.translationProvider,
        },
      });
      onToast?.('Voice complaint translated and form auto-filled! You can edit any field before submitting.', 'success');
    } catch (err) {
      onToast?.(extractErrorMessage(err, 'Failed to process voice complaint.'), 'error');
    } finally {
      setProcessing(false);
    }
  };

  const startRecording = async () => {
    setVoiceResult(null);
    setSeconds(0);
    audioChunksRef.current = [];

    let stream = null;
    if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
        const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            audioChunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          setAudioBlob(blob);
          const url = URL.createObjectURL(blob);
          setAudioPreviewUrl(url);
          runVoiceIntake(blob, transcriptRef.current, seconds);
        };

        recorder.start(250);
      } catch {
        onToast?.('Microphone audio capture blocked; falling back to Speech-to-Text if supported.', 'info');
      }
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      const rec = new SpeechRec();
      rec.lang = currentLangMeta.speechLocale || 'en-IN';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (ev) => {
        let full = '';
        for (let i = 0; i < ev.results.length; i += 1) {
          full += `${ev.results[i][0]?.transcript || ''} `;
        }
        const cleaned = full.trim();
        setTranscript(cleaned);
        transcriptRef.current = cleaned;
      };
      rec.onerror = () => {};
      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        // ignore
      }
    } else if (!stream) {
      onToast?.('Browser microphone & SpeechRecognition are unavailable; you can type in your language below and translate.', 'info');
      return;
    }

    setRecording(true);
    timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
  };

  const stopRecording = () => {
    clearInterval(timerRef.current);
    setRecording(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    } else if (transcriptRef.current.trim()) {
      runVoiceIntake(null, transcriptRef.current, seconds);
    }
  };

  return (
    <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
          <Languages className="w-4 h-4 text-[#2563EB]" />
          Multilingual Voice Complaint Assistant (Auto-Translate &amp; Auto-Fill)
        </div>

        <select
          value={language}
          onChange={(e) => onLanguageChange?.(e.target.value)}
          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
        >
          {languages.map((l) => (
            <option key={l.code} value={l.code}>
              {l.nativeName} ({l.name})
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {!recording ? (
          <button
            type="button"
            onClick={startRecording}
            disabled={processing}
            className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-60"
          >
            <Mic className="w-4 h-4" />
            Record in {currentLangMeta.nativeName}
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-2 animate-pulse"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            Stop Recording ({seconds}s)
          </button>
        )}

        <button
          type="button"
          onClick={() => runVoiceIntake(audioBlob, transcript, seconds)}
          disabled={processing || (!audioBlob && !transcript.trim())}
          className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
        >
          {processing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />}
          {processing ? 'Translating & Auto-Filling...' : 'Translate & Auto-Fill Form'}
        </button>
      </div>

      <div>
        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
          Spoken / Original Language Transcript ({currentLangMeta.nativeName}) — Editable
        </label>
        <textarea
          rows={2}
          value={transcript}
          onChange={(e) => {
            setTranscript(e.target.value);
            transcriptRef.current = e.target.value;
          }}
          placeholder={`Speak with the mic button or type in ${currentLangMeta.nativeName}...`}
          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
        />
      </div>

      {audioPreviewUrl && (
        <div className="flex items-center gap-2 text-xs">
          <Volume2 className="w-4 h-4 text-[#2563EB] shrink-0" />
          <audio controls src={audioPreviewUrl} className="h-8 w-full max-w-sm" />
        </div>
      )}

      {voiceResult && (
        <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-xs space-y-1">
          <div className="font-bold text-[#2563EB]">
            Auto-Translated for Admin ({voiceResult.originalLanguage?.toUpperCase()} → EN) • Suggested Category: {voiceResult.suggestedCategory}
          </div>
          <p className="text-slate-700 dark:text-slate-300">{voiceResult.translatedEnglishText}</p>
        </div>
      )}
    </div>
  );
}
