// KV 캐시 헬퍼: 주간 데이터이므로 기본 TTL 7일. GenRank 호출 한도를 아끼는 핵심 계층.
export interface Env {
  CACHE: KVNamespace;
  GENRANK_API_KEY: string;
}

const WEEK = 60 * 60 * 24 * 7;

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
