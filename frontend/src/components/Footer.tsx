import { useI18n } from '../i18n'
import { Logo } from './Header'

export default function Footer() {
  const { t } = useI18n()
  return (
    <footer className="mt-8 border-t border-white/5 bg-ink-950/60">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-3 py-6 text-xs text-slate-400 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2">
          <Logo className="size-6" />
          <span className="font-semibold tracking-widest text-slate-200">KENTRA</span>
          <span>{t('by')}</span>
          <span className="text-slate-600">·</span>
          <span>{t('footerLicense')}</span>
        </div>
        <ul className="flex flex-col gap-1 md:items-end">
          <li>
            <a className="text-emerald-300/90 hover:text-emerald-200" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              {t('footerData')}
            </a>
          </li>
          <li>
            <a className="hover:text-slate-200" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              {t('footerMap')}
            </a>
          </li>
          <li>{t('footerSat')}</li>
        </ul>
      </div>
      <p className="px-3 pb-5 text-center text-[11px] text-slate-500">{t('disclaimer')}</p>
    </footer>
  )
}
