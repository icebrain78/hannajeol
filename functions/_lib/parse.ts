// 날씨·관광 응답을 화면 값으로 바꾸는 순수 함수
import { haversineKm } from "./course.ts";

export interface Weather {
  rainPct: number;
  tMax: number;
  tMin: number;
  rainy: boolean;
}

export const RAINY_PCT = 60;

export interface Daily {
  time: string[];
  precipitation_probability_max: (number | null)[];
  temperature_2m_max: (number | null)[];
  temperature_2m_min: (number | null)[];
}

export function pickWeather(d: Daily, date: string): Weather | null {
  const i = d.time.indexOf(date);
  if (i < 0) return null; // 예보 범위(16일) 밖
  const rainPct = d.precipitation_probability_max[i];
  const tMax = d.temperature_2m_max[i];
  const tMin = d.temperature_2m_min[i];
  if (rainPct == null || tMax == null || tMin == null) return null;
  return { rainPct, tMax, tMin, rainy: rainPct >= RAINY_PCT };
}

export interface TourItem {
  title: string;
  addr: string;
  km: number;
  period?: string;
}

export interface RawTour {
  title?: string;
  addr1?: string;
  mapx?: string;
  mapy?: string;
  eventstartdate?: string;
  eventenddate?: string;
}

export function nearby(items: RawTour[], at: { lat: number; lng: number }, maxKm: number, date?: string): TourItem[] {
  const ymd = date?.replaceAll("-", "");
  const md = (s: string) => `${Number(s.slice(4, 6))}.${Number(s.slice(6, 8))}`;
  const out: TourItem[] = [];
  for (const it of items) {
    const lat = Number(it.mapy);
    const lng = Number(it.mapx);
    if (!it.title || !lat || !lng) continue;
    if (ymd && !(it.eventstartdate && it.eventenddate && it.eventstartdate <= ymd && ymd <= it.eventenddate)) continue;
    const km = haversineKm(at, { lat, lng });
    if (km > maxKm) continue;
    out.push({ title: it.title, addr: it.addr1 ?? "", km, period: ymd ? `${md(it.eventstartdate!)}~${md(it.eventenddate!)}` : undefined });
  }
  return out.sort((a, b) => a.km - b.km).slice(0, 3);
}

