import { BookOpen, Database, FlaskConical, Scale, ShieldCheck, TriangleAlert } from 'lucide-react'
import { Card, VerdictBadge } from '../components/ui'
import { useI18n } from '../i18n'
import type { AnalyzeResponse, Health, VerdictCode } from '../types'

const SOURCES = [
  {
    name: 'Open-Meteo Historical Weather API (ERA5 / ERA5-Land reanalysis)',
    license: 'CC BY 4.0',
    url: 'https://open-meteo.com/en/docs/historical-weather-api',
    tr: 'Son tam yılın günlük maksimum/minimum sıcaklık, yağış, FAO-56 referans evapotranspirasyon (ET0) ve kısa dalga radyasyon verisi. API anahtarı gerekmez.',
    en: 'Daily max/min temperature, precipitation, FAO-56 reference evapotranspiration (ET0) and shortwave radiation for the last full year. No API key required.',
  },
  {
    name: 'Open-Meteo Elevation API (Copernicus DEM GLO-90)',
    license: 'CC BY 4.0',
    url: 'https://open-meteo.com/en/docs/elevation-api',
    tr: 'Seçilen nokta ve 100 m uzaklıktaki 4 komşu noktanın (K/G/D/B) rakımı; eğim merkezi farklar yöntemiyle hesaplanır.',
    en: 'Elevation of the selected point and 4 neighbours 100 m away (N/S/E/W); slope is computed with central differences.',
  },
  {
    name: 'KENTRA pilot dataset (10 districts)',
    license: 'MIT (this repository)',
    url: '',
    tr: 'İstanbul, Ankara, İzmir, Adana ve Konya ilçeleri için yaz yüzey sıcaklığı (LST), NDVI, geçirimsiz yüzey ve iklim normalleri. Değerler, Landsat 8/9 TIRS ve Sentinel-2 tabanlı kentsel ısı adası çalışmalarında raporlanan aralıklardan derlenmiş temsili değerlerdir; sahaya özgü uzaktan algılama analizinin yerini tutmaz.',
    en: 'Summer land surface temperature (LST), NDVI, impervious share and climate normals for districts of Istanbul, Ankara, Izmir, Adana and Konya. Values are representative figures compiled from ranges reported in Landsat 8/9 TIRS and Sentinel-2 based urban heat island studies; they do not replace a site-specific remote sensing analysis.',
  },
  {
    name: 'Copernicus Sentinel-2 & USGS Landsat 8/9',
    license: 'Open public data (Copernicus / USGS)',
    url: 'https://www.usgs.gov/landsat-missions',
    tr: 'LST (Landsat termal bant 10) ve NDVI (Sentinel-2 B8/B4) için metodolojik referans. Mühendis modunda kendi uydu analizinizin LST/NDVI değerlerini girebilirsiniz.',
    en: 'Methodological reference for LST (Landsat thermal band 10) and NDVI (Sentinel-2 B8/B4). In Engineer mode you can enter LST/NDVI from your own satellite analysis.',
  },
  {
    name: 'OpenStreetMap',
    license: 'ODbL 1.0',
    url: 'https://www.openstreetmap.org/copyright',
    tr: 'Harita altlığı. © OpenStreetMap contributors.',
    en: 'Base map. © OpenStreetMap contributors.',
  },
]

const LIBS = [
  ['FastAPI', 'MIT'], ['Pydantic', 'MIT'], ['Uvicorn', 'BSD-3'], ['NumPy', 'BSD-3'], ['HTTPX', 'BSD-3'],
  ['React', 'MIT'], ['Vite', 'MIT'], ['TypeScript', 'Apache-2.0'], ['Tailwind CSS', 'MIT'],
  ['Leaflet', 'BSD-2'], ['Recharts', 'MIT'], ['Lucide', 'ISC'],
]

const VERDICTS: { code: VerdictCode; tr: string; en: string }[] = [
  {
    code: 'GREEN',
    tr: 'Yüksek ısı adası ihtiyacı (UHI ≥ 50) + kurak yıl senaryosunda ≥ %75 hayatta kalma + uygun eğim (≤ %20).',
    en: 'High heat-island need (UHI ≥ 50) + ≥ 75% survival in the dry-year scenario + suitable slope (≤ 20%).',
  },
  {
    code: 'YELLOW',
    tr: 'Uygulanabilir ancak destek gerekli: can suyu/damla sulama, toprak ıslahı veya teraslama; ya da ısı adası önceliği sınırlı.',
    en: 'Feasible with support: establishment watering/drip irrigation, soil improvement or terracing; or limited heat-island priority.',
  },
  {
    code: 'RED',
    tr: 'Eğim > %30, sulamasız ortamda kurak yılda kuruma riski > %50 veya alan zaten yoğun yeşil (NDVI > 0.6).',
    en: 'Slope > 30%, dry-year die-back risk > 50% without irrigation, or the area is already densely green (NDVI > 0.6).',
  },
  {
    code: 'GRAY',
    tr: 'Koordinat Türkiye kapsamı dışında ya da temel veri eksik. Sahte sonuç üretilmez (DATA_MISSING).',
    en: 'Coordinate outside Turkey coverage or essential data missing. No synthetic result is produced (DATA_MISSING).',
  },
]

