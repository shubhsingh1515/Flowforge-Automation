"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PortalShell } from "../../../components/portal/PortalShell";
import { api } from "../../../lib/api";
import { LifeBuoy, Search, Plus, MessageSquare, RotateCcw, Flag } from "lucide-react";

const ISSUE_BADGE: Record<string, string> = {
  OPEN: "bg-emerald-50 text-emerald-700",
  TRIAGED: "bg-blue-50 text-blue-700",
  INVESTIGATING: "bg-amber-50 text-amber-700",
  ACTION_PLANNED: "bg-indigo-50 text-indigo-700",
  IN_PROGRESS: "bg-blue-50 text-blue-700",
  RESOLVED: "bg-slate-100 text-slate-700",
  VERIFIED: "bg-emerald-50 text-emerald-700",
  CLOSED: "bg-slate-100 text-slate-500",
};

function PortalIssuesInner() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [searchText, setSearchText] = useState(searchParams.get("search") || "");
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);

  const [showNewModal, setShowNewModal] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newPriority, setNewPriority] = useState("MEDIUM");
  const [commentBody, setCommentBody] = useState("");

  useEffect(() => {
    const q = searchParams.get("search");
    if (q !== null) setSearchText(q);
  }, [searchParams]);

  const { data: issuesResp, isLoading } = useQuery({
    queryKey: ["external-portal-issues", statusFilter, categoryFilter, priorityFilter, searchText],
    queryFn: () =>
      api.externalPortal.listIssues({
        status: statusFilter,
        category: categoryFilter,
        priority: priorityFilter,
        search: searchText,
      }),
  });

  const issues = issuesResp?.data || [];
  const activeId = selectedIssueId || issues[0]?.id || null;

  const { data: detailResp } = useQuery({
    queryKey: ["external-portal-issue-detail", activeId],
    queryFn: () => api.externalPortal.getIssue(activeId!),
    enabled: Boolean(activeId),
  });

  const createIssueMutation = useMutation({
    mutationFn: () =>
      api.externalPortal.createIssue({
        title: newTitle,
        description: newDesc,
        priority: newPriority,
      }),
    onSuccess: (res) => {
      setShowNewModal(false);
      setNewTitle("");
      setNewDesc("");
      setSelectedIssueId(res.data.id);
      queryClient.invalidateQueries({ queryKey: ["external-portal-issues"] });
    },
  });

  const commentMutation = useMutation({
    mutationFn: (opts: { body: string; reopen?: boolean }) =>
      api.externalPortal.addIssueComment(activeId!, opts),
    onSuccess: () => {
      setCommentBody("");
      queryClient.invalidateQueries({ queryKey: ["external-portal-issue-detail", activeId] });
      queryClient.invalidateQueries({ queryKey: ["external-portal-issues"] });
    },
  });

  const detail = detailResp?.data;

  return (
    <PortalShell
      title="Support & Experience Issues"
      subtitle="Master-detail tracking with strictly separated external collaboration comments."
      action={
        <button
          onClick={() => setShowNewModal(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8]"
        >
          <Plus className="h-4 w-4" /> New Issue
        </button>
      }
    >
      {/* 3-Column Master-Detail Layout (Direct Visual Reference to Image 2) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Facet Sidebar: Views / Category / Priority */}
        <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-4 space-y-5 self-start">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">Views</p>
            <div className="space-y-1 text-xs">
              {["ALL", "OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 font-semibold ${
                    statusFilter === st ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <span>{st === "ALL" ? "All Issues" : st.replace("_", " ")}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">Priority</p>
            <div className="space-y-1 text-xs">
              {["ALL", "URGENT", "HIGH", "MEDIUM", "LOW"].map((p) => (
                <button
                  key={p}
                  onClick={() => setPriorityFilter(p)}
                  className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 font-medium ${
                    priorityFilter === p ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Flag className="h-3 w-3" /> {p === "ALL" ? "Any Priority" : p}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">Category</p>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">All Categories</option>
              <option value="PRODUCT_USABILITY">Product Usability</option>
              <option value="ONBOARDING">Onboarding</option>
              <option value="WORKFLOW_RELIABILITY">Workflow Reliability</option>
              <option value="INTEGRATION_QUALITY">Integrations</option>
              <option value="BILLING_EXPERIENCE">Billing</option>
            </select>
          </div>
        </div>

        {/* Center List Table */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white overflow-hidden self-start">
          <div className="border-b border-slate-100 p-3 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900">Issues ({issues.length})</span>
            <div className="relative flex-1 max-w-xs">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search title or #..."
                className="w-full rounded-lg border border-slate-200 pl-8 pr-2.5 py-1 text-xs focus:outline-none"
              />
            </div>
          </div>

          {isLoading ? (
            <p className="p-6 text-center text-xs text-slate-500">Loading issues...</p>
          ) : issues.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">No matching issues for your account.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {issues.map((issue: any) => (
                <div
                  key={issue.id}
                  onClick={() => setSelectedIssueId(issue.id)}
                  className={`cursor-pointer px-4 py-3 text-xs transition-colors flex items-center justify-between gap-3 ${
                    activeId === issue.id ? "bg-blue-50/70" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-slate-500">{issue.issueNumber}</span>
                      <span className="font-semibold text-slate-900 truncate">{issue.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {issue.category} · {issue.priority}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      ISSUE_BADGE[issue.status] || "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {issue.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Detail Panel (Image 2 right column) */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 space-y-4 self-start">
          {!detail ? (
            <div className="py-12 text-center text-xs text-slate-500">
              <LifeBuoy className="mx-auto h-8 w-8 text-slate-300 mb-2" />
              Select an issue to inspect timeline & comments
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <span className="text-xs font-mono font-bold text-blue-600">{detail.issueNumber}</span>
                  <h3 className="text-sm font-bold text-slate-900 mt-0.5">{detail.title}</h3>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${ISSUE_BADGE[detail.status]}`}>
                  {detail.status}
                </span>
              </div>

              <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700 leading-relaxed">
                {detail.description}
              </div>

              {detail.resolutionSummary && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <p className="font-bold">Resolution Summary</p>
                  <p className="mt-1">{detail.resolutionSummary}</p>
                </div>
              )}

              {/* External Conversation Thread */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5" /> External Thread ({detail.portalComments?.length || 0})
                </p>
                <div className="max-h-64 overflow-y-auto space-y-2">
                  {(detail.portalComments || []).map((c: any) => (
                    <div
                      key={c.id}
                      className={`rounded-xl p-3 text-xs ${
                        c.authorType === "EXTERNAL_CUSTOMER"
                          ? "bg-blue-50 border border-blue-100"
                          : "bg-slate-50 border border-slate-200"
                      }`}
                    >
                      <div className="flex justify-between text-[10px] font-semibold text-slate-500">
                        <span>{c.authorName}</span>
                        <span>{new Date(c.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="mt-1 text-slate-800">{c.body}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Add Comment / Request Reopen */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <textarea
                  rows={2}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Write a reply..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
                <div className="flex items-center justify-between gap-2">
                  {["RESOLVED", "VERIFIED", "CLOSED"].includes(detail.status) && (
                    <button
                      disabled={!commentBody.trim() || commentMutation.isPending}
                      onClick={() => commentMutation.mutate({ body: commentBody, reopen: true })}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-800 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3 w-3" /> Request Reopen
                    </button>
                  )}
                  <button
                    disabled={!commentBody.trim() || commentMutation.isPending}
                    onClick={() => commentMutation.mutate({ body: commentBody })}
                    className="ml-auto rounded-lg bg-[#2563EB] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                  >
                    Send Reply
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Create Issue Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Report Support Issue</h3>
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Issue summary"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="LOW">LOW</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HIGH">HIGH</option>
              <option value="URGENT">URGENT</option>
            </select>
            <textarea
              rows={3}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Describe what happened..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowNewModal(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={!newTitle.trim() || !newDesc.trim() || createIssueMutation.isPending}
                onClick={() => createIssueMutation.mutate()}
                className="rounded-lg bg-[#2563EB] px-4 py-1.5 text-xs font-bold text-white disabled:opacity-50"
              >
                Submit Issue
              </button>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}

export default function PortalIssuesPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F4F7FB]" />}>
      <PortalIssuesInner />
    </Suspense>
  );
}
