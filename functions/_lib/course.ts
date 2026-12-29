// 코스 엔진: 시간대 칸마다 후보를 고르고, 칸 순서를 지키면서 이동 거리가 짧은 조합을 찾는다.
// 순수 함수만 둔다(테스트 가능). 거리는 좌표 간 직선거리이며 실제 도로·대중교통 경로가 아니다.

export interface Place {
  id: string;
  slug: string;
  name: string;
  models: number;
  meanRank: number;
  answers4w?: number;
  trials4w?: number;
}
export interface Geo {
  placeId: string;
  lat: number;
  lng: number;
}
export interface Candidate {
  place: Place;
  geo?: Geo | null;
}
export interface SlotDef {
  id: string;
  cat: string;
  label: string;
  time: string;
  durMin: number;
}
export interface Stop {
  slot: SlotDef;
  place: Place;
  geo: Geo | null;
  alts: Place[];
}
export interface CoursePlan {
  stops: Stop[];
  optimized: boolean; // 모든 장소의 좌표가 있어 거리를 반영했는가
  totalKm: number | null;
  legsKm: (number | null)[]; // i번째 → i+1번째 직선거리
}

export const SLOTS: SlotDef[] = [
  { id: "cafe-am", cat: "places-cafes", label: "카페", time: "10:30", durMin: 60 },
  { id: "lunch", cat: "places-dining", label: "점심", time: "12:30", durMin: 75 },
  { id: "spa", cat: "places-bathhouses", label: "온천·사우나", time: "14:30", durMin: 90 },
  { id: "cafe-pm", cat: "places-cafes", label: "오후 카페", time: "16:30", durMin: 60 },
  { id: "dinner", cat: "places-dining", label: "저녁", time: "18:30", durMin: 90 },
];

export type Plan = "half" | "full";

export function slotsFor(plan: Plan, spa: boolean): SlotDef[] {
  return SLOTS.filter((s) => (s.id !== "spa" || spa) && (plan === "full" || s.id !== "dinner"));
}

// 합의가 한 단계 낮은 후보를 고르는 비용 = 이동 2km. 값은 임의 설정이며 화면에 공개한다.
export const PENALTY_KM_PER_MODEL = 2;

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function chooseCourse(slots: SlotDef[], pools: Record<string, Candidate[]>, penaltyKm = PENALTY_KM_PER_MODEL): CoursePlan {
  // 같은 종류 칸이 후보 수보다 많으면 뒤쪽 칸을 뺀다(같은 장소를 두 번 쓰지 않기 위해).
  const count: Record<string, number> = {};
  const active = slots.filter((s) => {
    count[s.cat] = (count[s.cat] ?? 0) + 1;
    return count[s.cat] <= (pools[s.cat]?.length ?? 0);
  });
  if (active.length === 0) return { stops: [], optimized: false, totalKm: null, legsKm: [] };

  const maxModels: Record<string, number> = {};
  for (const s of active) maxModels[s.cat] = Math.max(...pools[s.cat].map((c) => c.place.models));

  const best = { picks: [] as Candidate[], cost: Infinity };
  const chosen: Candidate[] = [];
  const rec = (i: number, cost: number) => {
    if (cost >= best.cost) return;
    if (i === active.length) {
      best.picks = chosen.slice();
      best.cost = cost;
      return;
    }
    const s = active[i];
    for (const cand of pools[s.cat]) {
      if (chosen.some((c) => c.place.id === cand.place.id)) continue;
      let add = (maxModels[s.cat] - cand.place.models) * penaltyKm;
      const prev = chosen[i - 1];
      if (prev?.geo && cand.geo) add += haversineKm(prev.geo, cand.geo);
      chosen[i] = cand;
      rec(i + 1, cost + add);
      chosen.length = i;
    }
  };
  rec(0, 0);

  const used = new Set(best.picks.map((c) => c.place.id));
  const stops: Stop[] = best.picks.map((c, i) => ({
    slot: active[i],
    place: c.place,
    geo: c.geo ?? null,
    alts: pools[active[i].cat].filter((x) => !used.has(x.place.id)).map((x) => x.place).slice(0, 2),
  }));
  const legsKm: (number | null)[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i].geo;
    const b = stops[i + 1].geo;
    legsKm.push(a && b ? haversineKm(a, b) : null);
  }
  const optimized = stops.length >= 2 && stops.every((s) => s.geo);
  const totalKm = optimized ? legsKm.reduce<number>((x, y) => x + (y ?? 0), 0) : null;
  return { stops, optimized, totalKm, legsKm };
}