const LIMITS = [
  {
    tr: 'Model bir ön eleme aracıdır; katsayılar literatür aralıklarına dayanan şeffaf varsayımlardır ve yerel kalibrasyon gerektirir.',
    en: 'The model is a screening tool; coefficients are transparent assumptions based on literature ranges and need local calibration.',
  },
  {
    tr: 'Pilot veri seti kapsamı (~25 km) dışındaki noktalarda LST/NDVI bilinmez; bu durumda karar GRAY olur veya mühendis girdisi gerekir.',
    en: 'Outside the pilot dataset coverage (~25 km), LST/NDVI are unknown; the verdict is GRAY unless engineer inputs are provided.',
  },
  {
    tr: 'Canlı iklim verisi tek bir yılı (son tam yıl) temsil eder; uzun dönem normalleri ile farklılık gösterebilir.',
    en: 'Live climate data represents a single (last full) year and may differ from long-term normals.',
  },
  {
    tr: '90 m çözünürlüklü DEM, küçük ölçekli mikro-topoğrafyayı (şevler, istinat duvarları) yakalayamaz.',
    en: 'The 90 m DEM cannot capture small-scale micro-topography (embankments, retaining walls).',
  },
  {
    tr: 'Toprak kirliliği, altyapı hatları, mülkiyet ve imar durumu değerlendirilmez; saha etüdü zorunludur.',
    en: 'Soil contamination, utility lines, land ownership and zoning are not assessed; a field survey is mandatory.',
  },
  {
    tr: 'Enerji tasarrufu, çevre binaların soğutma talebine ilişkin genelleştirilmiş bir tahmindir; bina bazlı enerji modeli değildir.',
    en: 'Energy savings are a generalised estimate of surrounding buildings’ cooling demand, not a building-level energy model.',
  },
]

export default function MethodologyTab({ result, health }: { result: AnalyzeResponse | null; health: Health | null }) {
  const { t, pick } = useI18n()
  return (
    <div className="flex flex-col gap-5">
      <Card title={t('methodTitle')} icon={<BookOpen className="size-4" />}>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
          {pick({
            tr: 'KENTRA, kentsel ısı adası (UHI) şiddetini, kuraklık/su stresini ve arazi eğimini birlikte değerlendirerek Türkiye’nin iklim bölgelerine uygun yerli ve kurakçıl türlerden katmanlı bir mikro-orman karışımı önerir; 5 yıllık soğutma, enerji tasarrufu ve karbon etkisini nominal ve kurak yıl (konservatif) senaryolarıyla simüle eder. Tüm hesaplamalar açık kaynaklıdır ve her katsayı aşağıda listelenmiştir.',
            en: 'KENTRA jointly assesses urban heat island (UHI) intensity, drought/water stress and terrain slope, recommends a layered micro-forest mix of native and drought-hardy species suited to Turkey’s climate zones, and simulates 5-year cooling, energy savings and carbon impact under nominal and dry-year (conservative) scenarios. All calculations are open source and every coefficient is listed below.',
          })}
        </p>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={pick({ tr: 'Veri kaynakları & atıflar', en: 'Data sources & attributions' })} icon={<Database className="size-4" />}>
          <ul className="flex flex-col gap-3">
            {SOURCES.map((s) => (
              <li key={s.name} className="rounded-xl border border-white/10 bg-ink-900/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-emerald-300 hover:text-emerald-200">
                      {s.name}
                    </a>
                  ) : (
                    <span className="text-sm font-semibold text-slate-100">{s.name}</span>
                  )}
                  <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-slate-400">{s.license}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{pick(s)}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-emerald-300/90">{t('footerData')}</p>
        </Card>

        <div className="flex flex-col gap-5">
          <Card title={pick({ tr: 'Karar kuralları', en: 'Decision rules' })} icon={<ShieldCheck className="size-4" />}>
            <ul className="flex flex-col gap-2.5">
              {VERDICTS.map((v) => (
                <li key={v.code} className="flex items-start gap-3 text-sm text-slate-300">
                  <span className="w-20 shrink-0">
                    <VerdictBadge code={v.code} />
                  </span>
                  {pick(v)}
                </li>
              ))}
            </ul>
          </Card>
          <Card title={pick({ tr: 'Sınırlılıklar', en: 'Limitations' })} icon={<TriangleAlert className="size-4" />}>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-slate-300 marker:text-amber-400">
              {LIMITS.map((l) => (
                <li key={l.en}>{pick(l)}</li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <Card title={t('assumptions')} icon={<FlaskConical className="size-4" />}>
        {result ? (
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 font-mono text-xs leading-relaxed text-slate-300 marker:text-emerald-400">
            {result.assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-slate-500">
            {pick({
              tr: 'Model varsayımlarının tam listesi bir analiz çalıştırıldığında API yanıtıyla birlikte gösterilir (backend/engine.py → ASSUMPTIONS).',
              en: 'The full list of model assumptions is shown with the API response once an analysis has been run (backend/engine.py → ASSUMPTIONS).',
            })}
          </p>
        )}
      </Card>

      <Card title={pick({ tr: 'Açık kaynak lisansları', en: 'Open-source licences' })} icon={<Scale className="size-4" />}>
        <p className="mb-3 text-sm text-slate-300">
          {pick({
            tr: 'KENTRA, MIT Lisansı ile yayımlanır — Copyright (c) 2026 Nexorion. Hiçbir ücretli API veya gizli anahtar kullanılmaz.',
            en: 'KENTRA is released under the MIT License — Copyright (c) 2026 Nexorion. No paid API or secret key is used.',
          })}
        </p>
        <div className="flex flex-wrap gap-2">
          {LIBS.map(([name, lic]) => (
            <span key={name} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-300">
              {name} <span className="text-slate-500">· {lic}</span>
            </span>
          ))}
        </div>
        {health && (
          <p className="num mt-4 font-mono text-[11px] text-slate-500">
            API v{health.version} · species_db: {health.species_count} · pilot districts: {health.pilot_districts} · mode:{' '}
            {health.data_source_mode}
          </p>
        )}
      </Card>
    </div>
  )
}
