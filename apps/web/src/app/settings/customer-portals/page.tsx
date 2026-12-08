"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "../../../components/layout/AppShell";
import { api } from "../../../lib/api";
import {
  ExternalLink,
  Plus,
  Globe,
  Users,
  FileText,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Settings2,
} from "lucide-react";

export default function CustomerPortalsAdminPage() {
  const queryClient = useQueryClient();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#2563EB");
  const [heroBannerColor, setHeroBannerColor] = useState("#0F172A");
  const [welcomeTitle, setWelcomeTitle] = useState("Welcome to Your Client Portal");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: portalsResp, isLoading } = useQuery({
    queryKey: ["admin-customer-portals"],
    queryFn: () => api.customerPortals.list(),
  });

  const { data: analyticsResp } = useQuery({
    queryKey: ["admin-customer-portal-analytics-all"],
    queryFn: () => api.customerPortals.analytics(undefined, 30),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.customerPortals.create({
        name,
        slug,
        description,
        brandingConfig: {
          primaryColor,
          accentColor: primaryColor,
          heroBannerColor,
          headerTitle: name,
          welcomeTitle,
        },
      }),
    onSuccess: () => {
      setShowCreateModal(false);
      setName("");
      setSlug("");
      setDescription("");
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ["admin-customer-portals"] });
    },
    onError: (err: any) => setErrorMsg(err?.message || "Failed to create portal"),
  });

  const portals = portalsResp?.data || [];
  const analytics = analyticsResp?.data?.summary;

  return (
    <AppShell
      title="Enterprise Customer Portals"
      description="Create branded, strictly isolated self-service portals for external customer accounts."
      action={
        <button
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1D4ED8] transition-colors"
        >
          <Plus className="h-4 w-4" /> Create Customer Portal
        </button>
      }
    >
      <div className="space-y-6">
        {/* Top Metrics */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Active Portals</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <Globe className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900">
              {portals.filter((p: any) => p.status === "ACTIVE").length}
            </p>
            <p className="mt-1 text-xs text-slate-500">{portals.length} configured portals total</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">External Members</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900">{analytics?.activeExternalMembers ?? 0}</p>
            <p className="mt-1 text-xs text-slate-500">Strictly external customer identities</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Requests (30d)</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <Sparkles className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900">{analytics?.requestsSubmittedInWindow ?? 0}</p>
            <p className="mt-1 text-xs text-slate-500">Governed self-service workflow runs</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Document Downloads</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <FileText className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900">{analytics?.totalDocumentDownloads ?? 0}</p>
            <p className="mt-1 text-xs text-slate-500">{analytics?.documentsAvailable ?? 0} shared deliverables</p>
          </div>
        </div>

        {/* Portals List */}
        {isLoading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Loading customer portals...
          </div>
        ) : portals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <Globe className="mx-auto h-10 w-10 text-slate-400" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">No Customer Portals Configured</h3>
            <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
              Launch a dedicated, white-labeled self-service portal where customers can trigger approved workflows, track issues, download deliverables, and collaborate on strategic goals.
            </p>
            <button
              onClick={() => setShowCreateModal(true)}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <Plus className="h-4 w-4" /> Create First Portal
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {portals.map((portal: any) => {
              const branding = portal.brandingConfig || {};
              return (
                <div
                  key={portal.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs hover:shadow-md transition-shadow"
                >
                  <div>
                    <div
                      className="h-2.5 w-full"
                      style={{ backgroundColor: branding.primaryColor || "#2563EB" }}
                    />
                    <div className="p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-base font-bold text-slate-900">{portal.name}</h3>
                          <p className="text-xs font-mono text-slate-500">/portal/login?portal={portal.slug}</p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            portal.status === "ACTIVE" && !portal.maintenanceMode
                              ? "bg-emerald-50 text-emerald-700"
                              : portal.maintenanceMode
                              ? "bg-amber-50 text-amber-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {portal.status === "ACTIVE" && !portal.maintenanceMode ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" />
                          )}
                          {portal.maintenanceMode ? "MAINTENANCE" : portal.status}
                        </span>
                      </div>
                      {portal.description && (
                        <p className="mt-2.5 text-sm text-slate-600 line-clamp-2">{portal.description}</p>
                      )}

                      <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-center">
                        <div>
                          <p className="text-sm font-bold text-slate-900">{portal._count?.memberships ?? 0}</p>
                          <p className="text-[11px] text-slate-500">Members</p>
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900">{portal._count?.requestForms ?? 0}</p>
                          <p className="text-[11px] text-slate-500">Forms</p>
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900">{portal._count?.workflowRequests ?? 0}</p>
                          <p className="text-[11px] text-slate-500">Requests</p>
                        </div>
                      </div>

                      {portal.customDomain && (
                        <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
                          <span className="truncate font-mono">{portal.customDomain}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold">
                            {portal.domainStatus}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-3">
                    <Link
                      href={`/portal/login?portal=${portal.slug}`}
                      target="_blank"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
                    >
                      Open Portal <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href={`/settings/customer-portals/${portal.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <Settings2 className="h-3.5 w-3.5" /> Manage <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Portal Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">Create Customer Portal</h2>
            <p className="mt-1 text-xs text-slate-500">
              External users sign in here separately from internal FlowForge workspace administration.
            </p>
            {errorMsg && (
              <div className="mt-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {errorMsg}
              </div>
            )}
            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Portal Name</label>
                <input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!slug) {
                      setSlug(
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, "-")
                          .replace(/^-|-$/g, "")
                      );
                    }
                  }}
                  placeholder="Acme Customer Support & Onboarding"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">URL Slug</label>
                <input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                  placeholder="acme-support"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Self-service workflow requests, support tracking, and onboarding portal."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Primary Brand Color</label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="h-9 w-12 rounded border border-slate-300 cursor-pointer"
                    />
                    <input
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Hero Banner Color</label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="color"
                      value={heroBannerColor}
                      onChange={(e) => setHeroBannerColor(e.target.value)}
                      className="h-9 w-12 rounded border border-slate-300 cursor-pointer"
                    />
                    <input
                      value={heroBannerColor}
                      onChange={(e) => setHeroBannerColor(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Welcome Banner Headline</label>
                <input
                  value={welcomeTitle}
                  onChange={(e) => setWelcomeTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                disabled={!name || !slug || createMutation.isPending}
                onClick={() => createMutation.mutate()}
                className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {createMutation.isPending ? "Creating..." : "Create Portal"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
