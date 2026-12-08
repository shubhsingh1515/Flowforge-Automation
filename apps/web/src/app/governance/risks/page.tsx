"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "../../../components/layout/AppShell";
import { GovernanceSubNav } from "../../../components/governance/GovernanceSubNav";
import { api } from "../../../lib/api";
import { RefreshCw } from "lucide-react";

export default function GovernanceRisksPage() {
  const queryClient = useQueryClient();
  const [riskFilter, setRiskFilter] = useState("ALL");

  const { data: risksResp, isLoading } = useQuery({
    queryKey: ["governance-risks", riskFilter],
    queryFn: () => api.governance.listRisks(riskFilter === "ALL" ? undefined : riskFilter),
  });
  const { data: wfResp } = useQuery({
    queryKey: ["workspace-workflows-select"],
    queryFn: () => api.workflows.list(),
  });

  const evalMutation = useMutation({
    mutationFn: (wfId: string) => api.governance.evaluateWorkflowRisk(wfId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["governance-risks"] }),
  });

  const risks = risksResp?.data || [];
  const workflows = Array.isArray(wfResp?.data) ? wfResp.data : [];

  return (
    <AppShell
      title="Workflow Risk Explorer"
      description="Calibrated, deterministic Risk Model v1.0 evaluating connector certification, privileged credential scopes, data classification, residency, and AI provenance."
    >
      <GovernanceSubNav />

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex gap-2">
            {["ALL", "CRITICAL", "HIGH", "MEDIUM", "LOW"].map((lvl) => (
              <button
                key={lvl}
                onClick={() => setRiskFilter(lvl)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  riskFilter === lvl ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
          {workflows[0] && (
            <button
              onClick={async () => {
                for (const wf of workflows.slice(0, 10)) {
                  await evalMutation.mutateAsync(wf.id);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6558E8] px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Re-evaluate Workspace Workflows
            </button>
          )}
        </div>

        <div className="space-y-3">
          {isLoading ? (
            <p className="p-8 text-center text-xs text-slate-500">Loading risk inventory...</p>
          ) : risks.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              No workflow risk evaluations saved yet. Click Re-evaluate Workspace Workflows above.
            </p>
          ) : (
            risks.map((r: any) => (
              <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{r.workflow?.name || r.workflowId}</p>
                    <p className="text-slate-500">
                      Classification: {r.dataClassification} · Model: {r.classificationVersion}
                    </p>
                  </div>
                  <div className="text-right">
                    <span
                      className={`inline-block rounded-full px-3 py-0.5 text-xs font-bold ${
                        r.riskLevel === "CRITICAL"
                          ? "bg-red-100 text-red-800"
                          : r.riskLevel === "HIGH"
                          ? "bg-orange-100 text-orange-800"
                          : r.riskLevel === "MEDIUM"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {r.riskLevel} ({r.riskScore}/100)
                    </span>
                  </div>
                </div>
                {Array.isArray(r.riskFactors) && r.riskFactors.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {r.riskFactors.map((f: any, idx: number) => (
                      <span key={idx} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        +{f.points} {f.factor}
                      </span>
                    ))}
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
