"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "../../../components/layout/AppShell";
import { GovernanceSubNav } from "../../../components/governance/GovernanceSubNav";
import { api } from "../../../lib/api";
import { POLICY_CATEGORIES } from "@flowforge/shared";
import { Plus, Search, Shield, Copy, Ban, Archive, ArrowRight } from "lucide-react";

export default function GovernancePoliciesPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [status, setStatus] = useState("ALL");

  const { data: policiesResp, isLoading } = useQuery({
    queryKey: ["governance-policies", category, status, search],
    queryFn: () => api.governance.listPolicies({ category, status, search }),
  });

  const publishMutation = useMutation({
    mutationFn: (id: string) => api.governance.publishPolicy(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["governance-policies"] }),
  });

  const disableMutation = useMutation({
    mutationFn: (id: string) => api.governance.disablePolicy(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["governance-policies"] }),
  });

  const retireMutation = useMutation({
    mutationFn: (id: string) => api.governance.retirePolicy(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["governance-policies"] }),
  });

  const cloneMutation = useMutation({
    mutationFn: (p: any) =>
      api.governance.clonePolicy(p.id, {
        slug: `${p.slug}-copy-${Date.now().toString(36).slice(-4)}`,
        name: `${p.name} (Copy)`,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["governance-policies"] }),
  });

  const policies = policiesResp?.data || [];

  return (
    <AppShell
      title="Governance Policy Library"
      description="Create, version, test, and enforce mandatory or advisory policies across the workflow lifecycle."
      action={
        <Link
          href="/governance/policies/new"
          className="inline-flex items-center gap-2 rounded-lg bg-[#6558E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5446D9]"
        >
          <Plus className="h-4 w-4" /> Create Policy
        </Link>
      }
    >
      <GovernanceSubNav />

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search policies by name or slug..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-xs"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="ALL">All Categories</option>
            {POLICY_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="DRAFT">DRAFT</option>
            <option value="DISABLED">DISABLED</option>
            <option value="RETIRED">RETIRED</option>
          </select>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {isLoading ? (
            <p className="p-8 text-center text-xs text-slate-500">Loading governance policies...</p>
          ) : policies.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 space-y-2">
              <Shield className="mx-auto h-8 w-8 text-slate-300" />
              <p>No workflow governance policies defined yet.</p>
              <Link href="/governance/policies/new" className="text-[#6558E8] font-semibold hover:underline">
                Author your first declarative policy →
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Policy</th>
                    <th className="px-4 py-3 font-semibold">Category & Scope</th>
                    <th className="px-4 py-3 font-semibold">Mode / Decision</th>
                    <th className="px-4 py-3 font-semibold">Version & Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {policies.map((p: any) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <Link href={`/governance/policies/${p.id}`} className="font-bold text-slate-900 hover:text-[#6558E8]">
                          {p.name}
                        </Link>
                        <p className="text-[11px] font-mono text-slate-500">{p.slug}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <p className="font-semibold">{p.category}</p>
                        <p className="text-[11px]">{p.scopeType}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold ${
                            p.enforcementMode === "MANDATORY" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {p.enforcementMode}
                        </span>{" "}
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {p.defaultDecision}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-semibold text-slate-700">v{p.currentVersionNumber}</span>{" "}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            p.status === "ACTIVE"
                              ? "bg-emerald-50 text-emerald-700"
                              : p.status === "DRAFT"
                              ? "bg-blue-50 text-blue-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        {p.status === "DRAFT" && (
                          <button
                            onClick={() => publishMutation.mutate(p.id)}
                            className="text-emerald-600 font-semibold hover:underline"
                          >
                            Publish
                          </button>
                        )}
                        <button
                          onClick={() => cloneMutation.mutate(p)}
                          className="inline-flex items-center gap-0.5 text-slate-600 hover:text-slate-900"
                          title="Clone Policy"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        {p.status === "ACTIVE" && (
                          <button
                            onClick={() => disableMutation.mutate(p.id)}
                            className="text-amber-600 hover:text-amber-800"
                            title="Disable Policy"
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {p.status !== "RETIRED" && (
                          <button
                            onClick={() => retireMutation.mutate(p.id)}
                            className="text-red-600 hover:text-red-800"
                            title="Retire Policy"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <Link
                          href={`/governance/policies/${p.id}`}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Open <ArrowRight className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
