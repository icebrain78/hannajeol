// 구글 Places(신규) 텍스트 검색으로 장소 ID와 좌표만 받는다. 좌표는 약관상 최대 30일까지 임시 저장 가능하므로 7일만 둔다.
import { cached, spend } from "./cache";
import type { Env } from "./cache";

export interface Geo {
  placeId: string;
  lat: number;
  lng: number;
}

const DAY = 60 * 60 * 24;

export async function lookupGeo(env: Env, key: string, name: string, regionLabel: string, lang: string): Promise<Geo | null> {
  try {
    const { data } = await cached<{ geo: Geo | null }>(
      env,
      `geo:${key}`,
      async () => {
        await spend(env, "google");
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
        return { geo: p ? { placeId: p.id, lat: p.location.latitude, lng: p.location.longitude } : null };
      },
      DAY * 7,
    );
    return data.geo;
  } catch {
    return null; // 한도 도달·오류 시 좌표 없이 진행(순서는 칸 기준)
  }
}
