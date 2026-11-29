// Pure role-routing and bottom-nav tab helpers (shared by App.tsx, BottomNav.tsx, and routing tests).

import type { Route } from "../App";
import type { IconName } from "../components/Icon";
import type { Account } from "./auth";
import type { StringKey } from "./i18n";

export const STUDENT_ONLY_ROUTES: ReadonlySet<Route["name"]> = new Set([
  "home", "new", "situation", "talk", "consent", "cards", "questions", "facts",
  "results", "career", "assess", "game", "sample", "order", "proof", "aimTrack", "aimQuiz", "findClass",
]);

export function homeFor(account: Account | null | undefined): Route {
  if (!account || account.role === "student") return { name: "home" };
  if (account.role === "teacher") return account.school_kind === "school" ? { name: "teacher" } : { name: "classrooms" };
  if (account.role === "funder") return { name: "funder" };
  if (account.role === "employer") return { name: "jobs" };
  return { name: "home" };
}

export function resolveRouteForAccount(route: Route, account: Account | null | undefined): Route {
  if (account === null) return route.name === "how" ? route : { name: "home" };
  if (!account) return route;
  if (account.role !== "student" && STUDENT_ONLY_ROUTES.has(route.name)) {
    return homeFor(account);
  }
  return route;
}

export interface NavTab {
  label: StringKey;
  icon: IconName;
  to: Route;
  match: Route["name"][];
}

export function tabsFor(a: Account): NavTab[] {
  const account: NavTab = { label: "tabAccount", icon: "users", to: { name: "account" }, match: ["account", "privacy"] };
  const how: NavTab = { label: "tabHow", icon: "scan", to: { name: "how" }, match: ["how"] };
  switch (a.role) {
    case "teacher":
      return [
        { label: "tabClass", icon: "teacher", to: { name: a.school_kind === "school" ? "teacher" : "classrooms" }, match: ["teacher", "rate", "graph", "docs", "studentProfile", "classrooms"] },
        { label: "tabCourses", icon: "cap", to: { name: "teacherCourses" }, match: ["teacherCourses", "courseBuilder", "course", "teacherProfile"] },
        { label: "tabJobs", icon: "briefcase", to: { name: "jobs" }, match: ["jobs"] },
        { ...account, match: ["account", "privacy", "roles", "how"] },
      ];
    case "funder":
      return [{ label: "tabPayouts", icon: "wallet", to: { name: "funder" }, match: ["funder"] }, how, account];
    case "employer":
      return [{ label: "tabJobs", icon: "briefcase", to: { name: "jobs" }, match: ["jobs"] }, how, account];
    default:
      return [
        { label: "tabHome", icon: "target", to: { name: "home" }, match: ["home", "new", "situation", "talk", "consent", "cards", "questions", "facts", "results", "career", "assess", "game", "sample", "order", "proof", "aimTrack", "aimQuiz", "graph"] },
        { label: "tabLearn", icon: "cap", to: { name: "courses" }, match: ["courses", "course", "teacherProfile"] },
        { label: "tabResume", icon: "idcard", to: { name: "home" }, match: ["resume", "docs"] },
        { ...account, match: ["account", "privacy", "studentProfile", "roles", "how", "findClass"] },
      ];
  }
}
