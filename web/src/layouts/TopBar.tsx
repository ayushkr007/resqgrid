import { useTranslation } from 'react-i18next';
import { ConnectivityChip } from '../components/ConnectivityChip';
import { LanguageToggle } from '../components/LanguageToggle';

/** Phone top bar: logo, connectivity chip, language toggle. */
export function TopBar() {
  const { t } = useTranslation();
  return (
    <header className="sticky top-0 z-20 bg-navy text-white">
      <div className="flex items-center gap-2 px-3 py-2">
        <img src="/icons/icon.svg" alt={t('app.name')} className="h-8 w-8 shrink-0" />
        {/* On narrow phones (<420 px) the logo alone identifies the app, so the chip and toggle fit. */}
        <span className="hidden font-display text-xl leading-none tracking-wide min-[420px]:inline">{t('app.name')}</span>
        <div className="ml-auto flex min-w-0 items-center gap-2">
          <ConnectivityChip />
          <LanguageToggle />
        </div>
      </div>
    </header>
  );
}
