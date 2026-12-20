import { describe, expect, it } from "vitest";
import { AUDIT_REDACTED, auditSnapshot, availableActions, diffFields, publicationBlockers, transitionError } from "@/lib/admin/workflow";

const READY = {
  classificationStatus: "meets_criteria" as const,
  primaryArticleId: "a1",
  articleCount: 1,
  victimCount: 1,
  victimRows: 1,
};
const CTX = { actorId: "u1", reviewRequestedBy: "u2", requireIndependentApproval: false };

describe("editorial workflow", () => {
  it("offers the right actions per status", () => {
    expect(availableActions("draft")).toEqual(["submit"]);
    expect(availableActions("in_review").sort()).toEqual(["publish", "return_to_draft"]);
    expect(availableActions("published")).toEqual(["unpublish"]);
    expect(availableActions("unpublished").sort()).toEqual(["republish", "return_to_draft"]);
    expect(availableActions("merged")).toEqual([]);
  });

  it("only publishes cases that meet the published criteria and have a primary source", () => {
    expect(transitionError("publish", "in_review", READY, CTX, null)).toBeNull();
    expect(transitionError("publish", "draft", READY, CTX, null)).toMatch(/nu este disponibilă/);
    expect(transitionError("publish", "in_review", { ...READY, classificationStatus: "needs_verification" }, CTX, null)).toMatch(/criteriile/);
    expect(transitionError("republish", "unpublished", { ...READY, primaryArticleId: null }, CTX, null)).toMatch(/sursă principală/);
  });

  it("requires the victim list to match the victim count (unknown count = no rows)", () => {
    expect(publicationBlockers({ ...READY, victimCount: 2, victimRows: 1 })).toHaveLength(1);
    expect(publicationBlockers({ ...READY, victimCount: null, victimRows: 0 })).toHaveLength(0);
  });

  it("enforces independent approval when configured", () => {
    const strict = { ...CTX, requireIndependentApproval: true, reviewRequestedBy: "u1" };
    expect(transitionError("publish", "in_review", READY, strict, null)).toMatch(/alt administrator/);
    expect(transitionError("publish", "in_review", READY, { ...strict, reviewRequestedBy: "u2" }, null)).toBeNull();
  });

  it("requires a reason to unpublish", () => {
    expect(transitionError("unpublish", "published", READY, CTX, null)).toMatch(/motivul/);
    expect(transitionError("unpublish", "published", READY, CTX, "Corectare")).toBeNull();
  });

  it("diffs only changed fields, treating undefined as null", () => {
    expect(diffFields({ a: 1, b: null, c: [1, 2] }, { a: 1, b: undefined, c: [1, 3] })).toEqual({ c: { from: [1, 2], to: [1, 3] } });
  });

  it("never copies internal notes into the audit log", () => {
    expect(diffFields({ internalNotes: "vecina X a spus…" }, { internalNotes: "alt text" })).toEqual({
      internalNotes: { from: AUDIT_REDACTED, to: AUDIT_REDACTED },
    });
    expect(diffFields({ internalNotes: null }, { internalNotes: "text" })).toEqual({ internalNotes: { from: null, to: AUDIT_REDACTED } });
    expect(auditSnapshot({ locality: "Sat", internalNotes: "secret" })).toEqual({ locality: "Sat", internalNotes: AUDIT_REDACTED });
    expect(auditSnapshot({ internalNotes: "" })).toEqual({ internalNotes: null });
  });
});
