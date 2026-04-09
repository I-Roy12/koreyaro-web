import assert from "node:assert/strict";
import test from "node:test";
import { collectRequiredLaunchBlockers, getLaunchSectionFixAction, summarizeLaunchBlockers } from "../lib/launch/blockers";

test("collectRequiredLaunchBlockers returns only required and not-ready items", () => {
  const blockers = collectRequiredLaunchBlockers({
    sections: [
      {
        id: "payments",
        label: "決済",
        items: [
          { id: "a", label: "A", required: true, ready: false, hint: "set A" },
          { id: "b", label: "B", required: true, ready: true, hint: "set B" },
          { id: "c", label: "C", required: false, ready: false, hint: "set C" }
        ]
      }
    ]
  });

  assert.equal(blockers.length, 1);
  assert.equal(blockers[0]?.sectionId, "payments");
  assert.equal(blockers[0]?.itemId, "a");
  assert.equal(blockers[0]?.itemLabel, "A");
});

test("collectRequiredLaunchBlockers returns empty list when readiness is redacted", () => {
  const blockers = collectRequiredLaunchBlockers({
    redacted: true,
    sections: [
      {
        id: "payments",
        label: "決済",
        items: [{ id: "a", label: "A", required: true, ready: false }]
      }
    ]
  });

  assert.equal(blockers.length, 0);
});

test("summarizeLaunchBlockers groups blockers by section", () => {
  const summary = summarizeLaunchBlockers([
    { sectionId: "payments", sectionLabel: "決済", itemId: "a", itemLabel: "A", hint: "" },
    { sectionId: "payments", sectionLabel: "決済", itemId: "b", itemLabel: "B", hint: "" },
    { sectionId: "legal", sectionLabel: "法務", itemId: "c", itemLabel: "C", hint: "" }
  ]);

  assert.equal(summary.length, 2);
  assert.equal(summary[0]?.sectionId, "payments");
  assert.equal(summary[0]?.count, 2);
  assert.equal(summary[1]?.sectionId, "legal");
  assert.equal(summary[1]?.count, 1);
});

test("getLaunchSectionFixAction returns links for supported sections", () => {
  const paymentAction = getLaunchSectionFixAction("payments");
  const authAction = getLaunchSectionFixAction("auth");
  const dataAction = getLaunchSectionFixAction("data");
  const legalAction = getLaunchSectionFixAction("legal");
  const unknownAction = getLaunchSectionFixAction("unknown");

  assert.equal(paymentAction?.href, "/payments/setup");
  assert.equal(authAction?.href, "/launch/setup-guide#auth");
  assert.equal(dataAction?.href, "/launch/setup-guide#data");
  assert.equal(legalAction?.href, "/legal");
  assert.equal(unknownAction, null);
});
