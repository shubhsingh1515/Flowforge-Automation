import { describe, it, expect } from "vitest";
import {
  resolveCustomerPermissions,
  mapExecutionStatusToCustomerStatus,
  DEFAULT_CUSTOMER_ROLE_PERMISSIONS,
} from "@flowforge/shared";
import { buildSafeExecutionProjection } from "../src/services/customerRequestService.js";
import { isOriginAllowed } from "../src/plugins/portalAuth.js";

describe("Phase 29 Unit Tests: Role Permissions, Status Projection, Secret Redaction & Origin Allowlist", () => {
  it("resolves default customer portal role permissions strictly without internal escalation", () => {
    const viewerPerms = resolveCustomerPermissions("CUSTOMER_VIEWER");
    expect(viewerPerms).toContain("portal.view");
    expect(viewerPerms).toContain("portal.executions.view");
    expect(viewerPerms).not.toContain("portal.requests.submit");
    expect(viewerPerms).not.toContain("portal.contracts.view");
    expect(viewerPerms).not.toContain("portal.members.manage");

    const billingPerms = resolveCustomerPermissions("CUSTOMER_BILLING_CONTACT");
    expect(billingPerms).toContain("portal.contracts.view");
    expect(billingPerms).not.toContain("portal.requests.submit");

    // Ignores unknown/internal custom permission strings
    const merged = resolveCustomerPermissions("CUSTOMER_MEMBER", [
      "portal.contracts.view",
      "workspace.admin.override" as any,
    ]);
    expect(merged).toContain("portal.contracts.view");
    expect(merged).not.toContain("workspace.admin.override");
    expect(DEFAULT_CUSTOMER_ROLE_PERMISSIONS.CUSTOMER_OWNER).toContain("portal.members.manage");
  });

  it("maps internal WorkflowExecution statuses to safe external customer statuses", () => {
    expect(mapExecutionStatusToCustomerStatus("PENDING")).toBe("QUEUED");
    expect(mapExecutionStatusToCustomerStatus("RUNNING")).toBe("RUNNING");
    expect(mapExecutionStatusToCustomerStatus("WAITING_APPROVAL")).toBe("WAITING_FOR_INPUT");
    expect(mapExecutionStatusToCustomerStatus("SUCCESS")).toBe("SUCCEEDED");
    expect(mapExecutionStatusToCustomerStatus("FAILED")).toBe("FAILED");
    expect(mapExecutionStatusToCustomerStatus("CANCELLED")).toBe("CANCELLED");
  });

  it("strips internal tokens, credentials, and raw stack errors from customer execution projections", () => {
    const reqRow = {
      id: "req-1",
      referenceNumber: "REQ-001",
      title: "Data Sync Request",
      status: "QUEUED",
      submittedAt: new Date("2026-12-08T10:00:00Z"),
    };
    const exec = {
      status: "FAILED",
      startedAt: new Date("2026-12-08T10:00:02Z"),
      finishedAt: new Date("2026-12-08T10:00:05Z"),
      durationMs: 3000,
      errorSummary: "TypeError at /app/node_modules/secret-connector: Bearer ffk_topsecret_token",
      executionState: {
        internalToken: "sk_live_secret_12345",
        apiKey: "super-secret-value",
        customerReportUrl: "https://portal.example.com/reports/42",
        recordsProcessed: 120,
      },
    };

    const projection = buildSafeExecutionProjection(reqRow, exec, {
      exposeOutputKeys: ["customerReportUrl", "recordsProcessed", "apiKey"],
      hideErrorDetails: true,
    });

    expect(projection.status).toBe("FAILED");
    expect(projection.safeErrorMessage).not.toContain("ffk_topsecret_token");
    expect(projection.safeErrorMessage).not.toContain("TypeError");
    expect(projection.safeOutputSummary).toEqual({
      customerReportUrl: "https://portal.example.com/reports/42",
      recordsProcessed: 120,
      apiKey: "[REDACTED]",
    });
    expect((projection as any).executionState).toBeUndefined();
    expect(JSON.stringify(projection)).not.toContain("sk_live_secret_12345");
  });

  it("enforces normalized origin allowlists strictly for embedded portal widgets", () => {
    expect(isOriginAllowed("https://app.customer.com/dashboard?tab=1", ["https://app.customer.com"])).toBe(true);
    expect(isOriginAllowed("https://evil.attacker.com", ["https://app.customer.com"])).toBe(false);
    expect(isOriginAllowed(undefined, ["https://app.customer.com"])).toBe(false);
    expect(isOriginAllowed("http://localhost:3000", [])).toBe(false);
    expect(isOriginAllowed("https://any.origin.io", ["*"])).toBe(true);
  });
});
