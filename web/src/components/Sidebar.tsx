import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Icon } from './Icon';
import { BrandName, LogoMark } from './LogoMark';
import type { NavItem } from './BottomNav';

/** Control-room navigation. Stacks above the content on narrow screens. */
export function Sidebar({ items, footer }: { items: NavItem[]; footer?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <aside className="flex w-full flex-col bg-deep text-white md:sticky md:top-0 md:h-dvh md:w-64 md:shrink-0 md:overflow-y-auto">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
        <LogoMark className="h-10 w-10" />
        <div>
          <p className="leading-none"><BrandName light className="text-base" /></p>
          <p className="text-xs text-slate-300">{t('app.tagline')}</p>
        </div>
      </div>
      <nav aria-label={t('nav.main')} className="px-3 py-4">
        <ul className="flex flex-wrap gap-1 md:flex-col">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-h-touch items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors ${
                    isActive ? 'bg-navy text-white shadow-sm ring-1 ring-teal-300/40' : 'text-white hover:bg-white/10'
                  }`
                }
              >
                <Icon name={item.icon} />
                {t(item.labelKey)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {footer && <div className="mt-auto border-t border-white/10 px-4 py-4">{footer}</div>}
    </aside>
  );
}
