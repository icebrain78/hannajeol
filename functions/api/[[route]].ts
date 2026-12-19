import { Hono } from "hono";
import type { Env } from "../_lib/cache";

const app = new Hono<{ Bindings: Env }>().basePath("/api");

app.get("/health", (c) => c.json({ ok: true }));

// TODO(12/21): GenRank API 문서 확인 후 엔드포인트·필드에 맞춰 구현.
// 키는 반드시 서버(c.env.GENRANK_API_KEY)에서만 사용하고, 호출은 cached()로 감쌀 것.

// Hono 5에는 Pages 어댑터가 없어 Pages Functions 컨텍스트를 직접 연결한다.
export const onRequest: PagesFunction<Env> = (ctx) =>
  app.fetch(ctx.request, ctx.env, {
    waitUntil: (p) => ctx.waitUntil(p),
    passThroughOnException: () => ctx.passThroughOnException(),
    props: {},
  });
