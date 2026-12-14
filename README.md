<div align="center">

# 🌳 KENTRA — by Nexorion

**Kentsel Isı Adası ve Kuraklık için Mikro-Orman & Ağaçlandırma Karar Motoru**
*Micro-forest & afforestation decision engine for urban heat islands and drought*

[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](LICENSE)
![Python](https://img.shields.io/badge/Python-3.11+-3776ab.svg)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688.svg)
![React](https://img.shields.io/badge/React-19-61dafb.svg)
![No API keys](https://img.shields.io/badge/API%20keys-none%20required-34d399.svg)

</div>

---

KENTRA, şehirlerdeki **Kentsel Isı Adası (UHI)** etkisini Open-Meteo iklim/yükselti verileri ve temsili pilot yüzey profilleriyle (LST, NDVI, geçirimsiz yüzey) değerlendirir; seçilen alanın iklim bölgesi, kuraklık/su stresi, eğim ve sulama koşullarına göre **hayatta kalma olasılığı en yüksek yerli/kurakçıl ağaç türlerini** katmanlı bir Miyawaki-tipi mikro-orman karışımı olarak önerir ve **5 yıllık soğutma (°C), klima enerji tasarrufu (kWh) ve karbon tutumu (t CO₂)** etkisini nominal ve kurak yıl senaryolarıyla simüle eder.

> ⚠️ **Şeffaflık ilkesi:** KENTRA bir **ön eleme ve karar destek aracıdır**; kesin saha mühendisliği garantisi vermez. Eksik veya geçersiz veri (NaN, sonsuz, negatif yağış, ET₀ ≤ 0, fiziksel aralık dışı değer) durumunda sahte sonuç, tür önerisi veya simülasyon üretilmez — karar `GRAY` (`DATA_MISSING` / `INVALID_DATA`) olarak döner; geçersiz kullanıcı girdileri HTTP 422 ile reddedilir.

## ✨ Özellikler

| | |
|---|---|
| 🗺️ **Harita & Analiz Kurulumu** | Leaflet haritasında tıklayarak nokta seçimi, pilot ilçelerin yaz yüzey sıcaklığı (LST) halkaları, ısı adası yoğunluk çemberi, 6 hazır Türkiye demo noktası |
| 🚦 **Karar & Tür Önerisi** | `GREEN / YELLOW / RED / GRAY` karar bandı, 4 KPI kartı, 3 katmanlı (üst / orta / kurakçıl çalı) tür karışımı, dikim planı & maliyet |
| 📈 **5 Yıllık Etki Simülasyonu** | Sıcaklık düşüşü ve kümülatif karbon grafikleri (normal yıl ↔ kurak yıl stres testi bandı; istatistiksel güven aralığı değildir), *“Suya muhtaç Çınar vs. KENTRA”* kıyası |
| ⚖️ **Pareto Kıyaslama** | 2–6 analizi maliyet, soğutma, karbon ve hayatta kalma eksenlerinde Pareto-optimal sıralama; yalnızca `GREEN` (uygun) ve `YELLOW` (koşullu) alanlar geçerli metriklerle sıralanır, `RED`/`GRAY` alanlar nedenleriyle listelenir |
| 📚 **Metodoloji & Şeffaflık** | Veri kaynakları, lisanslar, tüm model katsayıları ve sistem sınırlılıkları |
| 👥 / 🛠️ **Çift mod** | *Yönetici/Halk* (sade kartlar, “kaç evin klima elektriği”) ve *Mühendis* (LST, NDVI, su stresi, eğim, DEM komşuları, tür skor matrisi, JSON/CSV dışa aktarım, LST/NDVI girdisi) |
| 🌐 **TR \| EN** | Varsayılan Türkçe, tek tıkla İngilizce; karar kodları ve sayısal değerler dilden bağımsızdır |
| 🔌 **Hibrit & anahtarsız veri** | Canlı Open-Meteo (iklim + rakım, bütünlük kontrolünden geçerse) → yoksa yerel pilot veri seti (`LIVE_OPEN_METEO` / `LOCAL_CACHED_DATASET`); her değerin kaynak sınıfı (Open-Meteo, Copernicus DEM, temsili pilot profil, mühendis girdisi, varsayım) gösterilir |

## 🏗️ Mimari

```
┌──────────────────────── frontend/ (React 19 + Vite + TS strict + Tailwind) ────────────────────────┐
│  Harita & Kurulum │ Karar & Türler │ 5 Yıllık Etki │ Pareto Kıyaslama │ Metodoloji   (TR | EN)     │
│  Leaflet (OSM)          Recharts            Lucide            localStorage (kaydedilen analizler)  │
└───────────────────────────────────────────┬────────────────────────────────────────────────────────┘
                                            │  /api  (JSON)
┌───────────────────────────────────────────▼────────────────────────────────────────────────────────┐
│ backend/main.py  FastAPI + Pydantic v2                                                               │
│   GET /api/health   GET /api/presets   GET /api/species   POST /api/analyze   POST /api/compare      │
│        │                                                                                             │
│        ├── data_sources.py ── Open-Meteo Archive API (yağış, Tmax/Tmin, ET0, radyasyon) ──┐  canlı    │
│        │                   ── Open-Meteo Elevation API (5 nokta → eğim %)               ──┤          │
│        │                   ── pilot_data.json (temsili LST, NDVI, geçirimsizlik, iklim)  ◄┘ fallback│
│        └── engine.py ── UHI skoru · su stresi · eğim · tür skorları (species_db.json, 15 tür)         │
│                      ── Miyawaki karışımı · 5 yıllık simülasyon (NumPy) · karar · Pareto             │
└──────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

```
KENTRA/
├── LICENSE                 MIT — Copyright (c) 2026 Nexorion
├── README.md
├── .env.example            (isteğe bağlı ayarlar; anahtar gerekmez)
├── backend/
│   ├── main.py             FastAPI uygulaması (+ derlenmiş arayüzü / adresinden sunar)
│   ├── engine.py           bilimsel model & karar motoru (saf fonksiyonlar)
│   ├── data_sources.py     Open-Meteo + veri bütünlüğü kontrolü + pilot veri seti + offline fallback
│   ├── validation.py       merkezi sayısal doğrulama (NaN/sonsuz/fiziksel aralık)
│   ├── models.py           Pydantic v2 şemaları
│   ├── species_db.json     15 yerli/kurakçıl tür
│   ├── pilot_data.json     10 pilot ilçe + 6 demo noktası
│   ├── requirements.txt
│   └── tests/              pytest (78 test; dış API'ler mock'lanır)
└── frontend/
    ├── src/                App, sekmeler, bileşenler, i18n, API istemcisi
    └── package.json
```

## 🚀 Kurulum & Çalıştırma

**Gereksinimler:** Python 3.11+, Node.js 20.19+ (veya 22+). Hesap, API anahtarı veya ücretli servis gerekmez.

### Tek sunucu (önerilen)

```bash
git clone <repo-url> kentra && cd kentra

# 1) Arayüzü derle
cd frontend && npm install && npm run build && cd ..

# 2) Backend'i kur ve çalıştır (derlenmiş arayüzü de sunar)
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate   |   macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn main:app --port 8765
```

Tarayıcıda **http://localhost:8765** adresini açın. API belgeleri: **http://localhost:8765/docs**

### Geliştirme modu (hot reload)

```bash
# Terminal 1 — backend
cd backend && python -m uvicorn main:app --reload --port 8765
# Terminal 2 — frontend (http://localhost:5173, /api isteklerini 8765'e yönlendirir)
cd frontend && npm run dev
```

> `uvicorn` komutu PATH'te yoksa her zaman `python -m uvicorn` kullanın. Port 8765 doluysa başka bir port seçip `KENTRA_API_URL=http://127.0.0.1:<port> npm run dev` ile çalıştırın.

### Testler

```bash
cd backend && pytest          # 78 test: kararlar, kurak yıl stres testi, Pareto politikası, veri doğrulama, Open-Meteo bütünlüğü (internet gerekmez)
cd frontend && npm run build  # TypeScript strict + üretim derlemesi
```

### Yapılandırma (isteğe bağlı)

`.env.example` dosyasını `.env` olarak kopyalayın ve `python -m uvicorn main:app --port 8765 --env-file ../.env` ile çalıştırın.

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `KENTRA_OFFLINE` | `0` | `1` ise canlı API atlanır, yalnızca yerel pilot veri seti kullanılır |
| `KENTRA_LIVE_TIMEOUT` | `6` | Canlı Open-Meteo istek zaman aşımı (sn) |
| `KENTRA_CORS_ORIGINS` | `http://localhost:5173,…` | İzin verilen CORS kökenleri |
| `KENTRA_API_URL` | `http://127.0.0.1:8765` | Vite geliştirme sunucusunun `/api` proxy hedefi |

## 🔌 API Özeti

| Metot | Uç nokta | Açıklama |
|---|---|---|
| `GET` | `/api/health` | Servis durumu, aktif veri kaynağı modu, tür veritabanı sayısı |
| `GET` | `/api/presets` | 6 hazır Türkiye demo noktası + pilot ilçeler |
| `GET` | `/api/species` | Tür veritabanı |
| `POST` | `/api/analyze` | Tek alan için tam analiz: UHI, kuraklık, eğim, tür karışımı, 5 yıllık zaman serisi, karar, mühendis telemetrisi |
| `POST` | `/api/compare` | 2–6 analiz sonucunun Pareto-optimal sıralaması (RED/GRAY ve geçersiz metrikli adaylar `exclusion_reason` ile sıralama dışı) |

<details>
<summary><b>Örnek istek</b></summary>

```bash
curl -X POST http://localhost:8765/api/analyze -H "Content-Type: application/json" -d '{
  "lat": 36.9914, "lon": 35.3308, "area_m2": 6000,
  "site_type": "park", "irrigation_access": "limited", "soil_type": "killi",
  "budget_try": 3000000, "uncertainty_mode": "conservative"
}'
```

`site_type`: `park | okul_bahcesi | refuj | bos_arsa | kampus` · `irrigation_access`: `none | limited | regular` ·
`soil_type`: `unknown | killi | kumlu | kirecli | kentsel_dolgu` · `uncertainty_mode`: `nominal | conservative`.
Mühendisler isteğe bağlı olarak `lst_summer_c`, `ndvi`, `impervious_pct` değerlerini kendi uydu analizlerinden gönderebilir (yanıtta `USER_INPUT` olarak işaretlenir). NaN/Infinity veya aralık dışı değerler HTTP 422 döndürür.

Yanıttaki `site.field_sources` her değerin kaynak sınıfını, `site.climate_quality` günlük iklim serisinin kapsama ve bütünlük raporunu, `warnings` ise veri kaynağı notlarını içerir.

</details>

## 🧪 Bilimsel Model (özet)

- **UHI skoru (0–100):** yaz LST'si, kırsal referansa göre ΔT, NDVI ve geçirimsiz yüzey oranının ağırlıklı birleşimi.
- **Su stresi indeksi (0–100):** UNEP kuraklık indeksi (yağış / ET0), yaz maksimum sıcaklığı ve yıllık yağış.
- **Eğim (%):** merkez + 100 m uzaklıktaki 4 komşu noktanın rakımından merkezi farklar; eğim > %30 ise erozyon uyarısı.
- **Tür uygunluğu (0–100):** kuraklık, sıcak, yağış, soğuk, eğim ve sulama uyumu; yerlilik, toprak ve istilacılık çarpanları; sınırlayıcı faktör (Liebig) cezası.
- **Konservatif senaryo:** yağış −%30, Tmax +2 °C, ET0 +%8 (kurak yıl / iklim stres testi). Deterministik bir senaryodur; istatistiksel güven aralığı değildir.
- **Karar:** `GREEN` (UHI ≥ 50, kurak yılda ≥ %75 hayatta kalma, eğim ≤ %20) · `YELLOW` (destekle uygulanabilir) · `RED` (eğim > %30, sulamasız kuruma riski > %50, NDVI > 0.6 veya geçerli veride istilacı olmayan uygun tür yok) · `GRAY` (kapsam dışı / veri eksik / veri geçersiz).

Tüm katsayılar `backend/engine.py` içindeki `ASSUMPTIONS` listesinde yer alır ve Mühendis modunda/Metodoloji sekmesinde gösterilir. Hava/yüzey soğuma dönüşüm katsayısı (0.25), enerji tasarrufu (0.06/°C), karbon büyüme üssü (1.3), olgunlaşma referansı (20 yıl), kurak yıl büyüme çarpanı (0.8) ile UHI ve tür uygunluk ağırlıkları **bilimsel olarak kalibre edilmesi gereken model varsayımlarıdır**.

**Tür güvenliği:** tür veritabanında istilacı olarak işaretlenen türler (ör. *Robinia pseudoacacia*) hiçbir durumda dikim karışımına alınmaz; mühendis modundaki tür matrisinde elenme gerekçesiyle gösterilir. Bir katmanda uygun tür yoksa katman boş bırakılır ve kalan katmanların payları yeniden ölçeklenir.

## 📡 Veri Kaynakları & Atıflar

- **Open-Meteo Historical Weather API (CC BY 4.0)** — tarihsel meteorolojik veriler (ERA5 reanaliz): son tamamlanmış takvim yılı; tek yıldır, uzun dönem iklim normali değildir. Günlük seriler tarih/uzunluk/artık yıl/tekrar/sıra/kapsama/NaN/negatif değer/Tmax ≥ Tmin kontrollerinden geçmezse yıllık toplam üretilmez ve yerel veri setine dönülür.
- **Open-Meteo Elevation API (CC BY 4.0)** — Copernicus DEM GLO-90 kaynaklı yükselti; beş noktanın tamamı geçerli olmalıdır. *Weather & elevation data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0)*.
- **Yerel pilot veri seti** — 10 ilçe için **temsili** LST, NDVI ve geçirimsiz yüzey profilleri ile yuvarlanmış temsili iklim değerleri. Profil ilçe ölçeğindedir; seçilen noktaya uzaklığı her sonuçta gösterilir ve uzaklık arttıkça temsil gücü azalır (25 km kapsama yarıçapı doğrulanmış bir güvenilirlik eşiği değildir).
- **Mühendis girdileri** — kullanıcının sağladığı LST/NDVI/geçirimsiz yüzey değerleri.
- **Varsayımsal değerler** — doğrudan ölçülmemiş, model tarafından üretilmiş değerler (ör. yalnızca mühendis LST'si varken kırsal referans = yaz Tmax + 6 °C; alan tipinden geçirimsiz yüzey).
- **OpenStreetMap (ODbL)** — Harita altlığı: *© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)*.
- **Copernicus Sentinel-2 / USGS Landsat 8-9** — yalnızca LST (termal bant) ve NDVI için metodolojik referans. **KENTRA uydu görüntüsü indirmez veya işlemez;** pilot veri setindeki LST/NDVI değerleri, bu verilere dayalı yayımlanmış kentsel ısı adası çalışmalarında raporlanan aralıklardan derlenmiş temsili değerlerdir ve sahaya özgü uzaktan algılama analizinin yerini tutmaz.

## ⚠️ Sınırlılıklar

- Model bir ön eleme aracıdır; katsayılar literatür aralıklarına dayalı şeffaf varsayımlardır ve yerel kalibrasyon gerektirir.
- Pilot kapsamı (~25 km) dışındaki noktalarda LST/NDVI bilinmez → `GRAY` (veya mühendis girdisi).
- Canlı iklim verisi son tamamlanmış takvim yılını temsil eder (iklim normali değildir); 90 m DEM mikro-topoğrafyayı yakalayamaz.
- Yazılım testlerinin başarılı olması bilimsel saha doğruluğunun kanıtı değildir; model saha ölçümleriyle kalibre edilmemiştir.
- Toprak kirliliği, altyapı hatları, mülkiyet ve imar değerlendirilmez; **saha etüdü zorunludur**.

## 🧰 Teknoloji Yığını (%100 açık kaynak)

**Backend:** Python 3.11+, FastAPI (MIT), Pydantic v2 (MIT), Uvicorn (BSD-3), NumPy (BSD-3), HTTPX (BSD-3), pytest (MIT)
**Frontend:** React (MIT), Vite (MIT), TypeScript (Apache-2.0), Tailwind CSS (MIT), Leaflet (BSD-2), Recharts (MIT), Lucide (ISC)

> Harita doğrudan Leaflet ile kuruldu; `react-leaflet` paketi Hippocratic lisanslı olduğu için (MIT/BSD/Apache değil) bilinçli olarak kullanılmadı.

## 📄 Lisans

[MIT](LICENSE) — Copyright (c) 2026 **Nexorion**
