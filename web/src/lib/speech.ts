import { useCallback, useEffect, useRef, useState } from 'react';
import type { Lang } from '@resqgrid/contracts';

/** The parts of a SpeechSynthesisVoice we need (keeps the helpers testable without a browser). */
export interface VoiceLike { lang: string; name: string; default?: boolean }

/** Preferred voice languages, best first. Odia voices are rare on phones; English falls back to any English. */
export const VOICE_PREFS: Record<Lang, readonly string[]> = {
  or: ['or-IN', 'or'],
  en: ['en-IN', 'en'],
};

const norm = (tag: string): string => tag.replace(/_/g, '-').toLowerCase();

/**
 * Picks a voice for the card language: first an exact language-tag match in preference order
 * (e.g. "or-IN"), then any voice whose primary language matches (e.g. "or-Orya-IN", "en-GB").
 * Returns null when the phone has no voice for that language.
 */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], lang: Lang): V | null {
  const prefs = VOICE_PREFS[lang].map(norm);
  for (const p of prefs) {
    const exact = voices.find((v) => norm(v.lang) === p);
    if (exact) return exact;
  }
  const primary = norm(lang);
  const sameLang = voices.filter((v) => norm(v.lang).split('-')[0] === primary);
  return sameLang.find((v) => v.default) ?? sameLang[0] ?? null;
}

/** Text read aloud for a guidance card. */
export const speechText = (title: string, body: string): string => `${title.trim()}. ${body.trim()}`;

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

/**
 * Browser text-to-speech for one card. Voices load asynchronously (voiceschanged), so `voice`
 * starts null and fills in when the browser reports them. Speech is cancelled on unmount.
 */
export function useSpeech(lang: Lang) {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(() => {
    const s = synth();
    return s ? pickVoice(s.getVoices(), lang) : null;
  });
  const [speaking, setSpeaking] = useState(false);
  const mine = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    const s = synth();
    if (!s) return undefined;
    const update = () => setVoice(pickVoice(s.getVoices(), lang));
    update();
    s.addEventListener('voiceschanged', update);
    return () => s.removeEventListener('voiceschanged', update);
  }, [lang]);

  const stop = useCallback(() => {
    const s = synth();
    if (s && mine.current) s.cancel();
    mine.current = null;
    setSpeaking(false);
  }, []);

  useEffect(() => stop, [stop]);

  const speak = useCallback((text: string) => {
    const s = synth();
    if (!s || !voice) return;
    s.cancel(); // only one card speaks at a time
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.95;
    u.onend = () => { if (mine.current === u) { mine.current = null; setSpeaking(false); } };
    u.onerror = u.onend;
    mine.current = u;
    setSpeaking(true);
    s.speak(u);
  }, [voice]);

  return { available: voice !== null, speaking, speak, stop };
}
