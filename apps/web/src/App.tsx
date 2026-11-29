import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { homeFor, resolveRouteForAccount, isDemoResults } from "./lib/routing";
import { LangContext, useT, type LangCode } from "./lib/i18n";
import { applySwUpdate, useSwUpdate } from "./lib/pwa";
import { stopSpeaking } from "./lib/speech";
import { db } from "./lib/db";
import { syncNow } from "./lib/sync";
import { refreshSchemes } from "./lib/schemes";
import { refreshPostings } from "./lib/postings";
import Home from "./screens/Home";
import NewStudent from "./screens/NewStudent";
import Consent from "./screens/Consent";
import Cards from "./screens/Cards";
import Questions from "./screens/Questions";
import FactsScreen from "./screens/Facts";
import Results from "./screens/Results";
import CareerDetail from "./screens/CareerDetail";
import Teacher from "./screens/Teacher";
import Assess from "./screens/Assess";
import Game from "./screens/Game";
import Order from "./screens/Order";
import Rate from "./screens/Rate";
import ConfirmJob from "./screens/ConfirmJob";
import PublicProfile from "./screens/PublicProfile";
import Privacy from "./screens/Privacy";
import { scorePending } from "./lib/samples";
import Situation from "./screens/Situation";
import Talk from "./screens/Talk";
import { setXrayOn, xrayInitiallyOn } from "./lib/xray";
import { refreshAccount, useAccount } from "./lib/auth";
import SignIn from "./screens/SignIn";
import { BottomNav } from "./components/BottomNav";

// Camera (MediaPipe), zero-knowledge and chain code load only when these screens open, so the everyday
// student flow stays small on low-end phones.
const WorkSample = lazy(() => import("./screens/WorkSample"));
const Proof = lazy(() => import("./screens/Proof"));
const Funder = lazy(() => import("./screens/Funder"));
// Aim High screens (higher-study routes, readiness checks, practice).
const AimTrack = lazy(() => import("./screens/AimTrack"));
const AimQuiz = lazy(() => import("./screens/AimQuiz"));
// Decision X-ray panel, "How Disha decides" and the per-student map (graph).
const XRay = lazy(() => import("./components/XRay"));
const HowItDecides = lazy(() => import("./screens/HowItDecides"));
const GraphScreen = lazy(() => import("./screens/Graph"));
// Accounts, jobs, resumes and documents.
const Account = lazy(() => import("./screens/Account"));
const Jobs = lazy(() => import("./screens/Jobs"));
const Resume = lazy(() => import("./screens/Resume"));
const Docs = lazy(() => import("./screens/Docs"));
// Teacher courses, profiles and "who does what".
const Courses = lazy(() => import("./screens/Courses"));
const VoiceSettings = lazy(() => import("./screens/VoiceSettings"));
const DeviceCheck = lazy(() => import("./screens/DeviceCheck"));
const CourseScreen = lazy(() => import("./screens/Course"));
const CourseBuilder = lazy(() => import("./screens/CourseBuilder"));
const TeacherCourses = lazy(() => import("./screens/TeacherCourses"));
const TeacherProfile = lazy(() => import("./screens/TeacherProfile"));
const FindTeacher = lazy(() => import("./screens/FindTeacher"));
const StudentProfile = lazy(() => import("./screens/StudentProfile"));
const SchoolProfiles = lazy(() => import("./screens/SchoolProfiles"));
const BrowseProfiles = lazy(() => import("./screens/BrowseProfiles"));
const Roles = lazy(() => import("./screens/Roles"));
// Online classrooms: teachers make them, students ask to join.
const FindClass = lazy(() => import("./screens/FindClass"));
const Classrooms = lazy(() => import("./screens/Classrooms"));
const AdminPartners = lazy(() => import("./screens/AdminPartners"));
const ReviewTeachers = lazy(() => import("./screens/ReviewTeachers"));

