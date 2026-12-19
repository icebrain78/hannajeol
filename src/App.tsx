import { useState } from "react";

type Tab = "diagnose" | "gap";

export default function App() {
  const [tab, setTab] = useState<Tab>("diagnose");
  return (
    <div className="app">
      <header>
        <h1>빈틈레이더</h1>
        <nav>
          <button className={tab === "diagnose" ? "on" : ""} onClick={() => setTab("diagnose")}>
            진단
          </button>
          <button className={tab === "gap" ? "on" : ""} onClick={() => setTab("gap")}>
            빈자리 지도
          </button>
        </nav>
      </header>
      <main>
        {tab === "diagnose" ? (
          <p>진단 화면 (업종·지역 선택 → AI 8곳 추천 결과) — 12/21 API 확인 후 구현</p>
        ) : (
          <p>빈자리 지도 (지역×업종 공백 점수) — 12/21 API 확인 후 구현</p>
        )}
      </main>
      <footer>출처: GenRank.com</footer>
    </div>
  );
}
