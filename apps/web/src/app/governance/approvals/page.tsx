"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "../../../components/layout/AppShell";
import { GovernanceSubNav } from "../../../components/governance/GovernanceSubNav";
import { api } from "../../../lib/api";
import { CheckCircle2, XCircle, Shield } from "lucide-react";

export default function GovernanceApprovalsPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [commentMap, setCommentMap] = useState<Record<string, string>>({});

  const { data: approvalsResp, isLoading } = useQuery({
    queryKey: ["governance-approvals-p30", statusFilter],
    queryFn: () => api.governance.listApprovalRequests({ status: statusFilter }),
  });

  const decideMutation = useMutation({
    mutationFn: (vars: { id: string; decision: "APPROVED" | "REJECTED" | "CHANGES_REQUESTED"; comment?: string }) =>
      api.governance.decideApprovalRequest(vars.id, { decision: vars.decision, comment: vars.comment }),
    onSuccess: () => {
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ["governance-approvals-p30"] });
    },
    onError: (err: any) => setErrorMsg(err?.message || "Failed to record decision"),
  });

  const approvals = approvalsResp?.data || [];

  return (
    <AppShell
      title="Governance Approval Center"
      description="Version-bound approvals with separation-of-duties enforcement and immutable audit decisions."
    >
      <GovernanceSubNav />

      {errorMsg && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Shield className="h-4 w-4 text-[#6558E8]" />
            <span>Separation of duties prevents requesters from approving their own workflow changes.</span>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">PENDING</option>
            <option value="APPROVED">APPROVED</option>
            <option value="REJECTED">REJECTED</option>
            <option value="INVALIDATED">INVALIDATED</option>
            <option value="EXPIRED">EXPIRED</option>
          </select>
        </div>

        <div className="space-y-3">
          {isLoading ? (
            <p className="p-8 text-center text-xs text-slate-500">Loading governance approvals...</p>
          ) : approvals.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              No governance approval requests found.
            </p>
          ) : (
            approvals.map((req: any) => (
              <div key={req.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{req.title}</span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold">
                        {req.actionType}
                      </span>
                      <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        Risk: {req.riskLevel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Workflow: {req.workflow?.name || req.workflowId} · Version v{req.workflowVersionNumber || 1} · Approvals:{" "}
                      {req.currentApprovalsCount}/{req.minimumApprovals}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      req.status === "APPROVED"
                        ? "bg-emerald-50 text-emerald-700"
                        : req.status === "PENDING"
                        ? "bg-blue-50 text-blue-700"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {req.status}
                  </span>
                </div>

                {req.justification && <p className="text-xs text-slate-600">{req.justification}</p>}
                {req.invalidatedReason && (
                  <p className="rounded bg-red-50 px-3 py-1.5 text-xs text-red-700">
                    Invalidated: {req.invalidatedReason}
                  </p>
                )}

                {req.status === "PENDING" && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <input
                      value={commentMap[req.id] || ""}
                      onChange={(e) => setCommentMap({ ...commentMap, [req.id]: e.target.value })}
                      placeholder="Review rationale / comment..."
                      className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      onClick={() => decideMutation.mutate({ id: req.id, decision: "APPROVED", comment: commentMap[req.id] })}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      onClick={() => decideMutation.mutate({ id: req.id, decision: "REJECTED", comment: commentMap[req.id] })}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
