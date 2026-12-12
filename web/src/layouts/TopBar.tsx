import { useTranslation } from 'react-i18next';
import { ConnectivityChip } from '../components/ConnectivityChip';
import { LanguageToggle } from '../components/LanguageToggle';
import { BrandName, LogoMark } from '../components/LogoMark';

/** Phone top bar (landing-page style): white bar, teal logo, connectivity chip, language toggle. */
export function TopBar() {
  const { t } = useTranslation();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white/95 text-ink backdrop-blur">
      <div className="flex items-center gap-2 px-3 py-2">
        <LogoMark className="h-9 w-9" />
        {/* On narrow phones (<420 px) the logo alone identifies the app, so the chip and toggle fit. */}
        <BrandName className="hidden text-base min-[420px]:inline" />
        <div className="ml-auto flex min-w-0 items-center gap-2">
          <ConnectivityChip tone="light" />
          <LanguageToggle tone="light" />
        </div>
      </div>
    </header>
  );
}
