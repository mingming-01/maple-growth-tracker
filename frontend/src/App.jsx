import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";

const AdminDashboard = lazy(() => import("./components/admin/AdminDashboard.jsx"));
import { getCharacter, getCharacterProfile, getHistory } from "./services/api.js";
import FavoriteCharacters from "./features/home/FavoriteCharacters.jsx";
import GrowthHome from "./features/home/GrowthHome.jsx";
import {
  readTrackerState,
  saveTrackerState,
  readFavorites,
  saveFavorites,
  favoriteKey,
  MAX_FAVORITE_CHARACTERS
} from "./lib/storage.js";

function readRouteFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, "").split(/[?&]/, 1)[0];
  const routes = {
    "": "overview",
    dashboard: "overview",
    character: "overview",
    insight: "overview",
    growth: "growth",
    details: "details",
    analytics: "analytics",
    history: "history",
    comparison: "comparison",
    admin: "admin"
  };
  return routes[raw] || "overview";
}

function readDetailTabFromHash() {
  const params = new URLSearchParams(window.location.hash.split("?")[1] || "");
  const tab = params.get("tab");
  return ["stats","equipment","symbols","skills","link","union"].includes(tab) ? tab : "stats";
}

function routeHash(route) {
  return route === "overview" ? "#/" : `#/${route}`;
}


