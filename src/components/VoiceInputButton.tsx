import React, { useState } from 'react';
import { Check, Mic, MicOff, X } from 'lucide-react';
import type { AppLanguage } from '../types';

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((evt: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((evt: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
}

interface VoiceInputButtonProps {
  fieldLabel: string;
  mode?: 'text' | 'phone' | 'code';
  defaultLang?: AppLanguage;
  onConfirm: (value: string) => void;
}

const DIGIT_WORDS: Record<string, string> = {
  zero: '0', oh: '0', sifar: '0', shunya: '0', صفر: '0', शून्य: '0',
  one: '1', aik: '1', ek: '1', ایک: '1', एक: '1',
  two: '2', do: '2', دو: '2', दो: '2',
  three: '3', teen: '3', تین: '3', तीन: '3',
  four: '4', char: '4', چار: '4', चार: '4',
  five: '5', panch: '5', paanch: '5', پانچ: '5', पाँच: '5',
  six: '6', che: '6', chhe: '6', چھ: '6', छह: '6',
  seven: '7', saat: '7', سات: '7', सात: '7',
  eight: '8', aath: '8', آٹھ: '8', आठ: '8',
  nine: '9', nau: '9', نو: '9', नौ: '9',
  plus: '+', dash: '-',
};

function normalizeRecognized(raw: string, mode: 'text' | 'phone' | 'code'): string {
  const cleaned = raw.trim();
  if (mode === 'phone') {
    const tokens = cleaned.toLowerCase().split(/\s+/);
    const mapped = tokens
      .map((t) => DIGIT_WORDS[t] ?? t.replace(/[^\d+]/g, ''))
      .join('');
    return mapped || cleaned.replace(/[^\d+\- ]/g, '');
  }
  if (mode === 'code') {
    return cleaned.toUpperCase().replace(/\s+/g, '-');
  }
  return cleaned;
}

const LANG_MAP: Record<AppLanguage, string> = {
  en: 'en-US',
  ur: 'ur-PK',
  hi: 'hi-IN',
};

export const VoiceInputButton: React.FC<VoiceInputButtonProps> = ({
  fieldLabel,
  mode = 'text',
  defaultLang = 'en',
  onConfirm,
}) => {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<AppLanguage>(defaultLang);
  const [listening, setListening] = useState(false);
  const [draft, setDraft] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [onlineConsent, setOnlineConsent] = useState(() => localStorage.getItem('vncart_voice_consent') === 'true');

  const startRecognition = async () => {
    setStatusMsg('');
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

    // Try built-in OS/browser speech engine or guide user to Windows offline speech pack
    if (!SpeechRec) {
      setStatusMsg('No built-in speech engine detected in this environment. Type or install local Vosk Windows Speech Service, then paste/edit below.');
      return;
    }

    if (!onlineConsent) {
      setStatusMsg('Permission needed: Browser speech recognition may use online speech services unless a local Windows offline speech pack is active.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = LANG_MAP[lang];
      rec.interimResults = false;
      rec.maxAlternatives = 1;

      setListening(true);
      setStatusMsg(`Listening in ${lang === 'ur' ? 'Urdu' : lang === 'hi' ? 'Hindi' : 'English'}...`);

      rec.onresult = (evt) => {
        const transcript = evt.results[0]?.[0]?.transcript || '';
        const normalized = normalizeRecognized(transcript, mode);
        setDraft(normalized);
        setListening(false);
        setStatusMsg('Review and confirm recognized text below before inserting.');
      };

      rec.onerror = (evt) => {
        setListening(false);
        setStatusMsg(`Speech error: ${evt.error}. You can type manually below.`);
      };

      rec.onend = () => {
        setListening(false);
      };

      rec.start();
    } catch (err) {
      setListening(false);
      setStatusMsg(err instanceof Error ? err.message : 'Unable to start microphone.');
    }
  };

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setDraft('');
          setStatusMsg('');
        }}
        title={`Voice input for ${fieldLabel}`}
        className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-blue-600 hover:border-blue-300 dark:hover:border-blue-600 transition-colors"
      >
        <Mic className="w-4 h-4" />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-semibold text-slate-900 dark:text-white">Voice Input · {fieldLabel}</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Supports English, Urdu (اردو), and Hindi (हिन्दी) with confirmation before saving
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              {(['en', 'ur', 'hi'] as AppLanguage[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    lang === code
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {code === 'en' ? 'English' : code === 'ur' ? 'اردو (Urdu)' : 'हिन्दी (Hindi)'}
                </button>
              ))}
            </div>

            {!onlineConsent && (
              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                <p>
                  Voice recordings are never sent online without your permission. Enable browser/Windows speech recognition for this device?
                </p>
                <button
                  type="button"
                  onClick={() => {
                    localStorage.setItem('vncart_voice_consent', 'true');
                    setOnlineConsent(true);
                    setStatusMsg('Permission granted. Click Start Listening.');
                  }}
                  className="px-3 py-1.5 rounded-md bg-amber-600 text-white font-medium hover:bg-amber-700"
                >
                  Allow Speech Engine
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={startRecognition}
                disabled={listening}
                className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white transition-colors ${
                  listening ? 'bg-rose-600' : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                {listening ? 'Listening...' : 'Start Listening'}
              </button>
            </div>

            {statusMsg && <p className="text-xs text-slate-600 dark:text-slate-300">{statusMsg}</p>}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Confirm or Edit Recognized {fieldLabel}
              </label>
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`Recognized ${fieldLabel.toLowerCase()} will appear here...`}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!draft.trim()}
                onClick={() => {
                  onConfirm(draft.trim());
                  setOpen(false);
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                <Check className="w-4 h-4" />
                Confirm & Insert
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
