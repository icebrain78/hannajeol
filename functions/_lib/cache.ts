// KV 캐시와 하루 호출 상한. GenRank·구글 호출은 모두 여기를 거친다.
export interface Env {
  CACHE: KVNamespace;
  GENRANK_API_KEY: string;
  GOOGLE_MAPS_API_KEY: string;
  GOOGLE_DAILY_LIMIT?: string; // 기본 120 (콘솔 할당량 150/일보다 낮게)
  STATUS_DAILY_LIMIT?: string; // 영업 상태 조회, 기본 150
  TOUR_API_KEY?: string; // 한국관광공사 TourAPI (일반 인증키 Decoding)
}

export type Mode = "kr" | "jp";

export class AppError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const DAY = 60 * 60 * 24;
export const WEEK = DAY * 7;

/** KV 저장은 있으면 좋은 것이다. 하루 쓰기 한도(무료 1,000건)를 넘겨도 화면은 나와야 한다. */
export async function save(env: Env, key: string, value: string, ttl: number): Promise<void> {
  try {
    await env.CACHE.put(key, value, { expirationTtl: ttl });
  } catch {
    /* 저장 실패는 무시 */
  }
}

export async function cached<T>(
  env: Env,
  key: string,
  fetcher: () => Promise<T>,
  ttl = WEEK,
): Promise<{ data: T; hit: boolean }> {
  const hit = await env.CACHE.get(key, "json");
  if (hit !== null) return { data: hit as T, hit: true };
  const data = await fetcher();
  await save(env, key, JSON.stringify(data), ttl);
  return { data, hit: false };
}

// 구글 할당량은 태평양 시간 자정에 초기화되므로 같은 기준으로 센다.
function pacificDay(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
}

/**
 * 과금될 수 있는 구글 호출의 하루 상한. 세지 못하면(KV 쓰기 실패) 던져서 호출하지 않는다.
 * GenRank는 키 자체에 한도가 있어 따로 세지 않는다.
 */
export async function spend(env: Env, bucket: "google" | "gstatus", n = 1): Promise<void> {
  const limit = Number(bucket === "google" ? (env.GOOGLE_DAILY_LIMIT ?? "120") : (env.STATUS_DAILY_LIMIT ?? "150"));
  const key = `budget:${bucket}:${pacificDay()}`;
  const used = Number((await env.CACHE.get(key)) ?? "0");
  if (used + n > limit) throw new AppError("BUDGET", `${bucket} 하루 호출 상한(${limit}건)에 도달`);
  await env.CACHE.put(key, String(used + n), { expirationTtl: DAY * 2 });
}
