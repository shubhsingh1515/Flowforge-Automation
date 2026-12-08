"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "../../../components/layout/AppShell";
import { GovernanceSubNav } from "../../../components/governance/GovernanceSubNav";
import { api } from "../../../lib/api";
import { POLICY_ACTIONS, POLICY_DECISIONS } from "@flowforge/shared";

export default function GovernanceEvaluationsPage() {
  const [decision, setDecision] = useState("ALL");
  const [action, setAction] = useState("ALL");
  const [selectedEval, setSelectedEval] = useState<any | null>(null);

  const { data: evalResp, isLoading } = useQuery({
    queryKey: ["governance-evaluations", decision, action],
    queryFn: () => api.governance.listEvaluations({ decision, action, limit: 100 }),
  });
  const evaluations = evalResp?.data || [];

  return (
    <AppShell
      title="Policy Evaluation Explorer"
      description="Immutable audit trail of every workflow governance policy check, actor, decision, and evidence snapshot."
    >
      <GovernanceSubNav />

      <div className="space-y-4">
        <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <select
            value={decision}
            onChange={(e) => setDecision(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="ALL">All Decisions</option>
            {POLICY_DECISIONS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select
            value={action}
            onChange={(e) => setAction(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="ALL">All Actions</option>
            {POLICY_ACTIONS.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
            {isLoading ? (
              <p className="p-8 text-center text-xs text-slate-500">Loading evaluations...</p>
            ) : evaluations.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">No policy evaluations recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {evaluations.map((ev: any) => (
                  <div
                    key={ev.id}
                    onClick={() => setSelectedEval(ev)}
                    className={`cursor-pointer p-3.5 text-xs hover:bg-slate-50 ${
                      selectedEval?.id === ev.id ? "bg-indigo-50/50" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">
                        {ev.action} · {ev.workflow?.name || "Workspace Scope"}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          ev.allowed ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                        }`}
                      >
                        {ev.decision}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{ev.explanation}</p>
                    <p className="text-[10px] font-mono text-slate-400 mt-1">
                      {ev.actorType} · {ev.correlationId} · {new Date(ev.evaluatedAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 self-start space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Evaluation Details</h3>
            {!selectedEval ? (
              <p className="text-xs text-slate-500">Select an evaluation record to inspect policy versions & sanitized attributes.</p>
            ) : (
              <div className="space-y-3 text-xs">
                <p><strong>Decision:</strong> {selectedEval.decision} (Allowed: {String(selectedEval.allowed)})</p>
                <p><strong>Explanation:</strong> {selectedEval.explanation}</p>
                {selectedEval.requiredNextAction && (
                  <p className="rounded bg-amber-50 p-2 text-amber-800">
                    <strong>Next Action:</strong> {selectedEval.requiredNextAction}
                  </p>
                )}
                <div>
                  <p className="font-bold text-slate-700 mb-1">Sanitized Context Snapshot (No Secrets)</p>
                  <pre className="max-h-64 overflow-auto rounded bg-slate-50 p-2.5 text-[11px] font-mono">
                    {JSON.stringify(selectedEval.contextSnapshot, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
