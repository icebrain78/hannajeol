/** @jsxImportSource hono/jsx */
import type { Child } from "hono/jsx";
import type { Mode } from "./cache";
import type { CoursePlan, Plan } from "./course";
import { PENALTY_KM_PER_MODEL } from "./course";
import type { RegionLite, Snapshot } from "./genrank";
import { SITE } from "./genrank";
import { mapsDirUrl, mapsSearchUrl } from "./links";
import { Credit, JpMap, KrMap } from "./maps";

export const MODE_LABEL: Record<Mode, string> = { kr: "국내", jp: "일본" };

export function Layout(props: { title: string; description: string; path: string; origin: string; noindex?: boolean; mode?: Mode; children?: Child }) {
  const url = props.origin + props.path;
  return (
    <html lang="ko">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title}</title>
        <meta name="description" content={props.description} />
        {props.noindex ? <meta name="robots" content="noindex" /> : null}
        <link rel="canonical" href={url} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={props.title} />
        <meta property="og:description" content={props.description} />
        <meta property="og:url" content={url} />
        <meta property="og:image" content={`${props.origin}/og.png`} />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="stylesheet" href="/style.css" />
      </head>
      <body>
        <div class="wrap">
          <header class="brand">
            <a href="/">한나절</a>
            <nav aria-label="지역 범위">
              <a href="/" aria-current={props.mode === "kr" ? "page" : undefined}>국내</a>
              <a href="/jp" aria-current={props.mode === "jp" ? "page" : undefined}>일본</a>
            </nav>
          </header>
          {props.children}
          <footer>
            <p>출처: GenRank.com</p>
            <p>AI 답변에 나온 곳을 모은 것이며 품질이나 영업 여부를 보증하지 않습니다. 방문 전에 영업시간을 확인하세요.</p>
          </footer>
        </div>
      </body>
    </html>
  );
}

export function Home(props: { mode: Mode; regions: RegionLite[] }) {
  const major = props.regions.filter((r) => r.level === "sido");
  const minor = props.regions.filter((r) => r.level !== "sido");
  const lang = props.mode === "jp" ? "ja" : "ko";
  const list = (rs: RegionLite[]) => (
    <ul class="regions">
      {rs.map((r) => (
        <li>
          <a href={`/${props.mode}/${r.slug}`}>{r.label}</a>
          {props.mode === "jp" && r.nameJa ? <span lang={lang} class="sub"> {r.nameJa}</span> : null}
        </li>
      ))}
    </ul>
  );
  return (
    <main>
      <p class="lead">
        {props.mode === "kr"
          ? "여러 AI가 이번 주 함께 든 곳으로 짠 하루 코스입니다. 지도에서 지역을 고르세요."
          : "일본어로 물었을 때 AI가 든 곳으로 짠 일본 도시 코스입니다. 지도에서 지역을 고르세요."}
      </p>
      {props.mode === "jp" ? <p class="note">일본은 월 1회 측정이라 최신 주와 시차가 있을 수 있습니다. 장소 이름은 일본어 원문입니다.</p> : null}
      {props.mode === "kr" ? <KrMap regions={props.regions} /> : <JpMap regions={props.regions} />}
      <details class="all">
        <summary>이름 목록으로 고르기 ({props.regions.length}곳)</summary>
        {major.length ? (
          <>
            <h2 class="sec">{props.mode === "kr" ? "시·도" : "주요 도시"}</h2>
            {list(major)}
          </>
        ) : null}
        {minor.length ? (
          <>
            <h2 class="sec">{props.mode === "kr" ? "시·군·구" : "도시"}</h2>
            {list(minor)}
          </>
        ) : null}
      </details>
      <Credit mode={props.mode} />
    </main>
  );
}

export interface RegionViewProps {
  mode: Mode;
  region: RegionLite;
  plan: Plan;
  spa: boolean;
  date: string;
  course: CoursePlan | null;
  snaps: Record<string, Snapshot | null>;
  geoLimited: boolean;
  errors: string[];
}

