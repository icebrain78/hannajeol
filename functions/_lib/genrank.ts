// GenRank API v2 호출과 응답 축약. 원본 응답은 크므로(질문당 약 60~130KB) 필요한 필드만 저장한다.
import { AppError, cached, save, WEEK } from "./cache";
import type { Env, Mode } from "./cache";

const BASE = "https://www.genrank.com/api/v2";
export const LANG: Record<Mode, string> = { kr: "ko", jp: "ja" };
export const SITE: Record<Mode, string> = {
  kr: "https://www.genrank.com/ko-kr",
  jp: "https://www.genrank.com/ja-jp",
};
export const CATS = ["places-cafes", "places-dining", "places-bathhouses"] as const;

async function gr<T>(env: Env, path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${BASE}${path}?${new URLSearchParams(params)}`, {
    headers: { Authorization: `Bearer ${env.GENRANK_API_KEY}` },
  });
  if (!res.ok) {
    let code = `HTTP_${res.status}`;
    try {
      const b = (await res.json()) as { code?: string };
      if (b.code) code = b.code;
    } catch {
      /* 본문 없음 */
    }
    throw new AppError(code, `GenRank ${res.status} ${code}`);
  }
  return (await res.json()) as T;
}

export interface RegionLite {
  id: string;
  slug: string;
  level: string;
  nameKo: string;
  nameJa: string | null;
  label: string; // 같은 이름(예: 서구)을 구분하는 표시 이름. 상위 지역 이름을 앞에 붙인다
  labelJa: string | null;
  cats: string[];
}

interface RawRegions {
  regions: {
    id: string;
    parent_id: string | null;
    slug: string;
    level: string;
    name_ko: string | null;
    name_en: string | null;
    name_ja: string | null;
    leaves: { key: string; published: boolean }[];
  }[];
}

export async function fetchRegions(env: Env, mode: Mode): Promise<RegionLite[]> {
  const { data } = await cached(env, `regions:${mode}`, async () => {
    const raw = await gr<RawRegions>(env, "/regions", { language: LANG[mode] });
    const byId = new Map(raw.regions.map((r) => [r.id, r]));
    const out: RegionLite[] = [];
    for (const r of raw.regions) {
      const cats = r.leaves.filter((l) => l.published && (CATS as readonly string[]).includes(l.key)).map((l) => l.key);
      if (!cats.includes("places-cafes") || !cats.includes("places-dining")) continue;
      const nameKo = r.name_ko ?? r.name_en ?? r.slug;
      const parent = r.parent_id ? byId.get(r.parent_id) : undefined;
      const parentKo = parent && parent.name_ko && !nameKo.startsWith(parent.name_ko) ? parent.name_ko : "";
      const parentJa = parent && parent.name_ja && r.name_ja && !r.name_ja.startsWith(parent.name_ja) ? parent.name_ja : "";
      out.push({
        id: r.id,
        slug: r.slug,
        level: r.level,
        nameKo,
        nameJa: r.name_ja,
        label: parentKo ? `${parentKo} ${nameKo}` : nameKo,
        labelJa: r.name_ja ? `${parentJa}${parentJa ? " " : ""}${r.name_ja}` : null,
        cats,
      });
    }
    out.sort((a, b) => a.nameKo.localeCompare(b.nameKo, "ko"));
    return out;
  });
  return data;
}

export interface PlaceMention {
  id: string;
  slug: string;
  name: string;
  models: number; // 이 장소를 답에 낸 AI 수
  meanRank: number;
  answers4w: number; // 최근 4주 답 중 이 장소가 나온 수
  trials4w: number; // 최근 4주 답 수 (4주 자료가 없으면 0)
}

export interface Snapshot {
  slug: string;
  questionText: string;
  weekStart: string;
  measuredAt: string | null;
  modelsOk: number; // 이번 측정에서 답이 온 AI 수
  places: PlaceMention[]; // 많이 언급된 순
  sources: { title: string; url: string; domain: string }[];
}

interface RawResults {
  week_start: string;
  meta: { measured_at: string | null };
  question: { text: string; slug: string };
  cells_4w?: { cells: { entity_id: string; model_id: string; trials: number; mentions: number }[] };
  responses: {
    model_id: string;
    status: string;
    entities: { id: string; slug: string; name: string; rank: number; role: string }[];
    citations: { url: string; domain: string; title: string }[];
  }[];
}

/** 4주 누적 언급. 모델마다 답이 1개뿐이면(일본 월 측정) 비교할 것이 없어 0으로 둔다. */
function recent(raw: RawResults, id: string) {
  const cells = (raw.cells_4w?.cells ?? []).filter((c) => c.entity_id === id);
  if (!cells.some((c) => c.trials > 1)) return { answers4w: 0, trials4w: 0 };
  return { answers4w: cells.reduce((n, c) => n + c.mentions, 0), trials4w: cells.reduce((n, c) => n + c.trials, 0) };
}

export function summarize(raw: RawResults): Snapshot {
  const ok = raw.responses.filter((r) => r.status === "ok" && r.entities.length > 0);
  const acc = new Map<string, { slug: string; name: string; models: Set<string>; ranks: number[] }>();
  for (const r of ok) {
    for (const e of r.entities) {
      if (e.role && e.role !== "answer") continue;
      let a = acc.get(e.id);
      if (!a) acc.set(e.id, (a = { slug: e.slug, name: e.name, models: new Set(), ranks: [] }));
      a.models.add(r.model_id);
      a.ranks.push(e.rank);
    }
  }
  const places = [...acc.entries()]
    .map(([id, a]) => ({
      ...recent(raw, id),
      id,
      slug: a.slug,
      name: a.name,
      models: a.models.size,
      meanRank: a.ranks.reduce((x, y) => x + y, 0) / a.ranks.length,
    }))
    .sort((a, b) => b.models - a.models || a.meanRank - b.meanRank)
    .slice(0, 8);
  const seen = new Set<string>();
  const sources: Snapshot["sources"] = [];
  for (const r of ok) {
    for (const c of r.citations) {
      if (seen.has(c.url) || sources.length >= 3) continue;
      seen.add(c.url);
      sources.push({ title: c.title, url: c.url, domain: c.domain });
    }
  }
  return {
    slug: raw.question.slug,
    questionText: raw.question.text,
    weekStart: raw.week_start,
    measuredAt: raw.meta.measured_at,
    modelsOk: ok.length,
    places,
    sources,
  };
}

/**
 * 일주일마다 새로 받는다. 받지 못하면 지난 저장분(최대 8주)을 보여준다. 화면의 측정 주가 자료의 시점을 알려준다.
 * 지역당 KV 쓰기는 한 번이다.
 */
export async function fetchSnapshot(env: Env, mode: Mode, slug: string): Promise<Snapshot> {
  const key = `snap3:${mode}:${slug}`;
  const kept = (await env.CACHE.get(key, "json")) as { at: number; data: Snapshot } | null;
  if (kept && Date.now() - kept.at < WEEK * 1000) return kept.data;
  // 이전 형식의 저장분: snap2는 7일만 남으므로 그대로 쓴다
  const recentOld = kept ? null : ((await env.CACHE.get(`snap2:${mode}:${slug}`, "json")) as Snapshot | null);
  if (recentOld) return recentOld;
  try {
    const data = summarize(await gr<RawResults>(env, `/questions/${slug}/results`, { language: LANG[mode] }));
    await save(env, key, JSON.stringify({ at: Date.now(), data }), WEEK * 8);
    return data;
  } catch (e) {
    const old =
      kept?.data ??
      (await env.CACHE.get(`last:${mode}:${slug}`, "json")) ??
      (await env.CACHE.get(`snap:${mode}:${slug}`, "json"));
    if (old) return old as Snapshot;
    throw e;
  }
}
