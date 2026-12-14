import { Section, VerdictBadge } from '../components/ui'
import { useI18n } from '../i18n'
import type { AnalyzeResponse, Health, VerdictCode } from '../types'

const SOURCES = [
  {
    name: 'Open-Meteo Historical Weather API (ERA5 / ERA5-Land reanalysis)',
    license: 'CC BY 4.0',
    url: 'https://open-meteo.com/en/docs/historical-weather-api',
    tr: 'Tarihsel meteorolojik veri: son tamamlanmış takvim yılının günlük maksimum/minimum sıcaklık, yağış, FAO-56 referans evapotranspirasyon (ET0) ve kısa dalga radyasyonu. Tek bir yıldır; uzun dönem iklim normali değildir. Yıllık toplamlar yalnızca tarih dizisi, dizi uzunlukları, artık yıl, tekrarlanan/sırasız tarihler, NaN/negatif değerler ve Tmax ≥ Tmin kontrollerinden geçerse ve kritik değişkenlerde her gün geçerliyse üretilir; eksik günler sıfır kabul edilmez. API anahtarı gerekmez.',
    en: 'Historical weather data: daily max/min temperature, precipitation, FAO-56 reference evapotranspiration (ET0) and shortwave radiation for the last completed calendar year. It is a single year, not a long-term climate normal. Annual totals are produced only if the date series, array lengths, leap year, duplicate/unordered dates, NaN/negative values and Tmax ≥ Tmin checks pass and every day of the critical variables is valid; missing days are never treated as zero. No API key required.',
  },
  {
    name: 'Open-Meteo Elevation API (Copernicus DEM GLO-90)',
    license: 'CC BY 4.0',
    url: 'https://open-meteo.com/en/docs/elevation-api',
    tr: 'Copernicus DEM kaynaklı yükselti: seçilen nokta ve 100 m uzaklıktaki 4 komşu noktanın (K/G/D/B) rakımı; beş değerin tamamı geçerli ve sonlu olmalıdır. Eğim merkezi farklar yöntemiyle hesaplanır.',
    en: 'Copernicus DEM based elevation of the selected point and 4 neighbours 100 m away (N/S/E/W); all five values must be valid and finite. Slope is computed with central differences.',
  },
  {
    name: 'KENTRA pilot dataset (10 districts)',
    license: 'MIT (this repository)',
    url: '',
    tr: 'İstanbul, Ankara, İzmir, Adana ve Konya ilçeleri için temsili yaz yüzey sıcaklığı (LST), NDVI ve geçirimsiz yüzey profilleri ile yuvarlanmış temsili uzun dönem iklim değerleri. LST/NDVI değerleri, Landsat 8/9 TIRS ve Sentinel-2 tabanlı yayımlanmış kentsel ısı adası çalışmalarındaki aralıklardan derlenmiştir; KENTRA uydu görüntüsü indirmez veya işlemez. Profil ilçe ölçeğindedir: seçilen noktanın profil merkezine uzaklığı sonuçta gösterilir ve uzaklık arttıkça temsil gücü azalır (doğrulanmış bir mesafe eşiği yoktur). Sahaya özgü uzaktan algılama analizinin yerini tutmaz.',
    en: 'Representative summer land surface temperature (LST), NDVI and impervious-share profiles plus rounded representative long-term climate values for districts of Istanbul, Ankara, Izmir, Adana and Konya. LST/NDVI values are compiled from ranges in published Landsat 8/9 TIRS and Sentinel-2 based urban heat island studies; KENTRA does not download or process satellite imagery. Profiles are district-scale: the distance from the selected point to the profile centre is shown with each result, and representativeness decreases with distance (there is no validated distance threshold). They do not replace a site-specific remote sensing analysis.',
  },
  {
    name: 'Copernicus Sentinel-2 & USGS Landsat 8/9',
    license: 'Open public data (Copernicus / USGS)',
    url: 'https://www.usgs.gov/landsat-missions',
    tr: 'Yalnızca metodolojik referans: LST (Landsat termal bant 10) ve NDVI (Sentinel-2 B8/B4). KENTRA bu uydu verilerine doğrudan erişmez. Mühendis modunda kendi uydu analizinizin LST/NDVI değerlerini girebilirsiniz (mühendis girdisi olarak işaretlenir).',
    en: 'Methodological reference only: LST (Landsat thermal band 10) and NDVI (Sentinel-2 B8/B4). KENTRA does not access these satellite data directly. In Engineer mode you can enter LST/NDVI from your own satellite analysis (labelled as engineer input).',
  },
  {
    name: 'OpenStreetMap',
    license: 'ODbL 1.0',
    url: 'https://www.openstreetmap.org/copyright',
    tr: 'Harita altlığı. © OpenStreetMap contributors.',
    en: 'Base map. © OpenStreetMap contributors.',
  },
]

