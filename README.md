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

KENTRA, şehirlerdeki **Kentsel Isı Adası (UHI)** etkisini iklim ve uydu verileriyle değerlendirir; seçilen alanın iklim bölgesi, kuraklık/su stresi, eğim ve sulama koşullarına göre **hayatta kalma olasılığı en yüksek yerli/kurakçıl ağaç türlerini** katmanlı bir Miyawaki-tipi mikro-orman karışımı olarak önerir ve **5 yıllık soğutma (°C), klima enerji tasarrufu (kWh) ve karbon tutumu (t CO₂)** etkisini nominal ve kurak yıl senaryolarıyla simüle eder.

> ⚠️ **Şeffaflık ilkesi:** KENTRA bir **ön eleme ve karar destek aracıdır**; kesin saha mühendisliği garantisi vermez. Eksik veri durumunda sahte sonuç üretilmez — karar `GRAY` / `DATA_MISSING` olarak döner.

## ✨ Özellikler

| | |
|---|---|
| 🗺️ **Harita & Analiz Kurulumu** | Leaflet haritasında tıklayarak nokta seçimi, pilot ilçelerin yaz yüzey sıcaklığı (LST) halkaları, ısı adası yoğunluk çemberi, 6 hazır Türkiye demo noktası |
| 🚦 **Karar & Tür Önerisi** | `GREEN / YELLOW / RED / GRAY` karar bandı, 4 KPI kartı, 3 katmanlı (üst / orta / kurakçıl çalı) tür karışımı, dikim planı & maliyet |
| 📈 **5 Yıllık Etki Simülasyonu** | Sıcaklık düşüşü ve kümülatif karbon grafikleri (nominal ↔ konservatif belirsizlik bandı), *“Suya muhtaç Çınar vs. KENTRA”* kıyası |
| ⚖️ **Pareto Kıyaslama** | 2–6 analizi maliyet, soğutma, karbon ve hayatta kalma eksenlerinde Pareto-optimal sıralama, dağılım grafiği |
| 📚 **Metodoloji & Şeffaflık** | Veri kaynakları, lisanslar, tüm model katsayıları ve sistem sınırlılıkları |
| 👥 / 🛠️ **Çift mod** | *Yönetici/Halk* (sade kartlar, “kaç evin klima elektriği”) ve *Mühendis* (LST, NDVI, su stresi, eğim, DEM komşuları, tür skor matrisi, JSON/CSV dışa aktarım, LST/NDVI girdisi) |
| 🌐 **TR \| EN** | Varsayılan Türkçe, tek tıkla İngilizce; karar kodları ve sayısal değerler dilden bağımsızdır |
| 🔌 **Hibrit & anahtarsız veri** | Canlı Open-Meteo (iklim + rakım) → yoksa yerel pilot veri seti (`LIVE_OPEN_METEO` / `LOCAL_CACHED_DATASET` şeffaf gösterilir) |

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
│        │                   ── pilot_data.json (LST, NDVI, geçirimsizlik, iklim normalleri) ◄┘ fallback│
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
│   ├── data_sources.py     Open-Meteo + pilot veri seti + offline fallback
│   ├── models.py           Pydantic v2 şemaları
│   ├── species_db.json     15 yerli/kurakçıl tür
│   ├── pilot_data.json     10 pilot ilçe + 6 demo noktası
│   ├── requirements.txt
│   └── tests/              pytest (20 test)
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
cd backend && pytest          # 20 test: GREEN/YELLOW/RED/GRAY kararları, kurak yıl stres testi, Pareto, API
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
| `POST` | `/api/compare` | 2–6 analiz sonucunun Pareto-optimal sıralaması |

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
Mühendisler isteğe bağlı olarak `lst_summer_c`, `ndvi`, `impervious_pct` değerlerini kendi uydu analizlerinden gönderebilir.

</details>

## 🧪 Bilimsel Model (özet)

- **UHI skoru (0–100):** yaz LST'si, kırsal referansa göre ΔT, NDVI ve geçirimsiz yüzey oranının ağırlıklı birleşimi.
- **Su stresi indeksi (0–100):** UNEP kuraklık indeksi (yağış / ET0), yaz maksimum sıcaklığı ve yıllık yağış.
- **Eğim (%):** merkez + 100 m uzaklıktaki 4 komşu noktanın rakımından merkezi farklar; eğim > %30 ise erozyon uyarısı.
- **Tür uygunluğu (0–100):** kuraklık, sıcak, yağış, soğuk, eğim ve sulama uyumu; yerlilik, toprak ve istilacılık çarpanları; sınırlayıcı faktör (Liebig) cezası.
- **Konservatif senaryo:** yağış −%30, Tmax +2 °C, ET0 +%8 (kurak yıl / iklim stres testi).
- **Karar:** `GREEN` (UHI ≥ 50, kurak yılda ≥ %75 hayatta kalma, eğim ≤ %20) · `YELLOW` (destekle uygulanabilir) · `RED` (eğim > %30, sulamasız kuruma riski > %50 veya NDVI > 0.6) · `GRAY` (kapsam dışı / veri eksik).

Tüm katsayılar `backend/engine.py` içindeki `ASSUMPTIONS` listesinde yer alır ve Mühendis modunda/Metodoloji sekmesinde gösterilir.

## 📡 Veri Kaynakları & Atıflar

- **Open-Meteo (CC BY 4.0)** — *Weather & elevation data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0)*. Historical Weather API (ERA5 reanaliz) ve Elevation API (Copernicus DEM GLO-90).
- **OpenStreetMap (ODbL)** — Harita altlığı: *© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)*.
- **Copernicus Sentinel-2 / USGS Landsat 8-9** — LST (termal bant) ve NDVI için açık kamusal uydu verisi metodoloji referansı. Pilot veri setindeki LST/NDVI değerleri, bu verilere dayalı kentsel ısı adası çalışmalarında raporlanan aralıklardan derlenmiş **temsili** değerlerdir; sahaya özgü uzaktan algılama analizinin yerini tutmaz.

## ⚠️ Sınırlılıklar

- Model bir ön eleme aracıdır; katsayılar literatür aralıklarına dayalı şeffaf varsayımlardır ve yerel kalibrasyon gerektirir.
- Pilot kapsamı (~25 km) dışındaki noktalarda LST/NDVI bilinmez → `GRAY` (veya mühendis girdisi).
- Canlı iklim verisi son tam yılı temsil eder; 90 m DEM mikro-topoğrafyayı yakalayamaz.
- Toprak kirliliği, altyapı hatları, mülkiyet ve imar değerlendirilmez; **saha etüdü zorunludur**.

## 🧰 Teknoloji Yığını (%100 açık kaynak)

**Backend:** Python 3.11+, FastAPI (MIT), Pydantic v2 (MIT), Uvicorn (BSD-3), NumPy (BSD-3), HTTPX (BSD-3), pytest (MIT)
**Frontend:** React (MIT), Vite (MIT), TypeScript (Apache-2.0), Tailwind CSS (MIT), Leaflet (BSD-2), Recharts (MIT), Lucide (ISC)

> Harita doğrudan Leaflet ile kuruldu; `react-leaflet` paketi Hippocratic lisanslı olduğu için (MIT/BSD/Apache değil) bilinçli olarak kullanılmadı.

## 📄 Lisans

[MIT](LICENSE) — Copyright (c) 2026 **Nexorion**
