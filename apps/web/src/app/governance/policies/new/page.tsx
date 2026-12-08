"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "../../../../components/layout/AppShell";
import { GovernanceSubNav } from "../../../../components/governance/GovernanceSubNav";
import { PolicyRuleBuilder } from "../../../../components/governance/PolicyRuleBuilder";
import { api } from "../../../../lib/api";
import {
  POLICY_ACTIONS,
  POLICY_CATEGORIES,
  POLICY_DECISIONS,
  POLICY_SCOPE_TYPES,
  PolicyRuleNode,
} from "@flowforge/shared";

export default function NewGovernancePolicyPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("WORKFLOW_SECURITY");
  const [scopeType, setScopeType] = useState("WORKSPACE");
  const [enforcementMode, setEnforcementMode] = useState("MANDATORY");
  const [defaultDecision, setDefaultDecision] = useState("DENY");
  const [isWaivable, setIsWaivable] = useState(true);
  const [targetActions, setTargetActions] = useState<string[]>([
    "WORKFLOW_ACTIVATE",
    "WORKFLOW_PUBLISH",
    "PRODUCTION_PROMOTE",
  ]);
  const [explanation, setExplanation] = useState("");
  const [publishImmediately, setPublishImmediately] = useState(true);
  const [ruleAst, setRuleAst] = useState<PolicyRuleNode>({
    type: "AND",
    children: [{ type: "CONDITION", field: "hasUncertifiedConnector", operator: "EQUALS", value: true }],
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const toggleAction = (act: string) => {
    setTargetActions((prev) =>
      prev.includes(act) ? prev.filter((a) => a !== act) : [...prev, act]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await api.governance.createPolicy({
        name,
        slug,
        description,
        category,
        scopeType,
        enforcementMode,
        defaultDecision,
        isWaivable,
        targetActions,
        explanation: explanation || undefined,
        ruleAst,
        publishImmediately,
      });
      router.push(`/governance/policies/${res.data.id}`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to create governance policy");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell
      title="Author Workflow Governance Policy"
      description="Define safe, declarative condition trees with strict schema validation and zero arbitrary code execution."
    >
      <GovernanceSubNav />

      <form onSubmit={handleSubmit} className="max-w-4xl rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        {errorMsg && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Policy Name</label>
            <input
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!slug) {
                  setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
                }
              }}
              placeholder="Block Uncertified Production Connectors"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Policy Slug</label>
            <input
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
              placeholder="block-uncertified-prod-connectors"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              {POLICY_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Default Scope</label>
            <select
              value={scopeType}
              onChange={(e) => setScopeType(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              {POLICY_SCOPE_TYPES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Enforcement Mode</label>
            <select
              value={enforcementMode}
              onChange={(e) => setEnforcementMode(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="MANDATORY">MANDATORY (Fail-Closed Enforcement)</option>
              <option value="ADVISORY">ADVISORY (Warn Only)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Decision on Match</label>
            <select
              value={defaultDecision}
              onChange={(e) => setDefaultDecision(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              {POLICY_DECISIONS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Target Lifecycle Actions</label>
          <div className="flex flex-wrap gap-1.5">
            {POLICY_ACTIONS.map((act) => {
              const checked = targetActions.includes(act);
              return (
                <button
                  type="button"
                  key={act}
                  onClick={() => toggleAction(act)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                    checked
                      ? "border-[#6558E8] bg-[#6558E8]/10 text-[#6558E8]"
                      : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {act}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-2">Declarative Rule Builder</label>
          <PolicyRuleBuilder value={ruleAst} onChange={setRuleAst} />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">Human-Readable Violation Explanation</label>
          <textarea
            rows={2}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Explain why this policy triggers and how the author can resolve it."
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </div>

        <div className="flex flex-wrap gap-5 text-xs font-medium text-slate-700">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={isWaivable} onChange={(e) => setIsWaivable(e.target.checked)} />
            Allow time-bound policy exceptions (waivable)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={publishImmediately} onChange={(e) => setPublishImmediately(e.target.checked)} />
            Publish Version 1 immediately upon creation
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="submit"
            disabled={submitting || targetActions.length === 0}
            className="rounded-lg bg-[#6558E8] px-5 py-2 text-xs font-semibold text-white hover:bg-[#5446D9] disabled:opacity-50"
          >
            {submitting ? "Saving..." : publishImmediately ? "Create & Publish Policy" : "Save Draft Policy"}
          </button>
        </div>
      </form>
    </AppShell>
  );
}
