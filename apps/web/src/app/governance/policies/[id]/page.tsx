"use client";

import React, { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "../../../../components/layout/AppShell";
import { GovernanceSubNav } from "../../../../components/governance/GovernanceSubNav";
import { PolicyRuleBuilder } from "../../../../components/governance/PolicyRuleBuilder";
import { api } from "../../../../lib/api";
import { PolicyRuleNode } from "@flowforge/shared";
import { Play, UploadCloud, GitCompare } from "lucide-react";

export default function GovernancePolicyDetailPage() {
  const params = useParams<{ id: string }>();
  const policyId = params.id;
  const queryClient = useQueryClient();

  const { data: policyResp, isLoading } = useQuery({
    queryKey: ["governance-policy-detail", policyId],
    queryFn: () => api.governance.getPolicyById(policyId),
  });
  const policy = policyResp?.data;

  const [ruleAst, setRuleAst] = useState<PolicyRuleNode>({
    type: "AND",
    children: [{ type: "CONDITION", field: "riskLevel", operator: "EQUALS", value: "CRITICAL" }],
  });
  const [sampleContextStr, setSampleContextStr] = useState(
    JSON.stringify(
      {
        hasUncertifiedConnector: true,
        environmentType: "PRODUCTION",
        riskLevel: "HIGH",
        dataClassification: "RESTRICTED",
        aiGenerated: false,
      },
      null,
      2
    )
  );
  const [testResult, setTestResult] = useState<any>(null);
  const [compareRes, setCompareRes] = useState<any>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  useEffect(() => {
    if (policy?.draftRuleAst && policy.draftRuleAst.type) {
      setRuleAst(policy.draftRuleAst);
    }
  }, [policy]);

  const updateMutation = useMutation({
    mutationFn: () => api.governance.updatePolicyDraft(policyId, { ruleAst }),
    onSuccess: () => {
      setBannerMsg("Draft AST saved. Publish a new version to enforce updated rules.");
      queryClient.invalidateQueries({ queryKey: ["governance-policy-detail", policyId] });
    },
  });

  const publishMutation = useMutation({
    mutationFn: () => api.governance.publishPolicy(policyId),
    onSuccess: () => {
      setBannerMsg("New immutable policy version published and active!");
      queryClient.invalidateQueries({ queryKey: ["governance-policy-detail", policyId] });
    },
  });

  const testMutation = useMutation({
    mutationFn: () =>
      api.governance.testPolicy(policyId, {
        ruleAst,
        sampleContext: JSON.parse(sampleContextStr),
      }),
    onSuccess: (res) => setTestResult(res.data),
  });

  if (isLoading || !policy) {
    return (
      <AppShell title="Policy Inspector">
        <GovernanceSubNav />
        <div className="p-8 text-xs text-slate-500">Loading policy details...</div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={policy.name}
      description={`Slug: ${policy.slug} · ${policy.enforcementMode} · ${policy.status} (v${policy.currentVersionNumber})`}
      action={
        <div className="flex items-center gap-2">
          <button
            onClick={() => updateMutation.mutate()}
            disabled={policy.status === "RETIRED"}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            Save Draft
          </button>
          <button
            onClick={() => publishMutation.mutate()}
            disabled={policy.status === "RETIRED"}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6558E8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5446D9]"
          >
            <UploadCloud className="h-3.5 w-3.5" /> Publish New Version
          </button>
        </div>
      }
    >
      <GovernanceSubNav />

      {bannerMsg && (
        <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-800">
          {bannerMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Declarative Rule AST (Draft Editor)</h3>
            <PolicyRuleBuilder
              value={ruleAst}
              onChange={setRuleAst}
              readOnly={policy.status === "RETIRED"}
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Immutable Policy Versions ({policy.versions?.length || 0})</h3>
              {policy.versions?.length >= 2 && (
                <button
                  onClick={async () => {
                    const res = await api.governance.comparePolicyVersions(
                      policyId,
                      policy.versions[1].versionNumber,
                      policy.versions[0].versionNumber
                    );
                    setCompareRes(res.data);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700"
                >
                  <GitCompare className="h-3.5 w-3.5" /> Compare Latest Two
                </button>
              )}
            </div>
            {compareRes && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs">
                Diff v{compareRes.fromVersion.versionNumber} → v{compareRes.toVersion.versionNumber}:{" "}
                <pre className="mt-1 font-mono">{JSON.stringify(compareRes.changedFields, null, 2)}</pre>
              </div>
            )}
            <div className="space-y-2">
              {(policy.versions || []).map((v: any) => (
                <div key={v.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs flex justify-between">
                  <div>
                    <span className="font-mono font-bold">v{v.versionNumber}</span>{" "}
                    <span className="text-slate-500">({v.isPublished ? "PUBLISHED IMMUTABLE" : "DRAFT"})</span>
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">SHA: {v.contentHash?.slice(0, 16)}...</p>
                  </div>
                  <span className="font-semibold text-slate-700">{v.decisionOnMatch}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Policy Dry-Run Test Sandbox */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4 self-start">
          <h3 className="text-sm font-bold text-slate-900">Safe Policy Test Sandbox (Dry-Run)</h3>
          <p className="text-xs text-slate-500">
            Test conditions against sample attribute JSON without executing workflows or mutating production data.
          </p>
          <textarea
            rows={9}
            value={sampleContextStr}
            onChange={(e) => setSampleContextStr(e.target.value)}
            className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs"
          />
          <button
            onClick={() => testMutation.mutate()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Play className="h-3.5 w-3.5" /> Run Safe Policy Simulation
          </button>
          {testResult && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between font-bold">
                <span>Result Decision:</span>
                <span className={testResult.decision === "ALLOW" ? "text-emerald-700" : "text-red-700"}>
                  {testResult.decision}
                </span>
              </div>
              <p className="text-slate-600">Rule Matched: {String(testResult.matched)}</p>
              {testResult.matchedClauses?.length > 0 && (
                <p className="font-mono text-[11px] text-slate-700">
                  Clauses: {testResult.matchedClauses.join(", ")}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