export type Route =
  | { name: "home" }
  | { name: "new" }
  | { name: "situation"; id: string }
  | { name: "talk"; id: string }
  | { name: "how"; from?: Route }
  | { name: "graph"; id: string; from?: Route }
  | { name: "consent"; id: string }
  | { name: "cards"; id: string }
  | { name: "questions"; id: string }
  | { name: "facts"; id: string }
  | { name: "results"; id: string; tab?: "strengths" | "careers" | "schemes" | "opps" | "map" | "aim" }
  | { name: "career"; id: string; occ: string }
  | { name: "teacher" }
  | { name: "assess"; id: string; subskill: string }
  | { name: "game"; id: string; domain: string }
  | { name: "sample"; id: string; rubric: string }
  | { name: "order"; id: string }
  | { name: "rate"; id: string; mode: "taster" | "term" }
  | { name: "privacy"; id: string }
  | { name: "proof"; id: string }
  | { name: "funder" }
  | { name: "aimTrack"; id: string; track: string }
  | { name: "aimQuiz"; id: string; subject: string; mode: "check" | "practice"; track?: string }
  | { name: "account" }
  | { name: "voiceSettings" }
  | { name: "deviceCheck" }
  | { name: "jobs" }
  | { name: "resume"; id: string }
  | { name: "docs"; id: string }
  | { name: "courses" }
  | { name: "course"; courseId: string }
  | { name: "courseBuilder"; courseId?: string }
  | { name: "teacherCourses" }
  | { name: "teacherProfile"; teacherId?: string }
  | { name: "findTeacher" }
  | { name: "studentProfile"; id: string }
  | { name: "schoolProfiles" }
  | { name: "browseProfiles" }
  | { name: "roles" }
  | { name: "findClass" }
  | { name: "classrooms" };

export type Go = (r: Route) => void;

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

// The open screen is kept for this browser tab only (sessionStorage), so a refresh comes back to it.
// It holds only screen names and ids, never answers or names; closing the tab forgets it.
const ROUTE_KEY = "disha.route";
function savedRoute(): Route | null {
  try {
    const r = JSON.parse(sessionStorage.getItem(ROUTE_KEY) ?? "null") as Route | null;
    return r && typeof r === "object" && typeof r.name === "string" ? r : null;
  } catch { return null; }
}

