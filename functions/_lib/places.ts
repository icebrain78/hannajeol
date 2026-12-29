// 구글 Places(신규) 텍스트 검색으로 장소 ID와 좌표만 받는다. 좌표는 약관상 최대 30일까지 임시 저장 가능하므로 7일만 둔다.
import { save, spend } from "./cache";
import type { Env } from "./cache";

export interface Geo {
  placeId: string;
  lat: number;
  lng: number;
}

const DAY = 60 * 60 * 24;

async function search(env: Env, name: string, regionLabel: string, lang: string): Promise<Geo | null> {
  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": env.GOOGLE_MAPS_API_KEY,
      "X-Goog-FieldMask": "places.id,places.location", // 필요한 필드만
    },
    body: JSON.stringify({ textQuery: `${name} ${regionLabel}`, languageCode: lang, pageSize: 1 }),
  });
  if (!res.ok) throw new Error(`places ${res.status}`);
  const j = (await res.json()) as { places?: { id: string; location: { latitude: number; longitude: number } }[] };
  const p = j.places?.[0];
  return p ? { placeId: p.id, lat: p.location.latitude, lng: p.location.longitude } : null;
}

/** 한 칸의 후보들을 한 묶음으로 저장해 KV 쓰기를 줄인다. allowFetch가 false면 저장분만 쓴다. */
export async function lookupGeos(
  env: Env,
  key: string,
  places: { id: string; name: string }[],
  regionLabel: string,
  lang: string,
  mode: string,
  allowFetch: boolean,
): Promise<(Geo | null)[]> {
  const bundleKey = `geo3:${key}`;
  const found: Record<string, Geo | null> = ((await env.CACHE.get(bundleKey, "json")) as Record<string, Geo | null> | null) ?? {};
  // 이전 형식(장소별 저장)의 남은 값도 쓴다
  for (const p of places) {
    if (p.id in found) continue;
    const old = (await env.CACHE.get(`geo:${mode}:${p.id}`, "json")) as { geo: Geo | null } | null;
    if (old) found[p.id] = old.geo;
  }
  const missing = places.filter((p) => !(p.id in found));
  if (missing.length && allowFetch && env.GOOGLE_MAPS_API_KEY) {
    try {
      // 좌표는 30일 넘게 남지 않도록, 빠진 곳이 있으면 현재 후보를 모두 새로 받는다
      await spend(env, "google", places.length);
      const fresh = await Promise.all(places.map((p) => search(env, p.name, regionLabel, lang)));
      places.forEach((p, i) => (found[p.id] = fresh[i]!));
      await save(env, bundleKey, JSON.stringify(Object.fromEntries(places.map((p) => [p.id, found[p.id]]))), DAY * 7);
    } catch {
      /* 한도 도달·오류 시 좌표 없이 진행(순서는 칸 기준) */
    }
  }
  return places.map((p) => found[p.id] ?? null);
}