export function RegionPage(p: RegionViewProps) {
  const lang = p.mode === "jp" ? "ja" : "ko";
  const stops = p.course?.stops ?? [];
  const okAi = Math.max(0, ...Object.values(p.snaps).map((s) => s?.modelsOk ?? 0));
  const qs = (o: Record<string, string>) => new URLSearchParams({ plan: p.plan, spa: p.spa ? "1" : "0", d: p.date, ...o }).toString();
  const dir = mapsDirUrl(stops.map((s) => ({ name: s.place.name, placeId: s.geo?.placeId })));
  const weeks = [...new Set(Object.values(p.snaps).filter((s): s is Snapshot => !!s).map((s) => s.weekStart))];
  const used = [...new Set(stops.map((s) => s.slot.cat))];
  const hasSpa = p.region.cats.includes("places-bathhouses");
  return (
    <main>
      <h1>
        {p.region.label} 한나절
      </h1>
      <p class="sub">
        {weeks.length ? `${weeks.join(", ")} 주 측정 · ` : ""}AI {okAi || "여러"}종의 답에서 고른 곳
        {p.mode === "jp" && p.region.nameJa ? <span lang="ja"> · {p.region.nameJa}</span> : null}
      </p>

      <form class="opts" method="get" action={`/${p.mode}/${p.region.slug}`}>
        <label>
          길이
          <select name="plan">
            <option value="half" selected={p.plan === "half"}>한나절 (낮)</option>
            <option value="full" selected={p.plan === "full"}>하루 (저녁까지)</option>
          </select>
        </label>
        {hasSpa ? (
          <label>
            온천·사우나
            <select name="spa">
              <option value="1" selected={p.spa}>넣기</option>
              <option value="0" selected={!p.spa}>빼기</option>
            </select>
          </label>
        ) : null}
        <label>
          날짜
          <input type="date" name="d" value={p.date} />
        </label>
        <button type="submit">코스 다시 짜기</button>
      </form>

      {stops.length < 2 ? (
        <section class="state">
          <h2>코스를 짤 만큼 답이 모이지 않았습니다</h2>
          <p>
            {p.errors.length
              ? "GenRank 데이터를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요."
              : "이 지역은 이번 측정에서 카페·식당 답이 충분하지 않습니다. 다른 지역을 골라 보세요."}
          </p>
          <p><a href={p.mode === "kr" ? "/" : "/jp"}>지역 목록으로</a></p>
        </section>
      ) : (
        <>
          <ol class="course">
            {stops.map((s, i) => (
              <>
                <li>
                  <div class="t">{s.slot.time}</div>
                  <div>
                    <p class="slot">{s.slot.label}</p>
                    <h2 lang={lang}>{s.place.name}</h2>
                    <p class="meta">이번 측정에서 AI {p.snaps[s.slot.cat]?.modelsOk ?? okAi}종 중 {s.place.models}종이 언급</p>
                    <p class="acts">
                      <a href={mapsSearchUrl({ name: s.place.name, placeId: s.geo?.placeId })} rel="noopener">지도에서 열기</a>
                      {p.mode === "kr" ? (
                        <a href={`${SITE.kr}/e/${encodeURIComponent(s.place.slug)}`} rel="noopener">GenRank에서 보기</a>
                      ) : null}
                    </p>
                    {s.alts.length ? (
                      <p class="alts" lang={lang}>같은 칸의 다른 후보: {s.alts.map((a) => a.name).join(", ")}</p>
                    ) : null}
                  </div>
                </li>
                {i < stops.length - 1 && p.course?.legsKm[i] != null ? (
                  <li class="leg" style="display:block;border-top:0">다음 장소까지 직선 약 {p.course!.legsKm[i]!.toFixed(1)}km</li>
                ) : null}
              </>
            ))}
          </ol>

          <div class="actions">
            {dir ? <a class="btn main" href={dir} rel="noopener">전체 경로를 지도로 열기</a> : null}
            <a class="btn" href={`/ics/${p.mode}/${p.region.slug}.ics?${qs({})}`}>캘린더에 넣기 (.ics)</a>
          </div>

          <p class="note">
            {p.course?.optimized
              ? `같은 칸의 상위 후보 중 직선거리 합계가 짧은 조합을 골랐습니다(합계 약 ${p.course.totalKm!.toFixed(1)}km). 언급한 AI가 한 종 적은 후보는 ${PENALTY_KM_PER_MODEL}km 이동과 같은 비용으로 셉니다. 실제 도로·대중교통 경로가 아니라 직선거리 기준입니다.`
              : p.geoLimited
                ? "오늘의 위치 조회 한도에 도달해 이동 거리는 반영하지 못했고, AI 언급이 많은 순으로 짰습니다."
                : "일부 장소의 위치를 찾지 못해 이동 거리는 반영하지 못했고, AI 언급이 많은 순으로 짰습니다."}
            {" "}지도 경로는 모바일 브라우저에서 경유지가 3곳까지만 표시됩니다.
          </p>
          <p class="note">
            근거:{" "}
            {used.map((cat, i) => {
              const sn = p.snaps[cat];
              return sn ? (
                <>
                  {i ? " · " : ""}
                  <a href={`${SITE[p.mode]}/q/${sn.slug}`} rel="noopener" lang={lang}>{sn.questionText}</a>
                </>
              ) : null;
            })}
            {" "}(GenRank.com)
          </p>
        </>
      )}
    </main>
  );
}

export function ErrorPage(props: { title: string; body: string }) {
  return (
    <main>
      <section class="state">
        <h2>{props.title}</h2>
        <p>{props.body}</p>
        <p><a href="/">처음으로</a></p>
      </section>
    </main>
  );
}