function App() {
  const restored = useMemo(() => readTrackerState(), []);
  const [name,setName] = useState(restored?.character?.characterName || "");
  const [character,setCharacter] = useState(restored?.character || null);
  const [profileRevision,setProfileRevision] = useState(0);
  const [history,setHistory] = useState(Array.isArray(restored?.history) ? restored.history : []);
  const [growthMetrics,setGrowthMetrics] = useState(restored?.growthMetrics || null);
  const [analysisPeriod,setAnalysisPeriod] = useState(() => ({
    days:[7,30,90].includes(Number(restored?.historyRange)) ? Number(restored.historyRange) : 7,
    history:Array.isArray(restored?.displayHistory) ? restored.displayHistory : (Array.isArray(restored?.history) ? restored.history : []),
    summary:restored?.periodSummary || null,
    metrics:restored?.periodMetrics || restored?.growthMetrics || null
  }));
  const [openNavMenu,setOpenNavMenu] = useState(null);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState("");
  const [historyWarning,setHistoryWarning] = useState("");
  const [lastSearched,setLastSearched] = useState("");
  const [favorites,setFavorites] = useState(() => readFavorites());
  const [favoriteFeedback,setFavoriteFeedback] = useState("");
  const [exporting,setExporting] = useState("");
  const [shareOpen,setShareOpen] = useState(false);
  const [view,setView] = useState(() => readRouteFromHash());
  const [detailTab,setDetailTab] = useState(() => readDetailTabFromHash());
  const [comparisonState,setComparisonState] = useState(restored?.comparison || null);
  const resultRef = useRef(null);

  useEffect(() => {
    const syncView = () => {
      setView(readRouteFromHash());
      setDetailTab(readDetailTabFromHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange",syncView);
    return () => window.removeEventListener("hashchange",syncView);
  },[]);

  useEffect(() => {
    if (!shareOpen) return undefined;
    const closeOnOutsideClick = event => {
      if (!event.target?.closest?.(".mgt-share-menu-wrap")) setShareOpen(false);
    };
    const closeOnEscape = event => {
      if (event.key === "Escape") setShareOpen(false);
    };
    document.addEventListener("pointerdown",closeOnOutsideClick);
    document.addEventListener("keydown",closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown",closeOnOutsideClick);
      document.removeEventListener("keydown",closeOnEscape);
    };
  },[shareOpen]);

  const isFavorite = useMemo(() => {
    if (!character) return false;
    const current = {ocid:String(character.ocid || ""),name:character.characterName,worldName:character.worldName || ""};
    return favorites.some(item => favoriteKey(item) === favoriteKey(current));
  },[favorites,character]);

  const persistPatch = useCallback(patch => {
    saveTrackerState(patch);
    if (Object.prototype.hasOwnProperty.call(patch || {}, "comparison")) {
      setComparisonState(patch.comparison || null);
    }
  },[]);

  useEffect(() => {
    if (!character) return;
    persistPatch({character,history});
  },[character,history,persistPatch]);

  function openAdmin(event) {
    event?.preventDefault?.();
    if (window.location.hash !== routeHash("admin")) window.location.hash = routeHash("admin");
    setView("admin");
  }

  function closeAdmin() {
    if (window.location.hash !== routeHash("overview")) window.location.hash = routeHash("overview");
    setView("overview");
  }

  const onStatsLoaded = useCallback(data => {
    setCharacter(previous => {
      if (!previous) return previous;
      const statSource = Array.isArray(data?.sources)
        ? data.sources.find(source => source?.id === "stat")
        : null;
      const currentCombatPower = statSource?.combatPower ?? data?.combatPower ?? null;
      const next = {
        ...previous,
        currentCombatPower: currentCombatPower ?? previous.currentCombatPower ?? null,
        bestCombatPower: data?.bestCombatPower ?? previous.bestCombatPower ?? null,
        bestCombatPowerObservedAt: data?.bestCombatPowerObservedAt ?? previous.bestCombatPowerObservedAt ?? null,
        bestPresetCombination: data?.bestPresetCombination ?? previous.bestPresetCombination ?? null
      };
      return next;
    });
  },[]);

  async function selectAnalysisPeriod(value) {
    const days = [7, 30, 90].includes(Number(value)) ? Number(value) : 7;
    if (days === 7) {
      const next = { days: 7, history: history || [], summary: null, metrics: growthMetrics };
      setAnalysisPeriod(next);
      persistPatch({
        historyRange: 7,
        displayHistory: history || [],
        historyRangeStatus: null,
        periodSummary: null,
        periodMetrics: null,
        growthMetrics
      });
      return next;
    }
    const { loadGrowthPeriod } = await import("./features/growth/GrowthDashboard.jsx");
    const loaded = await loadGrowthPeriod(character, days);
    const next = { days, history: loaded.history, summary: loaded.summary, metrics: loaded.metrics };
    setAnalysisPeriod(next);
    persistPatch({
      historyRange: days,
      displayHistory: loaded.history,
      historyRangeStatus: loaded.rangeStatus,
      periodSummary: loaded.summary,
      periodMetrics: loaded.metrics
    });
    return next;
  }

  async function searchName(query, { refresh = false } = {}) {
    const target = String(query || "").trim();
    if (!target || loading) return;
    setName(target);
    setLoading(true);
    setError("");
    setHistoryWarning("");
    setLastSearched("");
    try {
      const profile = await getCharacterProfile(target, {refresh});
      const initialCharacter = {
        ...profile,
        ranking: null,
        worldRanking: null,
        jobWorldRanking: null,
        jobRanking: null,
        rankingDataStatus: "pending",
        rankingDate: null,
        rankingApiStatuses: {},
        rankingApiDiagnostics: {},
        rankingWarnings: [],
        currentCombatPower: null,
        bestCombatPower: null,
        bestCombatPowerObservedAt: null,
        bestPresetCombination: null,
      };
      setProfileRevision(revision => revision + 1);
      setCharacter(initialCharacter);
      setHistory([]);
      setGrowthMetrics(null);
      setAnalysisPeriod({days:7,history:[],summary:null,metrics:null});
      setComparisonState(null);
      setLastSearched(new Date().toLocaleTimeString("ko-KR",{hour:"2-digit",minute:"2-digit"}));

      const [characterOutcome, historyOutcome] = await Promise.all([
        getCharacter(target,{refresh,reuseProfile:true})
          .then(value => ({value}))
          .catch(error => ({error})),
        getHistory(target,{refresh,ocid:profile.ocid})
          .then(value => ({value}))
          .catch(error => ({error}))
      ]);
      const nextCharacter = characterOutcome.value || {
        ...initialCharacter,
        rankingDataStatus: "unavailable",
      };
      const historyResult = historyOutcome.value || {
        history:[],dataStatus:"unavailable",historyStatus:"unavailable"
      };
      const warnings = [];
      if (characterOutcome.error) {
        warnings.push("기본 프로필은 표시하지만 랭킹과 전투력은 아직 조회하지 못했습니다.");
      }
      if (historyOutcome.error) {
        warnings.push(historyOutcome.error.message || "성장 기록을 조회하지 못했습니다. 기본 프로필은 표시합니다.");
      }
      setHistoryWarning(warnings.join(" "));
      const records = Array.isArray(historyResult.history) ? historyResult.history : [];
      const serverMetrics = historyResult.metrics || null;
      const serverSummary = historyResult.periodSummary || null;
      nextCharacter.historyStatus = historyResult.historyStatus || null;
      nextCharacter.historyDataStatus = historyResult.dataStatus || null;
      nextCharacter.historyDataAsOf = historyResult.dataAsOf || null;
      nextCharacter.historyStorage = historyResult.historyStorage || null;
      setCharacter(nextCharacter);
      setHistory(records);
      setGrowthMetrics(serverMetrics);
      setAnalysisPeriod({days:7,history:records,summary:serverSummary,metrics:serverMetrics});
      // Character and history are persisted by the state-change effect above.
      persistPatch({
        aiAnalysis:null,
        aiInsights:null,
        comparison:null,
        historyRange:7,
        displayHistory:records,
        historyRangeStatus:null,
        periodSummary:serverSummary,
        growthMetrics:serverMetrics,
        periodMetrics:null
      });
    } catch (requestError) {
      setError(requestError.message || "캐릭터 정보를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSearch(event) {
    event.preventDefault();
    await searchName(name);
  }

  async function refreshCurrent() {
    if (character?.characterName) await searchName(character.characterName,{refresh:true});
  }

  function toggleFavorite() {
    if (!character) return;
    const current = {
      ocid:String(character.ocid || ""),
      name:character.characterName,
      worldName:character.worldName || ""
    };
    const exists = favorites.some(item => favoriteKey(item) === favoriteKey(current));
    const next = exists
      ? favorites.filter(item => favoriteKey(item) !== favoriteKey(current))
      : [current,...favorites].slice(0,MAX_FAVORITE_CHARACTERS);
    if (!exists && favorites.length >= MAX_FAVORITE_CHARACTERS) {
      setFavoriteFeedback(`관심 캐릭터는 최대 ${MAX_FAVORITE_CHARACTERS}명까지 저장할 수 있습니다.`);
      return;
    }
    if (!saveFavorites(next)) {
      setFavoriteFeedback("브라우저 저장소를 사용할 수 없어 관심 캐릭터를 저장하지 못했습니다.");
      return;
    }
    setFavorites(next);
    setFavoriteFeedback(exists ? `${current.name} 캐릭터를 관심 목록에서 제거했습니다.` : `${current.name} 캐릭터를 관심 목록에 저장했습니다.`);
  }

  function removeFavorite(item) {
    const next = favorites.filter(saved => favoriteKey(saved) !== favoriteKey(item));
    if (!saveFavorites(next)) {
      setFavoriteFeedback("관심 캐릭터를 제거하지 못했습니다.");
      return;
    }
    setFavorites(next);
    setFavoriteFeedback(item.name+" 캐릭터를 관심 목록에서 제거했습니다.");
  }

  async function exportImage() {
    if (!resultRef.current) return;
    setExporting("image");
    try {
      const { default: html2canvas } = await import("html2canvas");
      const canvas = await html2canvas(resultRef.current,{
        backgroundColor:"#10101a",
        scale:2,
        useCORS:true,
        ignoreElements:element => element.dataset?.exportIgnore === "true"
      });
      const link = document.createElement("a");
      link.download = "maple-growth-"+(character?.characterName || "character")+".png";
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch (exportError) {
      setError(exportError.message || "이미지 저장 중 오류가 발생했습니다.");
    } finally {
      setExporting("");
    }
  }

  async function exportPdf() {
    if (!resultRef.current) return;
    setExporting("pdf");
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf")
      ]);
      const canvas = await html2canvas(resultRef.current,{
        backgroundColor:"#10101a",
        scale:2,
        useCORS:true,
        ignoreElements:element => element.dataset?.exportIgnore === "true"
      });
      const imageData = canvas.toDataURL("image/png");
      const pdf = new jsPDF({orientation:"portrait",unit:"mm",format:"a4"});
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 10;
      const availableWidth = pageWidth - margin * 2;
      const imageHeight = canvas.height * availableWidth / canvas.width;
      let heightLeft = imageHeight;
      let position = margin;
      pdf.addImage(imageData,"PNG",margin,position,availableWidth,imageHeight);
      heightLeft -= pageHeight - margin * 2;
      while (heightLeft > 0) {
        position = -(imageHeight - heightLeft) + margin;
        pdf.addPage();
        pdf.addImage(imageData,"PNG",margin,position,availableWidth,imageHeight);
        heightLeft -= pageHeight - margin * 2;
      }
      pdf.save("maple-growth-"+(character?.characterName || "character")+".pdf");
    } catch (exportError) {
      setError(exportError.message || "PDF 저장 중 오류가 발생했습니다.");
    } finally {
      setExporting("");
    }
  }

  return (
    <div className="mgt-app-shell" data-testid="react-preview-ready">
      <header className="mgt-topbar">
        <a className="mgt-brand" href="/" aria-label="Maple Growth Tracker 메인">
          <span className="mgt-brand-mark">M</span>
          <span>MAPLE <b>GROWTH</b></span>
        </a>
        <nav className="mgt-nav" aria-label="주요 메뉴" onMouseLeave={() => setOpenNavMenu(null)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpenNavMenu(null); }}>
          {view === "admin" ? <a href="#/" onClick={event=>{event.preventDefault();closeAdmin();}}>개요</a> : <>
            <a href="#/" aria-current={view === "overview" ? "page" : undefined}>개요</a>
            <div className="mgt-nav-dropdown" data-open={openNavMenu === "growth"} onMouseEnter={() => setOpenNavMenu("growth")} onFocusCapture={() => setOpenNavMenu("growth")}>
              <a href="#/growth" aria-current={view === "growth" ? "page" : undefined} onClick={event => event.currentTarget.blur()}>성장 분석</a>
              <div className="mgt-nav-submenu">
                <a href="#/growth?section=summary" onClick={event => event.currentTarget.blur()}>성장 요약</a>
                <a href="#/growth?section=trend" onClick={event => event.currentTarget.blur()}>성장 추이</a>
                <a href="#/growth?section=timeline" onClick={event => event.currentTarget.blur()}>주요 성장 기록</a>
                <a href="#/growth?section=prediction" onClick={event => event.currentTarget.blur()}>레벨업 예상</a>
                <a href="#/growth?section=goal" onClick={event => event.currentTarget.blur()}>목표 레벨</a>
              </div>
            </div>
            <div className="mgt-nav-dropdown" data-open={openNavMenu === "details"} onMouseEnter={() => setOpenNavMenu("details")} onFocusCapture={() => setOpenNavMenu("details")}>
              <a href="#/details" aria-current={view === "details" ? "page" : undefined} onClick={event => event.currentTarget.blur()}>캐릭터 상세</a>
              <div className="mgt-nav-submenu">
                {[
                  ["stats","스탯"],["equipment","장비"],["symbols","심볼"],
                  ["skills","6차 / HEXA"],["link","링크 스킬"],["union","유니온"]
                ].map(([tab,label]) => <a key={tab} href={`#/details?tab=${tab}`} onClick={event => event.currentTarget.blur()}>{label}</a>)}
              </div>
            </div>
            <a href="#/analytics" aria-current={view === "analytics" ? "page" : undefined}>AI 리포트</a>
            <a href="#/history" aria-current={view === "history" ? "page" : undefined}>날짜별 기록</a>
            <a href="#/comparison" aria-current={view === "comparison" ? "page" : undefined}>캐릭터 비교</a>
          </>}
          <a href="#/admin" onClick={openAdmin} aria-current={view === "admin" ? "page" : undefined}>관리자</a>
        </nav>
      </header>

      <main className="mgt-page-content mgt-layout-container">
        {view === "admin" ? <Suspense fallback={<div className="mgt-loading" role="status"><span /> 관리자 화면을 불러오고 있습니다.</div>}><AdminDashboard onBack={closeAdmin} /></Suspense> : <>
        <section className="mgt-hero">
          <div>
            <div className="mgt-hero-label"><span /> 나의 메이플 성장 기록</div>
            <h1>캐릭터의 성장을<br /><em>기록하고 돌아보다.</em></h1>
            <p>레벨업부터 경험치 변화, 장비와 스탯까지. 내 캐릭터의 성장 과정을 한곳에서 살펴보세요.</p>
          </div>
          <div className="mgt-hero-ornament" aria-hidden="true">
            <span className="mgt-orbit mgt-orbit-one" />
            <span className="mgt-orbit mgt-orbit-two" />
            <span className="mgt-orbit-core">M</span>
            <i>✦</i><b>✧</b>
          </div>
        </section>

        <FavoriteCharacters favorites={favorites} current={character} onOpen={item => searchName(item.name)} onRemove={removeFavorite} />

        <section className="mgt-search-panel" aria-labelledby="mgt-search-title">
          <div className="mgt-search-heading">
            <div><span className="mgt-eyebrow">CHARACTER SEARCH</span><h2 id="mgt-search-title">캐릭터 찾기</h2></div>
          </div>
          <form className="mgt-search-form" onSubmit={handleSearch} data-testid="react-character-search">
            <label className="sr-only" htmlFor="react-character-name">캐릭터명</label>
            <input id="react-character-name" value={name} onChange={event=>setName(event.target.value)}
              placeholder="조회할 캐릭터명을 입력하세요" autoComplete="off" maxLength={30} />
            <button type="submit" disabled={loading || !name.trim()}>{loading ? "조회 중..." : "캐릭터 조회"} <span>→</span></button>
          </form>
          <div className="mgt-search-footnote">메이플스토리 캐릭터 이름을 입력해 주세요.</div>
          {error && <p className="mgt-error" role="alert">{error}</p>}
          {favoriteFeedback && <p className="mgt-feedback" role="status">{favoriteFeedback}</p>}
          {historyWarning && <p className="mgt-warning" role="status">{historyWarning}</p>}
        </section>

        {loading && <div className="mgt-loading" role="status"><span /> 캐릭터 정보를 불러오고 있습니다.</div>}

        {character && (
          <>
            <div className="mgt-result-toolbar">
              <span><i /> 조회 완료{lastSearched ? " · "+lastSearched : ""}</span>
              <div className="mgt-export-actions" data-export-ignore="true">
                <button type="button"
                  className={"mgt-icon-action mgt-favorite-icon-button " + (isFavorite ? "is-saved" : "")}
                  onClick={toggleFavorite} aria-pressed={isFavorite}
                  aria-label={isFavorite ? "관심 캐릭터 해제" : "관심 캐릭터 등록"}
                  title={isFavorite ? "관심 캐릭터 해제" : "관심 캐릭터 등록"}>
                  <span aria-hidden="true">{isFavorite ? "★" : "☆"}</span>
                </button>
                <button type="button" className="mgt-icon-action" onClick={refreshCurrent}
                  disabled={loading} aria-label="최신 정보 다시 조회" title="최신 정보 다시 조회">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M20 7v5h-5M4 17v-5h5" />
                    <path d="M6.2 9A7 7 0 0 1 18 6.5L20 12M4 12l2 5.5A7 7 0 0 0 17.8 15" />
                  </svg>
                </button>
                <div className="mgt-share-menu-wrap">
                  <button type="button" className="mgt-icon-action" onClick={() => setShareOpen(open => !open)}
                    aria-label="공유" aria-haspopup="menu" aria-expanded={shareOpen} title="공유">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="18" cy="5" r="3" />
                      <circle cx="6" cy="12" r="3" />
                      <circle cx="18" cy="19" r="3" />
                      <path d="m8.7 10.7 6.6-4.4M8.7 13.3l6.6 4.4" />
                    </svg>
                  </button>
                  {shareOpen && (
                    <div className="mgt-share-menu" role="menu" aria-label="공유 및 저장">
                      <button type="button" role="menuitem" onClick={() => { setShareOpen(false); exportImage(); }} disabled={!!exporting}>
                        <span aria-hidden="true">▧</span> {exporting === "image" ? "이미지 저장 중..." : "이미지 저장"}
                      </button>
                      <button type="button" role="menuitem" onClick={() => { setShareOpen(false); exportPdf(); }} disabled={!!exporting}>
                        <span aria-hidden="true">▤</span> {exporting === "pdf" ? "PDF 생성 중..." : "PDF 저장"}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div ref={resultRef} className="mgt-result-content">
              <GrowthHome
                character={character}
                profileRevision={profileRevision}
                history={history}
                metrics={growthMetrics}
                onStatsLoaded={onStatsLoaded}
                onHistoryChange={setHistory}
                onAnalysisPeriodChange={setAnalysisPeriod}
                onAnalysisPeriodSelect={selectAnalysisPeriod}
                onPersist={persistPatch}
                analysisPeriod={analysisPeriod}
                comparisonState={comparisonState}
                view={view}
                detailTab={detailTab}
              />
            </div>
          </>
        )}

        {!character && !loading && (
          <section className="mgt-empty-state">
            <span className="mgt-empty-emblem">✧</span>
            <span className="mgt-eyebrow">YOUR ADVENTURE LOG</span>
            <h2>성장 기록을 시작해 보세요.</h2>
            <p>캐릭터를 찾으면 프로필과 랭킹, 장비와 스탯, 성장 기록을 한눈에 볼 수 있어요.</p>
          </section>
        )}

        </>}
        <footer className="mgt-footer">
          <span>MAPLE GROWTH TRACKER</span>
          <span>나의 메이플 성장 기록</span>
          <a href="/admin/login">레거시 관리자 로그인</a>
        </footer>
      </main>
    </div>
  );
}

export default App;
