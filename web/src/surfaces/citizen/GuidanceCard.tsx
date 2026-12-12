import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { GuidanceDTO, Lang } from '@resqgrid/contracts';
import { Icon } from '../../components/Icon';
import { btn } from '../../components/ui';
import { formatDateTime } from '../../lib/format';
import { useLang } from '../../lib/useLang';
import { speechText, useSpeech } from '../../lib/speech';

/** Recorded audio: big play/pause button with a progress bar. */
function RecordedAudio({ url }: { url: string }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (a.paused) void a.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    else { a.pause(); setPlaying(false); }
  };
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <audio
        ref={ref}
        src={url}
        preload="none"
        onEnded={() => { setPlaying(false); setProgress(0); }}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          setProgress(a.duration > 0 ? Math.round((a.currentTime / a.duration) * 100) : 0);
        }}
      />
      <button type="button" onClick={toggle} aria-pressed={playing} className={`${btn.secondary} shrink-0 px-4 text-sm ${playing ? 'border-teal-600 bg-teal-50' : ''}`}>
        <Icon name="speaker" className="h-4 w-4" />
        {playing ? t('audio.pause') : t('audio.play')}
      </button>
      <div className="h-2 min-w-[4rem] flex-1 rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label={t('audio.progress')}>
        <div className="h-2 rounded-full bg-teal-600" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}

/** The phone's built-in voice reads the card aloud (when it has a voice for that language). */
function SpokenAudio({ lang, text }: { lang: Lang; text: string }) {
  const { t } = useTranslation();
  const { available, speaking, speak, stop } = useSpeech(lang);
  if (!available) {
    return (
      <button type="button" disabled className="inline-flex min-h-touch items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 text-left text-sm font-semibold text-slate-600">
        <Icon name="speaker" className="h-4 w-4" />
        {lang === 'or' ? t('audio.noOdiaVoice') : t('audio.soon')}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => (speaking ? stop() : speak(text))}
      aria-pressed={speaking}
      className="inline-flex min-h-touch items-center gap-1.5 rounded-xl bg-teal-50 px-4 text-sm font-semibold text-teal-800 ring-1 ring-inset ring-teal-200 transition-colors hover:bg-teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 aria-pressed:bg-teal-700 aria-pressed:text-white aria-pressed:ring-teal-700 aria-pressed:hover:bg-teal-800"
    >
      <Icon name="speaker" className="h-4 w-4" />
      {speaking ? t('audio.stop') : t('audio.play')}
    </button>
  );
}

/**
 * Audio for a guidance card: the recorded file when there is one; otherwise the phone's own voice
 * for that language; otherwise an honest disabled button ("No Odia voice on this phone").
 */
export function AudioButton({ url, lang, title, body }: { url: string | null; lang: Lang; title: string; body: string }) {
  if (url) return <RecordedAudio url={url} />;
  return <SpokenAudio lang={lang} text={speechText(title, body)} />;
}

/** One guidance card: title, body, household tag, audio, and who reviewed it. */
export function GuidanceCard({ item, forHousehold, showReview = true }: { item: GuidanceDTO; forHousehold: boolean; showReview?: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  return (
    <article lang={item.lang} className={`rounded-2xl border bg-white p-4 shadow-sm ${forHousehold ? 'border-teal-300 ring-1 ring-inset ring-teal-200' : 'border-slate-200'}`}>
      {forHousehold && (
        <p className="mb-2 inline-flex max-w-full items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-800 ring-1 ring-inset ring-teal-200">
          <Icon name="user" className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words">{t('guidance.forHousehold')} · {t(`profile.${item.profileKey}`)}</span>
        </p>
      )}
      <h3 className="break-words text-lg font-bold leading-snug text-slate-900">{item.title}</h3>
      <p className="mt-1 break-words text-base leading-relaxed text-slate-700">{item.body}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        <AudioButton url={item.audioUrl} lang={item.lang} title={item.title} body={item.body} />
      </div>
      {showReview && item.reviewedBy && item.reviewedAt !== null && (
        <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
          <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green" />
          <span className="min-w-0 break-words">
            {t('guidance.reviewed', { name: item.reviewedBy, time: formatDateTime(item.reviewedAt, lang) })}
            {item.aiDrafted && <span className="block">{t('guidance.aiReviewed')}</span>}
          </span>
        </p>
      )}
    </article>
  );
}