export default function App() {
  // ?funder opens the funder dashboard directly (for a second screen in the demo).
  const [route, setRoute] = useState<Route>(() => (new URLSearchParams(location.search).has("funder") ? { name: "funder" } : savedRoute() ?? { name: "home" }));
  useEffect(() => {
    try { sessionStorage.setItem(ROUTE_KEY, JSON.stringify(route)); } catch { /* private mode */ }
  }, [route]);
  const account = useAccount();
  const accountRef = useRef(account);
  accountRef.current = account;
  const prevIdentity = useRef<string | undefined>(undefined);

  useEffect(() => {
    try {
      if (!history.state?.route) history.replaceState({ route }, "");
    } catch { /* ignore */ }
    const onPop = (e: PopStateEvent) => {
      const r = e.state?.route as Route | undefined;
      if (r && typeof r.name === "string") {
        stopSpeaking();
        const safe = resolveRouteForAccount(r, accountRef.current);
        if (safe.name !== r.name) {
          try { history.replaceState({ route: safe }, ""); } catch { /* ignore */ }
        }
        setRoute(safe);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A saved screen for a student who is no longer on this phone (removed, signed out) goes home instead of a blank page.
  useEffect(() => {
    const id = (route as { id?: string }).id;
    if (id) void db.students.get(id).then((s) => { if (!s) setRoute({ name: "home" }); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A buyer opening a job-confirmation link (#confirm=token, never in query/server logs) sees only that page.
  const [confirmToken, setConfirmToken] = useState(() =>
    new URLSearchParams(location.hash.replace(/^#/, "")).get("confirm") ?? new URLSearchParams(location.search).get("confirm"));
  const [publicSlug, setPublicSlug] = useState(() =>
    new URLSearchParams(location.hash.replace(/^#/, "")).get("public"));
  // A Disha reviewer opening ?review checks online teachers' proofs (needs the admin token, not a sign-in).
  const [reviewing, setReviewing] = useState(() => new URLSearchParams(location.search).has("review"));
  const [adminMode, setAdminMode] = useState(() => location.pathname.replace(/\/+$/, "") === "/admin");
  const [lang, setLangState] = useState<LangCode>(() => (read("disha.lang") as LangCode) || "ta");
  // Decision X-ray: ?xray=1 (or holding the logo) shows every decision as RULE / AI live, for demos.
  const [xray, setXray] = useState(xrayInitiallyOn);
  useEffect(() => {
    const toggle = () => setXray((on) => { setXrayOn(!on); return !on; });
    window.addEventListener("disha:xray-toggle", toggle);
    return () => window.removeEventListener("disha:xray-toggle", toggle);
  }, []);

  const setLang = (l: LangCode) => {
    setLangState(l);
    write("disha.lang", l);
    document.documentElement.lang = l;
  };

  // Clear saved route and history state whenever account id or role changes, and on sign-out.
  // Also redirect non-students away from any student-only route (e.g. from sessionStorage or back button).
  useEffect(() => {
    if (account === undefined) return;
    const identity = account === null ? "signed_out" : `${account.id}:${account.role}:${account.school_kind ?? ""}`;
    if (prevIdentity.current !== undefined && prevIdentity.current !== identity) {
      try { sessionStorage.removeItem(ROUTE_KEY); } catch { /* private mode */ }
      const next = account === null ? (route.name === "how" ? route : { name: "home" as const }) : homeFor(account);
      try { history.replaceState({ route: next }, ""); } catch { /* ignore */ }
      setRoute(next);
      prevIdentity.current = identity;
      return;
    }
    prevIdentity.current = identity;
    const safe = resolveRouteForAccount(route, account);
    if (safe.name !== route.name) {
      try { history.replaceState({ route: safe }, ""); } catch { /* ignore */ }
      setRoute(safe);
    }
  }, [account?.id, account?.role, account?.school_kind, route.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const go: Go = (r) => {
    stopSpeaking();
    const safe = resolveRouteForAccount(r, accountRef.current);
    try { history.pushState({ route: safe }, ""); } catch { /* ignore */ }
    setRoute(safe);
    window.scrollTo(0, 0);
  };

  // Components deep in a screen can ask to open another screen (e.g. resume, documents) without prop drilling.
  useEffect(() => {
    const onGo = (e: Event) => go((e as CustomEvent<Route>).detail);
    window.addEventListener("disha:go", onGo);
    return () => window.removeEventListener("disha:go", onGo);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync whenever we come online, and every 30 s while online.
  useEffect(() => {
    if (!account) return;
    const run = () => { void refreshAccount().then(() => syncNow().then(() => scorePending())); void refreshSchemes(); void refreshPostings(); };
    run();
    const onOnline = () => run();
    window.addEventListener("online", onOnline);
    const timer = window.setInterval(() => navigator.onLine && run(), 30_000);
    return () => { window.removeEventListener("online", onOnline); window.clearInterval(timer); };
  }, [account?.id, account?.role, account?.school_kind]); // eslint-disable-line react-hooks/exhaustive-deps

  if (reviewing) {
    return (
      <LangContext.Provider value={{ lang, setLang }}>
        <Suspense fallback={<p className="p-6 text-center text-muted">…</p>}>
          <ReviewTeachers onClose={() => { history.replaceState(null, "", "/"); setReviewing(false); }} />
        </Suspense>
      </LangContext.Provider>
    );
  }

  if (adminMode) {
    return (
      <LangContext.Provider value={{ lang, setLang }}>
        <Suspense fallback={<p className="p-6 text-center text-muted">…</p>}>
          <AdminPartners onClose={() => { history.replaceState(null, "", "/"); setAdminMode(false); }} />
        </Suspense>
      </LangContext.Provider>
    );
  }

  // Signed out: only the sign-in screen, the buyer's confirmation link and "How Disha decides" are open.
  const signedOut = account === null && !confirmToken;
  if (account === undefined && !confirmToken) return null;
function UpdateBanner() {
  const ready = useSwUpdate();
  const { t } = useT();
  if (!ready) return null;
  return (
    <button
      type="button"
      onClick={() => void applySwUpdate()}
      className="sticky top-0 z-50 flex w-full items-center justify-center gap-2 bg-brand px-4 py-2 text-xs font-bold text-white shadow"
    >
      {t("newVersionRefresh")}
    </button>
  );
}

  if (signedOut && route.name !== "how") {
    return (
      <LangContext.Provider value={{ lang, setLang }}>
        <UpdateBanner />
        <SignIn onExplore={() => go({ name: "how" })} />
      </LangContext.Provider>
    );
  }

  const isStudent = !account || account.role === "student";
  const effectiveRoute = resolveRouteForAccount(route, account);

  return (
    <LangContext.Provider value={{ lang, setLang }}>
      <UpdateBanner />
      <div className={`${xray ? "lg:pr-[440px]" : ""} ${account && !confirmToken && !publicSlug ? "pb-20" : ""}`}>
      {confirmToken && <ConfirmJob token={confirmToken} onClose={() => { history.replaceState(null, "", "/"); setConfirmToken(null); }} />}
      {!confirmToken && publicSlug && <PublicProfile slug={publicSlug} onClose={() => { history.replaceState(null, "", "/"); setPublicSlug(null); }} />}
      {!confirmToken && !publicSlug && effectiveRoute.name === "home" && isStudent && <Home go={go} />}
      {isStudent && effectiveRoute.name === "new" && <NewStudent go={go} />}
      {isStudent && effectiveRoute.name === "situation" && <Situation go={go} id={effectiveRoute.id} />}
      {isStudent && effectiveRoute.name === "talk" && <Talk go={go} id={effectiveRoute.id} />}
      {isStudent && effectiveRoute.name === "consent" && <Consent go={go} id={effectiveRoute.id} />}
      {isStudent && effectiveRoute.name === "cards" && <Cards go={go} id={effectiveRoute.id} />}
      {isStudent && effectiveRoute.name === "questions" && <Questions go={go} id={effectiveRoute.id} />}
      {isStudent && effectiveRoute.name === "facts" && <FactsScreen go={go} id={effectiveRoute.id} />}
      {(isStudent || isDemoResults(effectiveRoute, account)) && effectiveRoute.name === "results" && <Results go={go} id={effectiveRoute.id} tab={effectiveRoute.tab ?? "strengths"} />}
      {isStudent && effectiveRoute.name === "career" && <CareerDetail go={go} id={effectiveRoute.id} occ={effectiveRoute.occ} />}
      {effectiveRoute.name === "teacher" && <Teacher go={go} />}
      {isStudent && effectiveRoute.name === "assess" && <Assess go={go} id={effectiveRoute.id} subskill={effectiveRoute.subskill} />}
      {isStudent && effectiveRoute.name === "game" && <Game go={go} id={effectiveRoute.id} domain={effectiveRoute.domain} />}
      <Suspense fallback={<p className="p-6 text-center text-muted">…</p>}>
        {isStudent && effectiveRoute.name === "sample" && <WorkSample go={go} id={effectiveRoute.id} rubric={effectiveRoute.rubric} />}
        {isStudent && effectiveRoute.name === "proof" && <Proof go={go} id={effectiveRoute.id} />}
        {effectiveRoute.name === "funder" && <Funder go={go} />}
        {isStudent && effectiveRoute.name === "aimTrack" && <AimTrack go={go} id={effectiveRoute.id} track={effectiveRoute.track} />}
        {effectiveRoute.name === "how" && <HowItDecides go={go} back={effectiveRoute.from ? () => go(effectiveRoute.from!) : signedOut ? () => go({ name: "home" }) : undefined} />}
        {effectiveRoute.name === "account" && <Account go={go} />}
        {effectiveRoute.name === "voiceSettings" && <VoiceSettings go={go} />}
        {effectiveRoute.name === "deviceCheck" && <DeviceCheck go={go} />}
        {effectiveRoute.name === "jobs" && <Jobs go={go} />}
        {effectiveRoute.name === "resume" && <Resume go={go} id={effectiveRoute.id} />}
        {effectiveRoute.name === "docs" && <Docs go={go} id={effectiveRoute.id} />}
        {effectiveRoute.name === "courses" && <Courses go={go} />}
        {effectiveRoute.name === "course" && <CourseScreen key={effectiveRoute.courseId} go={go} courseId={effectiveRoute.courseId} />}
        {effectiveRoute.name === "courseBuilder" && <CourseBuilder key={effectiveRoute.courseId ?? "new"} go={go} courseId={effectiveRoute.courseId} />}
        {effectiveRoute.name === "teacherCourses" && <TeacherCourses go={go} />}
        {effectiveRoute.name === "teacherProfile" && <TeacherProfile key={effectiveRoute.teacherId ?? "me"} go={go} teacherId={effectiveRoute.teacherId} />}
        {effectiveRoute.name === "findTeacher" && <FindTeacher go={go} />}
        {effectiveRoute.name === "studentProfile" && <StudentProfile go={go} id={effectiveRoute.id} />}
        {effectiveRoute.name === "schoolProfiles" && <SchoolProfiles go={go} />}
        {effectiveRoute.name === "browseProfiles" && <BrowseProfiles go={go} />}
        {effectiveRoute.name === "roles" && <Roles go={go} />}
        {isStudent && effectiveRoute.name === "findClass" && <FindClass go={go} />}
        {effectiveRoute.name === "classrooms" && <Classrooms go={go} />}
        {effectiveRoute.name === "graph" && <GraphScreen go={go} id={effectiveRoute.id} back={effectiveRoute.from ? () => go(effectiveRoute.from!) : undefined} />}
        {isStudent && effectiveRoute.name === "aimQuiz" && <AimQuiz key={`${effectiveRoute.subject}|${effectiveRoute.mode}`} go={go} id={effectiveRoute.id} subject={effectiveRoute.subject} mode={effectiveRoute.mode} track={effectiveRoute.track} />}
      </Suspense>
      {isStudent && effectiveRoute.name === "order" && <Order go={go} id={effectiveRoute.id} />}
      {effectiveRoute.name === "rate" && <Rate go={go} id={effectiveRoute.id} mode={effectiveRoute.mode} />}
      {effectiveRoute.name === "privacy" && <Privacy go={go} id={effectiveRoute.id} />}
      </div>
      {account && !confirmToken && !publicSlug && <BottomNav account={account} route={effectiveRoute} go={go} xray={xray} />}
      {xray && (
        <Suspense fallback={null}>
          <XRay onClose={() => { setXray(false); setXrayOn(false); }} onHow={() => go({ name: "how", from: effectiveRoute })} />
        </Suspense>
      )}
    </LangContext.Provider>
  );
}
