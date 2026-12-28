// KV 캐시와 하루 호출 상한. GenRank·구글 호출은 모두 여기를 거친다.
export interface Env {
  CACHE: KVNamespace;
  GENRANK_API_KEY: string;
  GOOGLE_MAPS_API_KEY: string;
  GENRANK_DAILY_LIMIT?: string; // 기본 80 (기본 키 한도 100/일)
  GOOGLE_DAILY_LIMIT?: string; // 기본 120 (콘솔 할당량 150/일보다 낮게)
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

export async function cached<T>(
  env: Env,
  key: string,
  fetcher: () => Promise<T>,
  ttl = WEEK,
): Promise<{ data: T; hit: boolean }> {
  const hit = await env.CACHE.get(key, "json");
  if (hit !== null) return { data: hit as T, hit: true };
  const data = await fetcher();
  await env.CACHE.put(key, JSON.stringify(data), { expirationTtl: ttl });
  return { data, hit: false };
}

// 구글 할당량은 태평양 시간 자정에 초기화되므로 같은 기준으로 센다.
function pacificDay(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
}

export async function spend(env: Env, bucket: "genrank" | "google"): Promise<void> {
  const limit =
    bucket === "genrank"
      ? Number(env.GENRANK_DAILY_LIMIT ?? "80")
      : Number(env.GOOGLE_DAILY_LIMIT ?? "120");
  const key = `budget:${bucket}:${pacificDay()}`;
  const used = Number((await env.CACHE.get(key)) ?? "0");
  if (used >= limit) throw new AppError("BUDGET", `${bucket} 하루 호출 상한(${limit}건)에 도달`);
  await env.CACHE.put(key, String(used + 1), { expirationTtl: DAY * 2 });
}
