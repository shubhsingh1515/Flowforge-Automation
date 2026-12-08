"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "../../../../components/layout/AppShell";
import { api } from "../../../../lib/api";
import { CUSTOMER_PORTAL_ROLES } from "@flowforge/shared";
import {
  ArrowLeft,
  ExternalLink,
  Copy,
  Check,
  Shield,
  Globe,
  Users,
  FileText,
  Workflow as WorkflowIcon,
  Share2,
  Code2,
  BarChart3,
  Plus,
  Trash2,
} from "lucide-react";

type AdminTab = "branding" | "domain" | "members" | "forms" | "sharing" | "embeds" | "analytics";

export default function CustomerPortalDetailAdminPage() {
  const params = useParams<{ id: string }>();
  const portalId = params.id;
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<AdminTab>("branding");
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const { data: portalResp, isLoading } = useQuery({
    queryKey: ["admin-customer-portal", portalId],
    queryFn: () => api.customerPortals.get(portalId),
  });
  const portal = portalResp?.data;

  // Supporting workspace entities
  const { data: accountsResp } = useQuery({
    queryKey: ["workspace-customer-accounts-select"],
    queryFn: () => api.customers.listAccounts(),
  });
  const { data: workflowsResp } = useQuery({
    queryKey: ["workspace-workflows-select"],
    queryFn: () => api.workflows.list(),
  });
  const { data: membersResp } = useQuery({
    queryKey: ["admin-portal-members", portalId],
    queryFn: () => api.customerPortals.listMembers(portalId),
  });
  const { data: invitesResp } = useQuery({
    queryKey: ["admin-portal-invitations", portalId],
    queryFn: () => api.customerPortals.listInvitations(portalId),
  });
  const { data: formsResp } = useQuery({
    queryKey: ["admin-portal-forms", portalId],
    queryFn: () => api.customerPortals.listRequestForms(portalId),
  });
  const { data: sharesResp } = useQuery({
    queryKey: ["admin-portal-shares", portalId],
    queryFn: () => api.customerPortals.listShares(portalId),
  });
  const { data: docsResp } = useQuery({
    queryKey: ["admin-portal-docs", portalId],
    queryFn: () => api.customerPortals.listDocuments(portalId),
  });
  const { data: embedsResp } = useQuery({
    queryKey: ["admin-portal-embeds", portalId],
    queryFn: () => api.customerPortals.listEmbeds(portalId),
  });
  const { data: analyticsResp } = useQuery({
    queryKey: ["admin-portal-analytics", portalId],
    queryFn: () => api.customerPortals.analytics(portalId, 30),
  });

  // Branding state
  const [brandName, setBrandName] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [primaryColor, setPrimaryColor] = useState("#2563EB");
  const [heroBannerColor, setHeroBannerColor] = useState("#0F172A");
  const [welcomeTitle, setWelcomeTitle] = useState("");
  const [supportHours, setSupportHours] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [customDomain, setCustomDomain] = useState("");

  useEffect(() => {
    if (portal) {
      setBrandName(portal.name || "");
      setStatus(portal.status || "ACTIVE");
      setMaintenanceMode(Boolean(portal.maintenanceMode));
      setCustomDomain(portal.customDomain || "");
      const b = portal.brandingConfig || {};
      setPrimaryColor(b.primaryColor || "#2563EB");
      setHeroBannerColor(b.heroBannerColor || "#0F172A");
      setWelcomeTitle(b.welcomeTitle || "Welcome back");
      setSupportHours(b.supportHours || "");
      setSupportEmail(b.supportEmail || "");
    }
  }, [portal]);

  // Form states
  const [invAccountId, setInvAccountId] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invName, setInvName] = useState("");
  const [invRole, setInvRole] = useState("CUSTOMER_MEMBER");
  const [createdInviteUrl, setCreatedInviteUrl] = useState<string | null>(null);

  const [formWorkflowId, setFormWorkflowId] = useState("");
  const [formName, setFormName] = useState("");
  const [formSlug, setFormSlug] = useState("");
  const [formTitle, setFormTitle] = useState("");
  const [formRequireApproval, setFormRequireApproval] = useState(false);

  const [shareAccountId, setShareAccountId] = useState("");
  const [shareResourceType, setShareResourceType] = useState("OBJECTIVE");
  const [shareResourceId, setShareResourceId] = useState("");

  const [docAccountId, setDocAccountId] = useState("");
  const [docTitle, setDocTitle] = useState("");
  const [docCategory, setDocCategory] = useState("DELIVERABLE");
  const [docContent, setDocContent] = useState("FlowForge deliverable summary document.");

  const [embedName, setEmbedName] = useState("");
  const [embedType, setEmbedType] = useState("FEEDBACK_FORM");
  const [embedOrigins, setEmbedOrigins] = useState("http://localhost:3000");
  const [issuedEmbedUrl, setIssuedEmbedUrl] = useState<string | null>(null);

  const copyText = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const updatePortalMutation = useMutation({
    mutationFn: (payload: any) => api.customerPortals.update(portalId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-customer-portal", portalId] });
      setFeedbackMsg("Portal configuration saved.");
    },
  });

  const verifyDomainMutation = useMutation({
    mutationFn: () => api.customerPortals.verifyDomain(portalId),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["admin-customer-portal", portalId] });
      setFeedbackMsg(res.data?.details || "Domain check finished.");
    },
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      api.customerPortals.inviteMember(portalId, {
        customerAccountId: invAccountId,
        email: invEmail,
        name: invName || undefined,
        role: invRole,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["admin-portal-invitations", portalId] });
      setInvEmail("");
      setInvName("");
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setCreatedInviteUrl(`${origin}${res.data.acceptUrl}`);
      setFeedbackMsg("Invitation created! Copy the single-use acceptance link below.");
    },
  });

  const createFormMutation = useMutation({
    mutationFn: () =>
      api.customerPortals.createRequestForm(portalId, {
        workflowId: formWorkflowId,
        name: formName,
        slug: formSlug,
        title: formTitle || formName,
        requireApproval: formRequireApproval,
        fieldsJson: [
          { key: "summary", label: "Request Summary", type: "TEXT", required: true, placeholder: "Brief summary..." },
          { key: "details", label: "Details", type: "TEXTAREA", required: false },
          { key: "preferredDate", label: "Target Date", type: "DATE", required: false },
        ],
        publish: true,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-portal-forms", portalId] });
      setFormName("");
      setFormSlug("");
      setFormTitle("");
      setFeedbackMsg("Request form published to customer portal.");
    },
  });

  const createShareMutation = useMutation({
    mutationFn: () =>
      api.customerPortals.shareResource(portalId, {
        customerAccountId: shareAccountId,
        resourceType: shareResourceType,
        resourceId: shareResourceId,
        accessLevel: "COMMENT",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-portal-shares", portalId] });
      setShareResourceId("");
      setFeedbackMsg("Resource shared with customer account.");
    },
  });

  const uploadDocMutation = useMutation({
    mutationFn: () =>
      api.customerPortals.uploadDocument(portalId, {
        customerAccountId: docAccountId,
        title: docTitle,
        category: docCategory,
        fileName: `${docTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "deliverable"}.txt`,
        mimeType: "text/plain",
        contentBase64: typeof window !== "undefined" ? btoa(unescape(encodeURIComponent(docContent))) : "",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-portal-docs", portalId] });
      setDocTitle("");
      setFeedbackMsg("Deliverable uploaded securely to customer portal.");
    },
  });

  const createEmbedMutation = useMutation({
    mutationFn: () =>
      api.customerPortals.createEmbed(portalId, {
        name: embedName,
        widgetType: embedType,
        allowedOrigins: embedOrigins.split(",").map((s) => s.trim()).filter(Boolean),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-portal-embeds", portalId] });
      setEmbedName("");
      setFeedbackMsg("Embed widget configuration created.");
    },
  });

  if (isLoading || !portal) {
    return (
      <AppShell title="Portal Administration">
        <div className="p-8 text-sm text-slate-500">Loading portal workspace...</div>
      </AppShell>
    );
  }

  const accounts = Array.isArray(accountsResp?.data) ? accountsResp.data : [];
  const workflows = Array.isArray(workflowsResp?.data) ? workflowsResp.data : [];
  const members = membersResp?.data || [];
  const invitations = invitesResp?.data || [];
  const forms = formsResp?.data || [];
  const shares = sharesResp?.data || [];
  const docs = docsResp?.data || [];
  const embeds = embedsResp?.data || [];
  const analytics = analyticsResp?.data;

  const tabs: { id: AdminTab; label: string; icon: any }[] = [
    { id: "branding", label: "Branding & Access", icon: Shield },
    { id: "domain", label: "Custom Domain & DNS", icon: Globe },
    { id: "members", label: "Members & Invites", icon: Users },
    { id: "forms", label: "Workflow Forms", icon: WorkflowIcon },
    { id: "sharing", label: "Sharing & Docs", icon: Share2 },
    { id: "embeds", label: "Embedded Widgets", icon: Code2 },
    { id: "analytics", label: "Analytics", icon: BarChart3 },
  ];

  return (
    <AppShell
      title={portal.name}
      description={`Slug: /portal/login?portal=${portal.slug}`}
      action={
        <div className="flex items-center gap-2">
          <Link
            href="/settings/customer-portals"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> All Portals
          </Link>
          <Link
            href={`/portal/login?portal=${portal.slug}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
          >
            Launch External Portal <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      }
    >
      <div className="space-y-5">
        {feedbackMsg && (
          <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-800">
            <span>{feedbackMsg}</span>
            <button onClick={() => setFeedbackMsg(null)} className="font-bold">×</button>
          </div>
        )}

        {/* Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-slate-900 text-white"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {tab.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: BRANDING */}
        {activeTab === "branding" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900">Portal Identity & Branding</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Portal Name</label>
                  <input
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Lifecycle Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="MAINTENANCE">MAINTENANCE</option>
                    <option value="DRAFT">DRAFT</option>
                    <option value="ARCHIVED">ARCHIVED</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Primary Brand Color</label>
                  <input
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Hero Banner Color</label>
                  <input
                    value={heroBannerColor}
                    onChange={(e) => setHeroBannerColor(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">Welcome Title</label>
                  <input
                    value={welcomeTitle}
                    onChange={(e) => setWelcomeTitle(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Support Hours</label>
                  <input
                    value={supportHours}
                    onChange={(e) => setSupportHours(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Support Contact Email</label>
                  <input
                    value={supportEmail}
                    onChange={(e) => setSupportEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={maintenanceMode}
                  onChange={(e) => setMaintenanceMode(e.target.checked)}
                />
                Enable Maintenance Mode (temporarily pauses external portal actions with HTTP 503)
              </label>
              <div className="pt-2">
                <button
                  onClick={() =>
                    updatePortalMutation.mutate({
                      name: brandName,
                      status,
                      maintenanceMode,
                      brandingConfig: {
                        primaryColor,
                        accentColor: primaryColor,
                        heroBannerColor,
                        headerTitle: brandName,
                        welcomeTitle,
                        supportHours,
                        supportEmail,
                      },
                    })
                  }
                  className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  Save Portal Settings
                </button>
              </div>
            </div>

            {/* Live Brand Preview */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Live Branded Header Preview</h4>
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <div className="p-4 text-white" style={{ backgroundColor: heroBannerColor }}>
                  <p className="text-[11px] uppercase tracking-widest opacity-75">Welcome to your</p>
                  <p className="text-base font-bold mt-0.5">{brandName || portal.name}</p>
                  <p className="text-xs opacity-80 mt-1">{welcomeTitle}</p>
                </div>
                <div className="bg-slate-50 p-4 space-y-2">
                  <button
                    className="w-full rounded-lg py-2 text-xs font-semibold text-white"
                    style={{ backgroundColor: primaryColor }}
                  >
                    Submit Request Button
                  </button>
                  <p className="text-[11px] text-slate-500 text-center">
                    {supportHours || "Mon-Fri 9AM-6PM UTC"} · {supportEmail}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: DOMAIN & DNS */}
        {activeTab === "domain" && (
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 max-w-2xl">
            <h3 className="text-base font-bold text-slate-900">Custom Domain Verification & TLS Ingress</h3>
            <p className="text-xs text-slate-600">
              Bind a custom hostname (e.g. <code className="bg-slate-100 px-1 rounded">portal.acmecorp.com</code>).
              FlowForge generates a cryptographic TXT record token and performs live DNS TXT verification.
            </p>
            <div className="flex gap-2">
              <input
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                placeholder="portal.example.com"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
              <button
                onClick={() => updatePortalMutation.mutate({ customDomain: customDomain || null })}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
              >
                Save Domain
              </button>
            </div>
            {portal.customDomain && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-700">Verification Status:</span>
                  <span className="font-bold text-slate-900">{portal.domainStatus}</span>
                </div>
                <div>
                  <span className="font-semibold text-slate-700">Required DNS TXT Record:</span>
                  <p className="mt-1 font-mono bg-white border border-slate-200 p-2 rounded">
                    Host: _flowforge-verify.{portal.customDomain}
                    <br />
                    Value: {portal.domainVerificationToken}
                  </p>
                </div>
                <div className="flex justify-between items-center pt-2">
                  <span className="text-slate-500">TLS Status: {portal.tlsStatus}</span>
                  <button
                    onClick={() => verifyDomainMutation.mutate()}
                    className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Verify DNS Record Now
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: MEMBERS & INVITATIONS */}
        {activeTab === "members" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Invite External Customer User</h3>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Customer Account</label>
                <select
                  value={invAccountId}
                  onChange={(e) => setInvAccountId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="">Select customer account...</option>
                  {accounts.map((a: any) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Customer Email</label>
                <input
                  value={invEmail}
                  onChange={(e) => setInvEmail(e.target.value)}
                  placeholder="jane@acme.com"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Full Name</label>
                <input
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  placeholder="Jane Customer"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">External Portal Role</label>
                <select
                  value={invRole}
                  onChange={(e) => setInvRole(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  {CUSTOMER_PORTAL_ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              <button
                disabled={!invAccountId || !invEmail || inviteMutation.isPending}
                onClick={() => inviteMutation.mutate()}
                className="w-full rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                Send Portal Invitation
              </button>

              {createdInviteUrl && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs space-y-1.5">
                  <p className="font-semibold text-emerald-900">Single-use Acceptance URL:</p>
                  <p className="font-mono break-all text-[11px] text-emerald-800">{createdInviteUrl}</p>
                  <button
                    onClick={() => copyText("invite", createdInviteUrl)}
                    className="inline-flex items-center gap-1 rounded bg-white border border-emerald-300 px-2 py-1 text-[11px] font-semibold text-emerald-800"
                  >
                    {copiedKey === "invite" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    Copy Invite Link
                  </button>
                </div>
              )}
            </div>

            <div className="lg:col-span-2 space-y-5">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-bold text-slate-900 mb-3">Active External Members ({members.length})</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2">User</th>
                        <th className="py-2">Customer Account</th>
                        <th className="py-2">Role</th>
                        <th className="py-2">Status</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {members.map((m: any) => (
                        <tr key={m.id}>
                          <td className="py-2.5">
                            <p className="font-semibold text-slate-900">{m.identity?.name}</p>
                            <p className="text-[11px] text-slate-500">{m.identity?.email}</p>
                          </td>
                          <td className="py-2.5 text-slate-700">{m.customerAccount?.name}</td>
                          <td className="py-2.5">
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px]">{m.role}</span>
                          </td>
                          <td className="py-2.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                m.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                              }`}
                            >
                              {m.status}
                            </span>
                          </td>
                          <td className="py-2.5 text-right space-x-2">
                            {m.status === "ACTIVE" ? (
                              <button
                                onClick={async () => {
                                  await api.customerPortals.updateMember(portalId, m.id, { status: "SUSPENDED" });
                                  queryClient.invalidateQueries({ queryKey: ["admin-portal-members", portalId] });
                                }}
                                className="text-red-600 font-semibold hover:underline"
                              >
                                Suspend
                              </button>
                            ) : (
                              <button
                                onClick={async () => {
                                  await api.customerPortals.updateMember(portalId, m.id, { status: "ACTIVE" });
                                  queryClient.invalidateQueries({ queryKey: ["admin-portal-members", portalId] });
                                }}
                                className="text-emerald-600 font-semibold hover:underline"
                              >
                                Reactivate
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-bold text-slate-900 mb-3">Invitations ({invitations.length})</h3>
                <div className="space-y-2">
                  {invitations.map((inv: any) => (
                    <div key={inv.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900">{inv.email}</span>{" "}
                        <span className="text-slate-500">({inv.customerAccount?.name} · {inv.role})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-white px-2 py-0.5 font-semibold text-slate-700 border border-slate-200">
                          {inv.status}
                        </span>
                        {inv.status === "PENDING" && (
                          <button
                            onClick={async () => {
                              await api.customerPortals.revokeInvitation(portalId, inv.id);
                              queryClient.invalidateQueries({ queryKey: ["admin-portal-invitations", portalId] });
                            }}
                            className="text-red-600 font-semibold hover:underline"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: WORKFLOW REQUEST FORMS */}
        {activeTab === "forms" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Publish Self-Service Request Form</h3>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Target Approved Workflow</label>
                <select
                  value={formWorkflowId}
                  onChange={(e) => setFormWorkflowId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="">Select workflow...</option>
                  {workflows.map((w: any) => (
                    <option key={w.id} value={w.id}>{w.name} ({w.status})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Form Name</label>
                <input
                  value={formName}
                  onChange={(e) => {
                    setFormName(e.target.value);
                    if (!formSlug) {
                      setFormSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
                    }
                  }}
                  placeholder="Data Sync & Report Request"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Slug</label>
                <input
                  value={formSlug}
                  onChange={(e) => setFormSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                  placeholder="data-sync-request"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Customer-Facing Headline</label>
                <input
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Request Automated Data Export"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={formRequireApproval}
                  onChange={(e) => setFormRequireApproval(e.target.checked)}
                />
                Require internal workspace approval before running
              </label>
              <button
                disabled={!formWorkflowId || !formName || !formSlug || createFormMutation.isPending}
                onClick={() => createFormMutation.mutate()}
                className="w-full rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                <Plus className="inline h-3.5 w-3.5 mr-1" /> Publish Request Form
              </button>
            </div>

            <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Published Request Forms ({forms.length})</h3>
              {forms.map((f: any) => (
                <div key={f.id} className="rounded-lg border border-slate-200 p-4 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{f.name}</p>
                    <p className="text-xs text-slate-500">
                      Workflow: <span className="font-semibold text-slate-700">{f.workflow?.name}</span> · Approval Gate:{" "}
                      {f.requireApproval ? "Required" : "Immediate"}
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    {f.status} (v{f.currentVersionNumber})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: RESOURCE SHARING & DOCUMENTS */}
        {activeTab === "sharing" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Share Resource */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Share Approved Resource with Customer Account</h3>
              <select
                value={shareAccountId}
                onChange={(e) => setShareAccountId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Select customer account...</option>
                {accounts.map((a: any) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={shareResourceType}
                  onChange={(e) => setShareResourceType(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="CONTRACT">CONTRACT</option>
                  <option value="OBJECTIVE">OBJECTIVE</option>
                  <option value="INITIATIVE">INITIATIVE</option>
                  <option value="EXECUTIVE_REVIEW">EXECUTIVE_REVIEW</option>
                </select>
                <input
                  value={shareResourceId}
                  onChange={(e) => setShareResourceId(e.target.value)}
                  placeholder="Resource UUID"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <button
                disabled={!shareAccountId || !shareResourceId || createShareMutation.isPending}
                onClick={() => createShareMutation.mutate()}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                Grant External Share
              </button>

              <div className="pt-3 border-t border-slate-100 space-y-2">
                {shares.map((s: any) => (
                  <div key={s.id} className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-lg">
                    <div>
                      <span className="font-bold">{s.resourceType}</span> · {s.customerAccount?.name}
                    </div>
                    {s.isActive ? (
                      <button
                        onClick={async () => {
                          await api.customerPortals.revokeShare(portalId, s.id);
                          queryClient.invalidateQueries({ queryKey: ["admin-portal-shares", portalId] });
                        }}
                        className="text-red-600 font-semibold hover:underline"
                      >
                        Revoke
                      </button>
                    ) : (
                      <span className="text-slate-400">Revoked</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Documents */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Shared Documents & Deliverables ({docs.length})</h3>
              <select
                value={docAccountId}
                onChange={(e) => setDocAccountId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Select customer account...</option>
                {accounts.map((a: any) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Document Title"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="DELIVERABLE">DELIVERABLE</option>
                  <option value="ONBOARDING">ONBOARDING</option>
                  <option value="REPORT">REPORT</option>
                  <option value="CONTRACT">CONTRACT</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={docContent}
                onChange={(e) => setDocContent(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                disabled={!docAccountId || !docTitle || uploadDocMutation.isPending}
                onClick={() => uploadDocMutation.mutate()}
                className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                Publish Document to Portal
              </button>
              <div className="pt-3 border-t border-slate-100 space-y-2">
                {docs.map((d: any) => (
                  <div key={d.id} className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-lg">
                    <div>
                      <FileText className="inline h-3.5 w-3.5 mr-1 text-blue-600" />
                      <span className="font-semibold">{d.title}</span> ({d.category} · {d.downloadCount} downloads)
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: EMBEDDED WIDGETS */}
        {activeTab === "embeds" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Create Origin-Allowlisted Embed</h3>
              <input
                value={embedName}
                onChange={(e) => setEmbedName(e.target.value)}
                placeholder="Widget Name (e.g. App Feedback)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <select
                value={embedType}
                onChange={(e) => setEmbedType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="FEEDBACK_FORM">FEEDBACK_FORM</option>
                <option value="WORKFLOW_REQUEST">WORKFLOW_REQUEST</option>
                <option value="EXECUTION_STATUS">EXECUTION_STATUS</option>
                <option value="SURVEY">SURVEY</option>
                <option value="ACTIVITY_SUMMARY">ACTIVITY_SUMMARY</option>
              </select>
              <input
                value={embedOrigins}
                onChange={(e) => setEmbedOrigins(e.target.value)}
                placeholder="Allowed Origins (comma separated)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
              />
              <button
                disabled={!embedName || createEmbedMutation.isPending}
                onClick={() => createEmbedMutation.mutate()}
                className="w-full rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                Create Embed Config
              </button>
              {issuedEmbedUrl && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs space-y-1">
                  <p className="font-semibold text-indigo-900">Signed Embed URL:</p>
                  <p className="font-mono break-all text-[11px]">{issuedEmbedUrl}</p>
                </div>
              )}
            </div>

            <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Configured Embed Widgets ({embeds.length})</h3>
              {embeds.map((cfg: any) => (
                <div key={cfg.id} className="rounded-lg border border-slate-200 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{cfg.name}</p>
                      <p className="text-xs text-slate-500">
                        {cfg.widgetType} · Origins: {(cfg.allowedOrigins || []).join(", ")}
                      </p>
                    </div>
                    {accounts[0] && (
                      <button
                        onClick={async () => {
                          const res = await api.customerPortals.issueEmbedToken(portalId, {
                            embedConfigId: cfg.id,
                            customerAccountId: invAccountId || accounts[0].id,
                          });
                          const origin = typeof window !== "undefined" ? window.location.origin : "";
                          setIssuedEmbedUrl(`${origin}${res.data.embedPath}`);
                          queryClient.invalidateQueries({ queryKey: ["admin-portal-embeds", portalId] });
                        }}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        Issue Scoped Token
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 7: ANALYTICS */}
        {activeTab === "analytics" && analytics && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Active External Users (30d)</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{analytics.summary.activeExternalUsersInWindow}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Portal Workflow Requests (30d)</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{analytics.summary.requestsSubmittedInWindow}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Total Document Downloads</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{analytics.summary.totalDocumentDownloads}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Portal Feedback Count</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{analytics.summary.portalFeedbackSubmittedInWindow}</p>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
