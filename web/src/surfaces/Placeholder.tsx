import { useTranslation } from 'react-i18next';

/** A not-yet-built screen: its title plus which phase builds it. Replaced screen by screen. */
export function Placeholder({ titleKey, phase }: { titleKey: string; phase: string }) {
  const { t } = useTranslation();
  return (
    <section className="rounded-2xl border border-line bg-white p-5">
      <h1 className="text-xl font-bold">{t(titleKey)}</h1>
      <p className="mt-1 text-sm text-muted">{t('placeholder.phase', { phase })}</p>
    </section>
  );
}
