import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mergeThreeWay } from "../netlify/functions/lib/merge.mjs";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
for (const marker of [
  'id="sharedSyncStatus"',
  "initializeSharedData",
  "scheduleSharedSave",
  'const SHARED_API_URL = "/api/shared-data"'
]) {
  assert.ok(html.includes(marker), `Missing browser integration marker: ${marker}`);
}

const base = {
  agents: [{ id: "A1", name: "Agent", phone: "1" }],
  cases: [{ id: "C1", patient: "Original", status: "Pending" }]
};
const local = {
  agents: [{ id: "A1", name: "Agent", phone: "2" }],
  cases: [{ id: "C1", patient: "Original", status: "Pending" }]
};
const remote = {
  agents: [{ id: "A1", name: "Agent", phone: "1" }],
  cases: [{ id: "C1", patient: "Updated remotely", status: "Pending" }]
};
const merged = mergeThreeWay(base, local, remote);
assert.equal(merged.agents[0].phone, "2");
assert.equal(merged.cases[0].patient, "Updated remotely");

const withNewRecords = mergeThreeWay(
  { cases: [] },
  { cases: [{ id: "C2", patient: "Local" }] },
  { cases: [{ id: "C3", patient: "Remote" }] }
);
assert.deepEqual(withNewRecords.cases.map((item) => item.id), ["C3", "C2"]);

console.log("Project checks passed.");
