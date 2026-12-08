"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "../../../components/layout/AppShell";
import { GovernanceSubNav } from "../../../components/governance/GovernanceSubNav";
import { api } from "../../../lib/api";
import { CheckCircle2, XCircle } from "lucide-react";

export default function DeploymentReadinessPage() {
  const { data: resp, isLoading } = useQuery({
    queryKey: ["governance-deployment-readiness"],
    queryFn: () => api.governance.getDeploymentReadiness(),
  });
  const checks = resp?.data?.checks || [];

  return (
    <AppShell
      title="Production Deployment Readiness"
      description="Pre-promotion policy checks, release artifact integrity hashes, test evidence, and simulation gates."
    >
      <GovernanceSubNav />

      <div className="space-y-3">
        {isLoading ? (
          <p className="p-8 text-center text-xs text-slate-500">Checking release artifacts...</p>
        ) : checks.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            No release artifacts created yet. Publish a release artifact in a workflow to evaluate production readiness.
          </p>
        ) : (
          checks.map((c: any) => (
            <div key={`${c.releaseArtifactId}_${c.environmentId}`} className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {c.workflowName} · Release #{c.releaseNumber} → {c.environmentName} ({c.environmentType})
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">Artifact SHA: {c.contentHash?.slice(0, 16)}...</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                    c.valid ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                  }`}
                >
                  {c.valid ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                  {c.valid ? "READY" : "BLOCKED"}
                </span>
              </div>
              {c.errors?.length > 0 && (
                <ul className="list-disc pl-5 text-red-700 space-y-0.5">
                  {c.errors.map((err: string, idx: number) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          ))
        )}
      </div>
    </AppShell>
  );
}
