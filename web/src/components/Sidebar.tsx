import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Icon } from './Icon';
import type { NavItem } from './BottomNav';

/** Control-room navigation. Stacks above the content on narrow screens. */
export function Sidebar({ items, footer }: { items: NavItem[]; footer?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <aside className="flex w-full flex-col bg-navy text-white md:w-60 md:shrink-0">
      <div className="flex items-center gap-2 px-4 py-4">
        <img src="/icons/icon.svg" alt="" className="h-8 w-8" />
        <div>
          <p className="font-display text-xl leading-none tracking-wide">{t('app.name')}</p>
          <p className="text-[11px] text-[#B8C2DA]">{t('app.tagline')}</p>
        </div>
      </div>
      <nav aria-label={t('nav.main')} className="px-2">
        <ul className="flex flex-wrap gap-1 md:flex-col">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-h-touch items-center gap-3 rounded-lg px-3 text-sm font-semibold ${
                    isActive ? 'bg-yellow text-navy' : 'text-white hover:bg-white/10'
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
      {footer && <div className="mt-auto px-3 py-4">{footer}</div>}
    </aside>
  );
}
