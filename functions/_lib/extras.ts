// 코스에 덧붙이는 외부 정보: 영업 상태(구글 Places), 날씨(Open-Meteo), 행사·볼거리(한국관광공사 TourAPI).
// 어느 것이 실패해도 코스는 그대로 보여준다.
import { cached, spend } from "./cache";
import type { Env } from "./cache";
import { nearby, pickWeather } from "./parse";
import type { Daily, RawTour, TourItem, Weather } from "./parse";

const HOUR = 3600;
const EVENT_KM = 30;

/** 영업 상태는 약관상 저장하지 않고 열 때마다 조회한다. 확인하지 못하면 null. */
export async function businessStatus(env: Env, placeId: string): Promise<string | null> {
  if (!env.GOOGLE_MAPS_API_KEY) return null;
  try {
    const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
      headers: { "X-Goog-Api-Key": env.GOOGLE_MAPS_API_KEY, "X-Goog-FieldMask": "businessStatus" },
    });
    if (!res.ok) return null;
    return ((await res.json()) as { businessStatus?: string }).businessStatus ?? null;
  } catch {
    return null;
  }
}

/** 하루 상한 안에서 확인 가능한 개수만큼 예약한다 */
export async function reserveStatus(env: Env, n: number): Promise<boolean> {
  try {
    await spend(env, "gstatus", n);
    return true;
  } catch {
    return false;
  }
}

export async function fetchWeather(env: Env, lat: number, lng: number, date: string): Promise<Weather | null> {
  try {
    const la = lat.toFixed(1);
    const lo = lng.toFixed(1);
    const { data } = await cached<Daily>(
      env,
      `wx2:${la},${lo}`,
      async () => {
        const q = new URLSearchParams({ latitude: la, longitude: lo, daily: "weather_code,precipitation_probability_max,temperature_2m_max,temperature_2m_min", timezone: "auto", forecast_days: "16" });
        const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
        if (!res.ok) throw new Error(`weather ${res.status}`);
        return ((await res.json()) as { daily: Daily }).daily;
      },
      HOUR * 3,
    );
    return pickWeather(data, date);
  } catch {
    return null;
  }
}

async function tour(env: Env, op: string, params: Record<string, string>): Promise<RawTour[]> {
  const q = new URLSearchParams({ serviceKey: env.TOUR_API_KEY!, MobileOS: "ETC", MobileApp: "hannajeol", _type: "json", ...params });
  const res = await fetch(`https://apis.data.go.kr/B551011/KorService2/${op}?${q}`);
  if (!res.ok) throw new Error(`tour ${res.status}`);
  const j = (await res.json()) as { response?: { header?: { resultCode?: string }; body?: { items?: { item?: RawTour[] } | "" } } };
  if (j.response?.header?.resultCode !== "0000") throw new Error("tour result");
  const items = j.response.body?.items;
  return items ? (items.item ?? []) : [];
}

export async function fetchTour(env: Env, at: { lat: number; lng: number }, date: string): Promise<{ events: TourItem[]; spots: TourItem[] }> {
  const none = { events: [], spots: [] };
  if (!env.TOUR_API_KEY) return none;
  const [events, spots] = await Promise.all([
    cached(env, `tour:ev:${date}`, () => tour(env, "searchFestival2", { eventStartDate: date.replaceAll("-", ""), numOfRows: "500", pageNo: "1" }), HOUR * 24)
      .then((r) => nearby(r.data, at, EVENT_KM, date))
      .catch(() => []),
    cached(env, `tour:sp:${at.lat.toFixed(2)},${at.lng.toFixed(2)}`, () => tour(env, "locationBasedList2", { mapX: String(at.lng), mapY: String(at.lat), radius: "5000", contentTypeId: "12", numOfRows: "30", pageNo: "1" }), HOUR * 24 * 7)
      .then((r) => nearby(r.data, at, 5))
      .catch(() => []),
  ]);
  return { events, spots };
}
