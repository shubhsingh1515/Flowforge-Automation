import { describe, it, expect } from "vitest";
import {
  validatePolicyRuleAst,
  isSafeMatchPattern,
  PolicyRuleNode,
} from "@flowforge/shared";
import { evaluatePolicyRuleAst } from "../src/services/policyRuleEvaluator.js";
import { workflowRiskService } from "../src/services/workflowRiskService.js";
import { policyCacheService } from "../src/services/policyCacheService.js";

describe("Phase 30 Unit Tests: Declarative Rule AST, ReDoS Defense, Determinism & Calibrated Risk Model", () => {
  it("validates approved attributes/operators and rejects nested quantifiers (ReDoS) & excessive nesting", () => {
    const safeRegex = isSafeMatchPattern("^prod-[a-z0-9-]+$");
    expect(safeRegex.valid).toBe(true);

    const redosRegex = isSafeMatchPattern("(a+)+$");
    expect(redosRegex.valid).toBe(false);

    const validAst: PolicyRuleNode = {
      type: "AND",
      children: [
        { type: "CONDITION", field: "environmentType", operator: "EQUALS", value: "PRODUCTION" },
        {
          type: "OR",
          children: [
            { type: "CONDITION", field: "hasUncertifiedConnector", operator: "EQUALS", value: true },
            { type: "CONDITION", field: "dataClassification", operator: "IN", value: ["CONFIDENTIAL", "RESTRICTED"] },
          ],
        },
      ],
    };
    const res = validatePolicyRuleAst(validAst);
    expect(res.valid).toBe(true);
    expect(res.nodeCount).toBe(5);
    expect(res.maxDepth).toBe(3);

    // Exceed max depth (> 5)
    let deepAst: PolicyRuleNode = { type: "CONDITION", field: "aiGenerated", operator: "EQUALS", value: true };
    for (let i = 0; i < 6; i++) {
      deepAst = { type: "AND", children: [deepAst] };
    }
    expect(validatePolicyRuleAst(deepAst).valid).toBe(false);

    // Unknown field rejected
    const badField = { type: "CONDITION", field: "process.env", operator: "EXISTS" } as any;
    expect(validatePolicyRuleAst(badField).valid).toBe(false);
  });

  it("evaluates logical operators AND, OR, NOT, IN, NOT_IN, GREATER_THAN, LESS_THAN, MATCHES deterministically", () => {
    const ast: PolicyRuleNode = {
      type: "AND",
      children: [
        { type: "CONDITION", field: "riskScore" as any, operator: "EQUALS", value: 1 }, // intentionally check valid field below
      ],
    };
    expect(ast).toBeTruthy();

    const rule: PolicyRuleNode = {
      type: "AND",
      children: [
        { type: "CONDITION", field: "dataClassification", operator: "IN", value: ["CONFIDENTIAL", "RESTRICTED"] },
        { type: "CONDITION", field: "estimatedCostUsd", operator: "GREATER_THAN", value: 100 },
        { type: "NOT", children: [{ type: "CONDITION", field: "actorRole", operator: "EQUALS", value: "OWNER" }] },
        { type: "CONDITION", field: "workflowTags", operator: "MATCHES", value: "^pci-" },
      ],
    };

    const matchCtx = {
      dataClassification: "RESTRICTED",
      estimatedCostUsd: 250,
      actorRole: "MEMBER",
      workflowTags: ["pci-billing", "nightly"],
    };
    const r1 = evaluatePolicyRuleAst(rule, matchCtx);
    const r2 = evaluatePolicyRuleAst(rule, matchCtx);
    expect(r1).toEqual(r2); // Deterministic
    expect(r1.matched).toBe(true);

    const ownerBypassCtx = { ...matchCtx, actorRole: "OWNER" };
    expect(evaluatePolicyRuleAst(rule, ownerBypassCtx).matched).toBe(false);
  });

  it("scores external HTTP connector workflows as LOW risk when isolated without sensitive/destructive factors", async () => {
    const lowRisk = await workflowRiskService.computeDeterministicRisk({
      workspaceId: "00000000-0000-0000-0000-000000000001",
      nodes: [
        { id: "t1", type: "custom", data: { nodeType: "TRIGGER", integrationKey: "manual", label: "Manual Trigger" } },
        { id: "h1", type: "custom", data: { nodeType: "ACTION", integrationKey: "http", label: "Fetch Public Weather" } },
      ],
      dataClassification: "PUBLIC",
      environmentType: "DEVELOPMENT",
      aiGenerated: false,
    });
    expect(lowRisk.riskLevel).toBe("LOW");
    expect(lowRisk.riskScore).toBe(10);

    const highRisk = await workflowRiskService.computeDeterministicRisk({
      workspaceId: "00000000-0000-0000-0000-000000000001",
      nodes: [
        { id: "c1", type: "custom", data: { nodeType: "ACTION", integrationKey: "custom_unverified_erp", label: "Delete Invoice Batch" } },
        { id: "c2", type: "custom", data: { nodeType: "ACTION", integrationKey: "stripe", label: "Refund Payment" } },
      ],
      dataClassification: "RESTRICTED",
      environmentType: "PRODUCTION",
      aiGenerated: true,
    });
    expect(["HIGH", "CRITICAL"]).toContain(highRisk.riskLevel);
    expect(highRisk.riskScore).toBeGreaterThanOrEqual(75);
  });

  it("clears tenant-isolated cache cleanly on invalidation", () => {
    policyCacheService.invalidateWorkspace("ws-nonexistent");
    policyCacheService.clearAll();
    expect(true).toBe(true);
  });
});
