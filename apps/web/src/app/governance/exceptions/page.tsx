"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "../../../components/layout/AppShell";
import { GovernanceSubNav } from "../../../components/governance/GovernanceSubNav";
import { api } from "../../../lib/api";

export default function GovernanceExceptionsPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [policyId, setPolicyId] = useState("");
  const [workflowId, setWorkflowId] = useState("");
  const [justification, setJustification] = useState("");
  const [riskAck, setRiskAck] = useState("");
  const [controls, setControls] = useState("");
  const [expiresAt, setExpiresAt] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: excResp, isLoading } = useQuery({
    queryKey: ["governance-exceptions"],
    queryFn: () => api.governance.listExceptions(),
  });
  const { data: polResp } = useQuery({
    queryKey: ["governance-policies-select"],
    queryFn: () => api.governance.listPolicies({ status: "ACTIVE" }),
  });
  const { data: wfResp } = useQuery({
    queryKey: ["workspace-workflows-select"],
    queryFn: () => api.workflows.list(),
  });

  const requestMutation = useMutation({
    mutationFn: () =>
      api.governance.requestException({
        policyId,
        workflowId: workflowId || undefined,
        justification,
        riskAcknowledgement: riskAck,
        compensatingControls: controls,
        expiresAt: new Date(expiresAt).toISOString(),
      }),
    onSuccess: () => {
      setShowModal(false);
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ["governance-exceptions"] });
    },
    onError: (err: any) => setErrorMsg(err?.message || "Failed to request exception"),
  });

  const decideMutation = useMutation({
    mutationFn: (vars: { id: string; decision: "APPROVED" | "REJECTED" }) =>
      api.governance.decideException(vars.id, { decision: vars.decision }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["governance-exceptions"] }),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => api.governance.revokeException(id, "Revoked via Exceptions Center"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["governance-exceptions"] }),
  });

  const exceptions = excResp?.data || [];
  const policies = polResp?.data || [];
  const workflows = Array.isArray(wfResp?.data) ? wfResp.data : [];

  return (
    <AppShell
      title="Policy Exceptions & Time-Bound Waivers"
      description="All exceptions require documented justification, compensating controls, expiration timestamps, and admin approval."
      action={
        <button
          onClick={() => setShowModal(true)}
          className="rounded-lg bg-[#6558E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5446D9]"
        >
          Request Time-Bound Exception
        </button>
      }
    >
      <GovernanceSubNav />

      {errorMsg && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="space-y-3">
        {isLoading ? (
          <p className="p-8 text-center text-xs text-slate-500">Loading exceptions...</p>
        ) : exceptions.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            No policy exceptions requested.
          </p>
        ) : (
          exceptions.map((exc: any) => (
            <div key={exc.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-xs">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {exc.policy?.name} {exc.workflow ? `→ ${exc.workflow.name}` : ""}
                  </p>
                  <p className="text-slate-500">
                    Expires: {new Date(exc.expiresAt).toLocaleString()} · Usage count: {exc.usageCount}
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                  {exc.status}
                </span>
              </div>
              <p><strong>Justification:</strong> {exc.justification}</p>
              <p><strong>Compensating Controls:</strong> {exc.compensatingControls}</p>
              <div className="flex gap-2 pt-2">
                {exc.status === "PENDING" && (
                  <>
                    <button
                      onClick={() => decideMutation.mutate({ id: exc.id, decision: "APPROVED" })}
                      className="rounded bg-emerald-600 px-3 py-1 font-semibold text-white"
                    >
                      Approve Waiver
                    </button>
                    <button
                      onClick={() => decideMutation.mutate({ id: exc.id, decision: "REJECTED" })}
                      className="rounded bg-red-600 px-3 py-1 font-semibold text-white"
                    >
                      Reject
                    </button>
                  </>
                )}
                {exc.status === "APPROVED" && (
                  <button
                    onClick={() => revokeMutation.mutate(exc.id)}
                    className="rounded border border-red-300 bg-red-50 px-3 py-1 font-semibold text-red-700"
                  >
                    Revoke Waiver Immediately
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 space-y-3 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Request Time-Bound Policy Exception</h3>
            <select
              value={policyId}
              onChange={(e) => setPolicyId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Select waivable policy...</option>
              {policies.map((p: any) => (
                <option key={p.id} value={p.id}>{p.name} {p.isWaivable ? "" : "(NON-WAIVABLE)"}</option>
              ))}
            </select>
            <select
              value={workflowId}
              onChange={(e) => setWorkflowId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Target Workflow (optional narrow scope)</option>
              {workflows.map((w: any) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <textarea
              rows={2}
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              placeholder="Business justification..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={riskAck}
              onChange={(e) => setRiskAck(e.target.value)}
              placeholder="Risk acknowledgement..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <textarea
              rows={2}
              value={controls}
              onChange={(e) => setControls(e.target.value)}
              placeholder="Compensating controls implemented..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowModal(false)} className="rounded-lg border px-3 py-1.5 text-xs">Cancel</button>
              <button
                disabled={!policyId || !justification || !riskAck || !controls || requestMutation.isPending}
                onClick={() => requestMutation.mutate()}
                className="rounded-lg bg-[#6558E8] px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Submit Exception Request
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
