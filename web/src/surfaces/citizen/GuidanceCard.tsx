import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { GuidanceDTO } from '@resqgrid/contracts';
import { Icon } from '../../components/Icon';
import { formatDateTime } from '../../lib/format';
import { useLang } from '../../lib/useLang';

/** Plays the card's recorded audio; disabled with "Audio coming soon" until audio exists. */
export function AudioButton({ url }: { url: string | null }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  if (!url) {
    return (
      <button type="button" disabled className="inline-flex min-h-touch items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-semibold text-muted">
        <Icon name="speaker" className="h-4 w-4" />
        {t('audio.soon')}
      </button>
    );
  }
  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (a.paused) void a.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    else { a.pause(); setPlaying(false); }
  };
  return (
    <>
      <audio ref={ref} src={url} preload="none" onEnded={() => setPlaying(false)} />
      <button type="button" onClick={toggle} aria-pressed={playing} className="inline-flex min-h-touch items-center gap-1.5 rounded-lg border border-navy px-3 text-sm font-semibold text-navy">
        <Icon name="speaker" className="h-4 w-4" />
        {t('audio.play')}
      </button>
    </>
  );
}

/** One guidance card: title, body, household tag, audio, and who reviewed it. */
export function GuidanceCard({ item, forHousehold, showReview = true }: { item: GuidanceDTO; forHousehold: boolean; showReview?: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  return (
    <article lang={item.lang} className={`rounded-2xl border bg-white p-4 ${forHousehold ? 'border-navy' : 'border-line'}`}>
      {forHousehold && (
        <p className="mb-1 inline-flex items-center gap-1 rounded-full bg-yellow px-2.5 py-0.5 text-xs font-bold text-navy">
          {t('guidance.forHousehold')} · {t(`profile.${item.profileKey}`)}
        </p>
      )}
      <h3 className="text-lg font-bold leading-snug">{item.title}</h3>
      <p className="mt-1 text-base leading-relaxed">{item.body}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <AudioButton url={item.audioUrl} />
      </div>
      {showReview && item.reviewedBy && item.reviewedAt !== null && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-muted">
          <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green" />
          <span>
            {t('guidance.reviewed', { name: item.reviewedBy, time: formatDateTime(item.reviewedAt, lang) })}
            {item.aiDrafted && <span className="block">{t('guidance.aiReviewed')}</span>}
          </span>
        </p>
      )}
    </article>
  );
}
