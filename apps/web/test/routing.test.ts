import assert from "node:assert/strict";
import { test } from "node:test";
import type { Route } from "../src/App.tsx";
import type { Account } from "../src/lib/auth.ts";
import { homeFor, resolveRouteForAccount, STUDENT_ONLY_ROUTES, tabsFor } from "../src/lib/routing.ts";

const acc = (role: Account["role"], extra: Partial<Account> = {}): Account => ({
  id: `acc_${role}`,
  role,
  name: role,
  login: "98•••••210",
  ...extra,
});

test("each role lands on its own home screen and bottom-nav tabs", () => {
  const student = acc("student", { student_id: "s1" });
  assert.deepEqual(homeFor(student), { name: "home" });
  assert.deepEqual(tabsFor(student).map((t) => t.label), ["tabHome", "tabLearn", "tabResume", "tabAccount"]);

  const schoolTeacher = acc("teacher", { school_kind: "school" });
  assert.deepEqual(homeFor(schoolTeacher), { name: "teacher" });
  assert.deepEqual(tabsFor(schoolTeacher).map((t) => t.label), ["tabClass", "tabCourses", "tabJobs", "tabAccount"]);
  assert.deepEqual(tabsFor(schoolTeacher)[0].to, { name: "teacher" });

  const onlineTeacher = acc("teacher", { school_kind: "online" });
  assert.deepEqual(homeFor(onlineTeacher), { name: "classrooms" });
  assert.deepEqual(tabsFor(onlineTeacher).map((t) => t.label), ["tabClass", "tabCourses", "tabJobs", "tabAccount"]);
  assert.deepEqual(tabsFor(onlineTeacher)[0].to, { name: "classrooms" });

  const funder = acc("funder");
  assert.deepEqual(homeFor(funder), { name: "funder" });
  assert.deepEqual(tabsFor(funder).map((t) => t.label), ["tabPayouts", "tabHow", "tabAccount"]);

  const employer = acc("employer");
  assert.deepEqual(homeFor(employer), { name: "jobs" });
  assert.deepEqual(tabsFor(employer).map((t) => t.label), ["tabJobs", "tabHow", "tabAccount"]);
});

test("non-students on any student-only route (refresh or back button) redirect to their role home", () => {
  const studentRoutes: Route[] = [
    { name: "home" }, { name: "new" }, { name: "situation", id: "s1" }, { name: "talk", id: "s1" },
    { name: "consent", id: "s1" }, { name: "cards", id: "s1" }, { name: "questions", id: "s1" },
    { name: "facts", id: "s1" }, { name: "results", id: "s1" }, { name: "career", id: "s1", occ: "occ_1" },
    { name: "assess", id: "s1", subskill: "ss_1" }, { name: "game", id: "s1", domain: "spatial" },
    { name: "sample", id: "s1", rubric: "rb_1" }, { name: "order", id: "s1" }, { name: "proof", id: "s1" },
    { name: "aimTrack", id: "s1", track: "tr_1" }, { name: "aimQuiz", id: "s1", subject: "math", mode: "check" },
    { name: "findClass" },
  ];
  for (const r of studentRoutes) assert.ok(STUDENT_ONLY_ROUTES.has(r.name), r.name);

  const roles: [Account, Route["name"]][] = [
    [acc("teacher", { school_kind: "school" }), "teacher"],
    [acc("teacher", { school_kind: "online" }), "classrooms"],
    [acc("funder"), "funder"],
    [acc("employer"), "jobs"],
  ];
  for (const [user, expected] of roles) {
    for (const r of studentRoutes) {
      assert.equal(resolveRouteForAccount(r, user).name, expected, `${user.role} on ${r.name}`);
    }
    // Shared routes (account, how) remain accessible
    assert.equal(resolveRouteForAccount({ name: "account" }, user).name, "account");
    assert.equal(resolveRouteForAccount({ name: "how" }, user).name, "how");
  }

  // Student keeps student routes after refresh/back
  const student = acc("student");
  assert.deepEqual(resolveRouteForAccount({ name: "results", id: "s1" }, student), { name: "results", id: "s1" });
  // Signed out resets everything except "how" to home (SignIn)
  assert.deepEqual(resolveRouteForAccount({ name: "funder" }, null), { name: "home" });
  assert.deepEqual(resolveRouteForAccount({ name: "how" }, null), { name: "how" });
});

test("a teacher may open a demo student's Results (Play the story), never a real student's", () => {
  const teacher = acc("teacher", { school_kind: "school" });
  assert.deepEqual(resolveRouteForAccount({ name: "results", id: "demo_ABC_0", tab: "strengths" }, teacher),
    { name: "results", id: "demo_ABC_0", tab: "strengths" });
  assert.equal(resolveRouteForAccount({ name: "results", id: "s1" }, teacher).name, "teacher");
  assert.equal(resolveRouteForAccount({ name: "results", id: "demo_ABC_0" }, acc("funder")).name, "funder");
  assert.equal(resolveRouteForAccount({ name: "career", id: "demo_ABC_0", occ: "occ_1" }, teacher).name, "teacher");
});
