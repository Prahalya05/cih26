import assert from "node:assert/strict";
import { test } from "node:test";
import { rankOpportunities, type Opportunity } from "../src/index.ts";
import { loadKb } from "./loadKb.ts";

const kb = loadKb();

const makeOpp = (id: string, needs: { id: string; level: number }[], riasec?: string): Opportunity => ({
  id,
  kind: "job",
  title: { en: id },
  org: "Test Org",
  org_type: "company",
  needs,
  riasec,
  apply: { mode: "in_app" },
});

test("rankOpportunities sorts by readiness first, then RIASEC interest match, and handles untagged postings", () => {
  const opps: Opportunity[] = [
    // Ready, untagged (no riasec, no careers)
    makeOpp("ready_untagged", []),
    // Ready, low/partial match for an Artistic/Social/Realistic student
    makeOpp("ready_partial", [], "RC"),
    // Ready, strong match for Artistic/Social student
    makeOpp("ready_artistic", [], "AS"),
    // Almost (needs 2 skills, meets 1 -> 50%), strong match — must stay below Ready
    makeOpp("almost_artistic", [{ id: "sk_stitching", level: 2 }, { id: "sk_coding", level: 3 }], "AS"),
    // Later (needs 2 skills, meets 0 -> 0%), strong match — must stay last
    makeOpp("later_artistic", [{ id: "sk_coding", level: 3 }, { id: "sk_electrical", level: 3 }], "AS"),
  ];

  const ranked = rankOpportunities(kb, opps, {
    levels: { sk_stitching: [0, 0.2, 0.6, 0.2] },
    facts: {},
    riasec: { A: 0.9, S: 0.6, R: 0.3 },
  });

  assert.deepEqual(
    ranked.map((x) => x.opp.id),
    ["ready_artistic", "ready_partial", "ready_untagged", "almost_artistic", "later_artistic"],
  );
  assert.ok(ranked[0].r.interest >= 0.4, "matching posting reaches >= 0.4 threshold");
  assert.equal(ranked[2].r.interest, 0, "untagged posting has 0 interest and does not crash");
});

test("rankOpportunities handles postings without tags when student has no RIASEC vector", () => {
  const opps: Opportunity[] = [makeOpp("untagged", []), makeOpp("tagged", [], "RI")];
  const ranked = rankOpportunities(kb, opps, { levels: {}, facts: {} });
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].r.interest, 0);
  assert.equal(ranked[1].r.interest, 0);
});
