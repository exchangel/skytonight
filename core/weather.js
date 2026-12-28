// hourly forecast from open-meteo. it needs no key and has the clouds in three layers: low and
// middle ones close the sky, thin high ones only hide faint galaxies. wind at 250 hPa (about 10 km
// up) is the jet stream. dust comes from the air quality forecast and may be missing

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const AIR_QUALITY_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';

const FORECAST_VARS = [
  'temperature_2m',
  'relative_humidity_2m',
  'dew_point_2m',
  'precipitation_probability',
  'cloud_cover',
  'cloud_cover_low',
  'cloud_cover_mid',
  'cloud_cover_high',
  'visibility',
  'wind_speed_10m',
  'wind_gusts_10m',
  'wind_speed_250hPa',
];

const AIR_VARS = ['aerosol_optical_depth', 'dust'];

// 7 nights and the morning after
export const FORECAST_DAYS = 9;

const RETRY_DELAYS = [2000, 6000];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// when open-meteo is busy it sometimes sends plain text with status 200, so read text first
async function getJson(url, fetchImpl) {
  let lastError;
  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    if (attempt > 0) await sleep(RETRY_DELAYS[attempt - 1]);
    try {
      const res = await fetchImpl(url);
      const body = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.slice(0, 120)}`);
      try {
        return JSON.parse(body);
      } catch {
        throw new Error(`Geçersiz yanıt: ${body.slice(0, 120)}`);
      }
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Hava servisine ulaşılamadı (${new URL(url).host}): ${lastError.message}`);
}

// fetchImpl is for the tests
export async function fetchWeather(lat, lon, { fetchImpl = fetch } = {}) {
  // one past day, or after midnight the evening would be missing
  const common = `latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&timezone=auto&timeformat=unixtime&past_days=1`;
  const forecastUrl = `${FORECAST_URL}?${common}&hourly=${FORECAST_VARS.join(',')}&forecast_days=${FORECAST_DAYS}`;
  const airUrl = `${AIR_QUALITY_URL}?${common}&hourly=${AIR_VARS.join(',')}&forecast_days=5`;

  // the forecast still works without the air quality
  const [forecast, air] = await Promise.allSettled([getJson(forecastUrl, fetchImpl), getJson(airUrl, fetchImpl)]);
  if (forecast.status === 'rejected') throw forecast.reason;

  return normalizeWeather(forecast.value, air.status === 'fulfilled' ? air.value : null);
}

export function normalizeWeather(forecast, air) {
  const h = forecast.hourly;
  const airByTime = new Map();
  if (air && air.hourly) {
    air.hourly.time.forEach((t, i) => {
      airByTime.set(t, { aod: air.hourly.aerosol_optical_depth[i], dust: air.hourly.dust[i] });
    });
  }

  const hours = h.time.map((t, i) => {
    const aq = airByTime.get(t) || {};
    return {
      time: new Date(t * 1000),
      temp: h.temperature_2m[i],
      rh: h.relative_humidity_2m[i],
      dew: h.dew_point_2m[i],
      pop: h.precipitation_probability[i] ?? 0,
      cloud: h.cloud_cover[i],
      low: h.cloud_cover_low[i],
      mid: h.cloud_cover_mid[i],
      high: h.cloud_cover_high[i],
      visibility: h.visibility[i],
      wind: h.wind_speed_10m[i],
      gust: h.wind_gusts_10m[i],
      jet: h.wind_speed_250hPa[i],
      aod: aq.aod ?? null,
      dust: aq.dust ?? null,
    };
  }).filter((r) => r.cloud != null);

  return {
    timezone: forecast.timezone,
    utcOffsetSeconds: forecast.utc_offset_seconds,
    elevation: forecast.elevation,
    fetchedAt: new Date(),
    hours,
  };
}

// nearest hour, at most 90 minutes away. by time and not by position, because hours without data are
// left out
export function weatherAt(weather, date) {
  if (!weather || !weather.hours.length) return null;
  if (!weather._byHour) {
    Object.defineProperty(weather, '_byHour', { value: new Map(weather.hours.map((r) => [Math.round(r.time.getTime() / 3600e3), r])) });
  }
  const hour = date.getTime() / 3600e3;
  const rec = weather._byHour.get(Math.round(hour));
  if (!rec || Math.abs(rec.time.getTime() - date.getTime()) > 90 * 60000) return null;
  return rec;
}
