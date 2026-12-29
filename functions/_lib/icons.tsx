// 선 아이콘(직접 그린 SVG). 이모지는 쓰지 않는다.
import type { Sky } from "./parse";

const SUN = "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M19 5l-1.4 1.4M6.4 17.6L5 19";
const CLOUD = "M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9.5A4.3 4.3 0 0 0 7 18z";
const PATHS = {
  sun: SUN,
  partly: "M8 3v1.5M3 8h1.5M4.5 4.5l1 1M11.5 4.5l-1 1M5.6 10.2a3 3 0 0 1 4.9-3.4M9 20h8a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8 12.7A3.7 3.7 0 0 0 9 20z",
  cloud: CLOUD,
  rain: "M7 15h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 6.5A4.3 4.3 0 0 0 7 15zM8 18l-1 3M13 18l-1 3M18 18l-1 3",
  snow: "M7 15h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 6.5A4.3 4.3 0 0 0 7 15zM8 19h.01M12 21h.01M16 19h.01",
  drop: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11z",
  temp: "M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0zM12 9v8",
  pin: "M12 21s7-6 7-11.500a7 7 0 0 0-14 0C5 15 12 21 12 21zM12 7.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5",
};

export const SKY_LABEL: Record<Sky, string> = { sun: "맑음", partly: "구름 조금", cloud: "흐림", rain: "비", snow: "눈" };

export function Icon(props: { name: keyof typeof PATHS; size?: number }) {
  const n = props.size ?? 18;
  return (
    <svg class="ico" width={n} height={n} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={PATHS[props.name]} />
    </svg>
  );
}
