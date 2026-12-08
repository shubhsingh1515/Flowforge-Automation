"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PortalShell } from "../../../components/portal/PortalShell";
import { api } from "../../../lib/api";
import {
  Send,
  CheckCircle2,
  LifeBuoy,
  FileText,
  Megaphone,
  Search,
  ArrowRight,
  Clock,
  Sparkles,
} from "lucide-react";

const STATUS_BADGE: Record<string, string> = {
  SUBMITTED: "bg-slate-100 text-slate-700",
  ACCEPTED: "bg-blue-50 text-blue-700",
  QUEUED: "bg-blue-50 text-blue-700",
  RUNNING: "bg-indigo-50 text-indigo-700",
  WAITING_FOR_INPUT: "bg-amber-50 text-amber-700",
  SUCCEEDED: "bg-emerald-50 text-emerald-700",
  FAILED: "bg-red-50 text-red-700",
  CANCELLED: "bg-slate-100 text-slate-500",
};

export default function PortalDashboardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [helpSearch, setHelpSearch] = useState("");

  const { data: overviewResp, isLoading } = useQuery({
    queryKey: ["external-portal-overview"],
    queryFn: () => api.externalPortal.overview(),
    refetchInterval: 15000,
  });

  const completeTaskMutation = useMutation({
    mutationFn: (taskId: string) => api.externalPortal.completeTask(taskId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["external-portal-overview"] });
    },
  });

  if (isLoading || !overviewResp?.data) {
    return (
      <PortalShell>
        <div className="p-8 text-sm text-slate-500">Loading your portal dashboard...</div>
      </PortalShell>
    );
  }

  const data = overviewResp.data;
  const portal = data.portal || {};
  const branding = portal.brandingConfig || {};
  const kpis = data.kpis || {};
  const primaryColor = branding.primaryColor || "#2563EB";
  const heroColor = branding.heroBannerColor || "#0F172A";

  const statusDist: { status: string; count: number }[] = data.requestStatusDistribution || [];
  const totalDist = statusDist.reduce((acc, s) => acc + s.count, 0);

  return (
    <PortalShell>
      <div className="space-y-6">
        {/* Welcome Hero Banner (Image 1 & Image 3 fusion) */}
        <div
          className="rounded-3xl p-6 sm:p-8 text-white shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4"
          style={{ backgroundColor: heroColor }}
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest opacity-75">
              {portal.name} · Self-Service Workspace
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight">
              {branding.welcomeTitle || "Welcome to Your Client Portal"}
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm opacity-80 max-w-2xl">
              {branding.welcomeSubtitle ||
                "Track workflow requests, complete onboarding tasks, collaborate on issues, and access deliverables."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/portal/requests"
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-transform hover:scale-[1.02]"
              style={{ backgroundColor: primaryColor }}
            >
              <Send className="h-3.5 w-3.5" /> New Request
            </Link>
            <Link
              href="/portal/issues"
              className="inline-flex items-center gap-2 rounded-xl bg-white/10 border border-white/20 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/20"
            >
              <LifeBuoy className="h-3.5 w-3.5" /> Report Issue
            </Link>
          </div>
        </div>

        {/* 4 Colorful KPI Cards (Image 1 reference) */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Link
            href="/portal/requests"
            className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs hover:shadow-md transition-shadow"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <Send className="h-4 w-4" />
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900">{kpis.totalRequests ?? 0}</p>
            <p className="text-xs font-semibold text-slate-600">Workflow Requests</p>
            <p className="mt-0.5 text-[11px] text-blue-600 font-medium">{kpis.openRequests ?? 0} active</p>
          </Link>

          <Link
            href="/portal/tasks"
            className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs hover:shadow-md transition-shadow"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-xs">
              <CheckCircle2 className="h-4 w-4" />
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900">{kpis.completedTasks ?? 0}/{kpis.totalTasks ?? 0}</p>
            <p className="text-xs font-semibold text-slate-600">Tasks Completed</p>
            <p className="mt-0.5 text-[11px] text-emerald-600 font-medium">{kpis.pendingTasks ?? 0} remaining</p>
          </Link>

          <Link
            href="/portal/issues"
            className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs hover:shadow-md transition-shadow"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
              <LifeBuoy className="h-4 w-4" />
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900">{kpis.openIssues ?? 0}</p>
            <p className="text-xs font-semibold text-slate-600">Open Support Issues</p>
            <p className="mt-0.5 text-[11px] text-amber-600 font-medium">Direct collaboration</p>
          </Link>

          <Link
            href="/portal/documents"
            className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs hover:shadow-md transition-shadow"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500 text-white shadow-xs">
              <FileText className="h-4 w-4" />
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900">{kpis.documentsCount ?? 0}</p>
            <p className="text-xs font-semibold text-slate-600">Shared Deliverables</p>
            <p className="mt-0.5 text-[11px] text-indigo-600 font-medium">{kpis.pendingSurveysCount ?? 0} pending surveys</p>
          </Link>
        </div>

        {/* Main 3-Column Bento Grid: Left (Requests, Help Banner, Tasks), Right (Status Overview, Announcements, Live Activity) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            {/* Search / Help Banner (Image 1 reference) */}
            <div className="rounded-2xl border border-blue-100 bg-gradient-to-r from-[#EEF4FF] to-[#F7F9FF] p-5">
              <h2 className="text-base font-bold text-slate-900">How can we help you today?</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Search your support issues or start an automated workflow request.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  router.push(`/portal/issues?search=${encodeURIComponent(helpSearch)}`);
                }}
                className="mt-3 flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    value={helpSearch}
                    onChange={(e) => setHelpSearch(e.target.value)}
                    placeholder="Search issues, onboarding steps, or solutions..."
                    className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-white"
                  style={{ backgroundColor: primaryColor }}
                >
                  Search
                </button>
              </form>
            </div>

            {/* Recent Workflow Requests Table (Image 1 reference) */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-slate-900">My Recent Requests</h3>
                <Link href="/portal/requests" className="text-xs font-semibold text-blue-600 hover:underline">
                  View All →
                </Link>
              </div>
              {data.recentRequests.length === 0 ? (
                <div className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                  No workflow requests submitted yet.{" "}
                  <Link href="/portal/requests" className="text-blue-600 font-semibold underline">
                    Submit your first request
                  </Link>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-slate-400">
                      <tr>
                        <th className="py-2 font-semibold">Reference</th>
                        <th className="py-2 font-semibold">Request</th>
                        <th className="py-2 font-semibold">Status</th>
                        <th className="py-2 font-semibold text-right">Submitted</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.recentRequests.map((req: any) => (
                        <tr key={req.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 font-mono font-semibold text-slate-700">{req.referenceNumber}</td>
                          <td className="py-2.5 text-slate-900 font-medium">{req.title}</td>
                          <td className="py-2.5">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                STATUS_BADGE[req.status] || "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {req.status}
                            </span>
                          </td>
                          <td className="py-2.5 text-right text-slate-500">
                            {new Date(req.submittedAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Your Tasks Checklist (Image 3 reference) */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-slate-900">Your Onboarding & Collaboration Tasks</h3>
                <Link href="/portal/tasks" className="text-xs font-semibold text-blue-600 hover:underline">
                  All Tasks →
                </Link>
              </div>
              {data.tasks.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No assigned customer tasks yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.tasks.slice(0, 5).map((task: any) => {
                    const done = task.status === "COMPLETED";
                    return (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            disabled={done || completeTaskMutation.isPending}
                            onClick={() => completeTaskMutation.mutate(task.id)}
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                              done
                                ? "border-emerald-500 bg-emerald-500 text-white"
                                : "border-slate-300 bg-white hover:border-blue-500"
                            }`}
                            title={done ? "Completed" : "Mark completed"}
                          >
                            {done && <CheckCircle2 className="h-3.5 w-3.5" />}
                          </button>
                          <div className="min-w-0">
                            <p className={`font-semibold truncate ${done ? "line-through text-slate-400" : "text-slate-900"}`}>
                              {task.title}
                            </p>
                            {task.dueDate && (
                              <p className="text-[11px] text-slate-500">
                                Due {new Date(task.dueDate).toLocaleDateString()}
                              </p>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {task.status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Rail: Request Status Overview, Announcements, Activity Feed (Image 1 & 3 reference) */}
          <div className="space-y-6">
            {/* Status Breakdown Card */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
              <h3 className="text-sm font-bold text-slate-900 mb-3">Request Status Overview</h3>
              {totalDist === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No execution telemetry yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {statusDist.map((item) => {
                    const pct = Math.round((item.count / totalDist) * 100);
                    return (
                      <div key={item.status} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-semibold text-slate-700">{item.status}</span>
                          <span className="text-slate-500">
                            {item.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${pct}%`, backgroundColor: primaryColor }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Announcements */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">Announcements</h3>
              </div>
              {data.announcements.length === 0 ? (
                <p className="text-xs text-slate-500">All portal systems operating normally.</p>
              ) : (
                data.announcements.map((a: any) => (
                  <div key={a.id} className="rounded-xl bg-slate-50 p-3 text-xs space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      <span className="font-bold text-slate-900">{a.title}</span>
                    </div>
                    <p className="text-slate-600 leading-relaxed">{a.body}</p>
                  </div>
                ))
              )}
            </div>

            {/* Live Activity Feed (Image 3 right rail) */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Recent Activity</h3>
                <Sparkles className="h-4 w-4 text-slate-400" />
              </div>
              {data.recentActivity.length === 0 ? (
                <p className="text-xs text-slate-500">No recent updates yet.</p>
              ) : (
                <div className="space-y-3">
                  {data.recentActivity.slice(0, 5).map((act: any) => (
                    <div key={act.id} className="border-l-2 border-blue-200 pl-3 text-xs">
                      <p className="font-semibold text-slate-800">{act.title}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{act.message}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {new Date(act.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Links */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-2">
              <h3 className="text-sm font-bold text-slate-900 mb-2">Quick Links</h3>
              {[
                { label: "Submit Workflow Request", href: "/portal/requests" },
                { label: "View Shared Deliverables", href: "/portal/documents" },
                { label: "Goals & Executive Reviews", href: "/portal/collaboration" },
                { label: "Share Feedback or Take Survey", href: "/portal/surveys" },
              ].map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {l.label} <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </PortalShell>
  );
}