const SOURCE_CLASSES = [
  { code: 'OPEN_METEO_HISTORICAL', tr: 'Open-Meteo tarihsel meteorolojik verileri (yağış, ET₀, sıcaklık, radyasyon).', en: 'Open-Meteo historical weather data (precipitation, ET₀, temperature, radiation).' },
  { code: 'OPEN_METEO_ELEVATION_DEM', tr: 'Open-Meteo Elevation API — Copernicus DEM kaynaklı yükselti ve eğim.', en: 'Open-Meteo Elevation API — Copernicus DEM based elevation and slope.' },
  { code: 'PILOT_REPRESENTATIVE', tr: 'Yerel pilot veri seti — temsili LST, NDVI, geçirimsiz yüzey ve iklim profilleri.', en: 'Local pilot dataset — representative LST, NDVI, impervious and climate profiles.' },
  { code: 'USER_INPUT', tr: 'Mühendis girdileri — kullanıcının sağladığı değerler.', en: 'Engineer inputs — values provided by the user.' },
  { code: 'MODEL_ASSUMPTION', tr: 'Varsayımsal değerler — ölçülmemiş, model tarafından üretilmiş (ör. kırsal referans, alan tipinden geçirimsiz yüzey).', en: 'Assumed values — not measured, generated by the model (e.g. rural reference, impervious share from site type).' },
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
    tr: 'Eğim > %30, sulamasız ortamda kurak yılda kuruma riski > %50, alan zaten yoğun yeşil (NDVI > 0.6) ya da veriler geçerli olduğu hâlde istilacı olmayan hiçbir tür uygunluk eşiğini sağlamıyor.',
    en: 'Slope > 30%, dry-year die-back risk > 50% without irrigation, the area is already densely green (NDVI > 0.6), or—with valid data—no non-invasive species reaches the suitability threshold.',
  },
  {
    code: 'GRAY',
    tr: 'Koordinat Türkiye kapsamı dışında, temel veri eksik (DATA_MISSING) ya da geçersiz (INVALID_DATA: NaN, sonsuz, negatif yağış, ET₀ ≤ 0, fiziksel aralık dışı). Sahte sonuç, tür önerisi veya simülasyon üretilmez.',
    en: 'Coordinate outside Turkey coverage, essential data missing (DATA_MISSING) or invalid (INVALID_DATA: NaN, infinite, negative precipitation, ET₀ ≤ 0, outside physical ranges). No synthetic result, species mix or simulation is produced.',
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
    tr: 'Canlı iklim verisi tek bir yılı (son tamamlanmış takvim yılı) temsil eder; uzun dönem iklim normali değildir ve normallerden farklı olabilir.',
    en: 'Live climate data represents a single (last completed calendar) year; it is not a long-term climate normal and may differ from normals.',
  },
  {
    tr: 'Kurak yıl (konservatif) senaryosu deterministik bir stres testidir (yağış −%30, Tmax +2 °C, ET₀ +%8); istatistiksel güven aralığı değildir.',
    en: 'The dry-year (conservative) scenario is a deterministic stress test (precipitation −30%, Tmax +2 °C, ET₀ +8%); it is not a statistical confidence interval.',
  },
  {
    tr: 'Soğuma dönüşüm katsayısı (0.25), enerji tasarrufu (0.06/°C), karbon büyüme üssü (1.3), olgunlaşma referansı (20 yıl), kurak yıl büyüme çarpanı (0.8) ile UHI ve tür uygunluk ağırlıkları bilimsel olarak kalibre edilmesi gereken model varsayımlarıdır.',
    en: 'The cooling conversion factor (0.25), energy saving (0.06/°C), carbon growth exponent (1.3), maturity reference (20 yr), dry-year growth multiplier (0.8) and the UHI and species-fit weights are model assumptions that still need scientific calibration.',
  },
  {
    tr: 'Pilot LST/NDVI profilleri ilçe ölçeğinde temsili değerlerdir; seçilen noktadaki koşullar farklı olabilir. Kırsal referans sıcaklığı yalnızca mühendis LST girdisi varken varsayımla (yaz Tmax + 6 °C) hesaplanır ve bu durumda ölçüm değildir.',
    en: 'Pilot LST/NDVI profiles are representative district-scale values; conditions at the selected point may differ. When only an engineer LST is given, the rural reference temperature is assumed (summer Tmax + 6 °C) and is not a measurement.',
  },
  {
    tr: 'Pareto yatırım sıralamasına yalnızca GREEN (uygun) ve YELLOW (koşullu) alanlar, geçerli ve tam metriklerle alınır; RED ve GRAY alanlar nedenleriyle listelenir.',
    en: 'Only GREEN (eligible) and YELLOW (conditional) sites with complete, valid metrics enter the Pareto investment ranking; RED and GRAY sites are listed with their reasons.',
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
  const { t, tx, pick } = useI18n()
  return (
    <div className="flex flex-col gap-5">
      <Section title={t('methodTitle')}>
        <p className="max-w-3xl text-[13px] leading-relaxed text-muted">
          {pick({
            tr: 'KENTRA, kentsel ısı adası (UHI) şiddetini, kuraklık/su stresini ve arazi eğimini birlikte değerlendirerek Türkiye’nin iklim bölgelerine uygun yerli ve kurakçıl türlerden katmanlı bir mikro-orman karışımı önerir; 5 yıllık soğutma, enerji tasarrufu ve karbon etkisini nominal ve kurak yıl (konservatif) senaryolarıyla simüle eder. Tüm hesaplamalar açık kaynaklıdır ve her katsayı aşağıda listelenmiştir.',
            en: 'KENTRA jointly assesses urban heat island (UHI) intensity, drought/water stress and terrain slope, recommends a layered micro-forest mix of native and drought-hardy species suited to Turkey’s climate zones, and simulates 5-year cooling, energy savings and carbon impact under nominal and dry-year (conservative) scenarios. All calculations are open source and every coefficient is listed below.',
          })}
        </p>
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title={pick({ tr: 'Veri kaynakları & atıflar', en: 'Data sources & attributions' })}>
          <ul className="flex flex-col gap-3">
            {SOURCES.map((s) => (
              <li key={s.name} className="rounded-md border border-line bg-surface-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer" className="text-[13px] font-semibold text-accent hover:underline">
                      {s.name}
                    </a>
                  ) : (
                    <span className="text-[13px] font-semibold text-fg">{s.name}</span>
                  )}
                  <span className="rounded-full border border-line px-2 py-0.5 text-[10px] text-muted">{s.license}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">{pick(s)}</p>
              </li>
            ))}
          </ul>
          <ul className="mt-4 flex flex-col gap-1.5 text-xs text-muted">
            {SOURCE_CLASSES.map((c) => (
              <li key={c.code}>
                <span className="font-medium text-fg">{tx(`src_class_${c.code}`)}</span> · {pick(c)}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-accent">{t('footerData')}</p>
        </Section>

        <div className="flex flex-col gap-5">
          <Section title={pick({ tr: 'Karar kuralları', en: 'Decision rules' })}>
            <ul className="flex flex-col gap-2.5">
              {VERDICTS.map((v) => (
                <li key={v.code} className="flex items-start gap-3 text-[13px] text-muted">
                  <span className="w-20 shrink-0">
                    <VerdictBadge code={v.code} />
                  </span>
                  {pick(v)}
                </li>
              ))}
            </ul>
          </Section>
          <Section title={pick({ tr: 'Sınırlılıklar', en: 'Limitations' })}>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[13px] text-muted marker:text-subtle">
              {LIMITS.map((l) => (
                <li key={l.en}>{pick(l)}</li>
              ))}
            </ul>
          </Section>
        </div>
      </div>

      <Section title={t('assumptions')}>
        {result ? (
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 font-mono text-xs leading-relaxed text-muted marker:text-subtle">
            {result.assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ol>
        ) : (
          <p className="text-[13px] text-subtle">
            {pick({
              tr: 'Model varsayımlarının tam listesi bir analiz çalıştırıldığında API yanıtıyla birlikte gösterilir (backend/engine.py → ASSUMPTIONS).',
              en: 'The full list of model assumptions is shown with the API response once an analysis has been run (backend/engine.py → ASSUMPTIONS).',
            })}
          </p>
        )}
      </Section>

      <Section title={pick({ tr: 'Açık kaynak lisansları', en: 'Open-source licences' })}>
        <p className="mb-3 text-[13px] text-muted">
          {pick({
            tr: 'KENTRA, MIT Lisansı ile yayımlanır — Copyright (c) 2026 Nexorion. Hiçbir ücretli API veya gizli anahtar kullanılmaz.',
            en: 'KENTRA is released under the MIT License — Copyright (c) 2026 Nexorion. No paid API or secret key is used.',
          })}
        </p>
        <div className="flex flex-wrap gap-2">
          {LIBS.map(([name, lic]) => (
            <span key={name} className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-xs text-muted">
              {name} <span className="text-subtle">· {lic}</span>
            </span>
          ))}
        </div>
        {health && (
          <p className="num mt-4 font-mono text-[11px] text-subtle">
            API v{health.version} · species_db: {health.species_count} · pilot districts: {health.pilot_districts} · mode:{' '}
            {health.data_source_mode}
          </p>
        )}
      </Section>
    </div>
  )
}
