import { useI18n } from '../i18n'
import { Logo } from './Header'

export default function Footer() {
  const { t } = useI18n()
  return (
    <footer className="mt-12 border-t border-line">
      <div className="mx-auto grid max-w-[1320px] gap-6 px-4 py-8 text-xs text-muted sm:px-6 md:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Logo className="size-5" />
            <span className="font-semibold tracking-[0.12em] text-fg">KENTRA</span>
            <span className="text-subtle">{t('by')}</span>
          </div>
          <p className="max-w-md leading-relaxed text-subtle">{t('disclaimer')}</p>
          <p className="text-subtle">{t('footerLicense')} · © 2026 Nexorion</p>
        </div>
        <ul className="flex flex-col gap-1.5 md:items-end">
          <li>
            <a className="text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              {t('footerData')}
            </a>
          </li>
          <li>
            <a className="underline decoration-line-strong underline-offset-4 hover:text-fg" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              {t('footerMap')}
            </a>
          </li>
          <li>{t('footerSat')}</li>
        </ul>
      </div>
    </footer>
  )
}
