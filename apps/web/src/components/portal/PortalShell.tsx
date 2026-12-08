"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import {
  LayoutDashboard,
  Send,
  CheckSquare,
  LifeBuoy,
  FileText,
  MessageSquareHeart,
  Briefcase,
  Users,
  Bell,
  Clock,
  Search,
  LogOut,
  Menu,
  X,
  UserCircle2,
  Sparkles,
} from "lucide-react";

interface PortalShellProps {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
}

export function PortalShell({ children, title, subtitle, action }: PortalShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const { data: meResp, isLoading, isError } = useQuery({
    queryKey: ["external-portal-me"],
    queryFn: () => api.externalPortal.me(),
    retry: false,
  });

  const { data: notifResp, refetch: refetchNotifs } = useQuery({
    queryKey: ["external-portal-notifications"],
    queryFn: () => api.externalPortal.notifications(),
    enabled: Boolean(meResp?.data),
    refetchInterval: 15000,
  });

  useEffect(() => {
    if (isError) {
      router.replace("/portal/login");
    }
  }, [isError, router]);

  if (isLoading || !meResp?.data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7FB]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-3 border-blue-600 border-t-transparent" />
          <p className="text-xs font-semibold text-slate-600">Loading Customer Portal...</p>
        </div>
      </div>
    );
  }

  const me = meResp.data;
  const portal = me.portal || {};
  const branding = portal.brandingConfig || {};
  const primaryColor = branding.primaryColor || "#2563EB";
  const permissions: string[] = me.permissions || [];
  const notifications = notifResp?.data?.notifications || [];
  const unreadCount = notifResp?.data?.unreadCount || 0;

  const navItems = [
    { label: "Dashboard", href: "/portal/dashboard", icon: LayoutDashboard, perm: "portal.view" },
    { label: "Workflow Requests", href: "/portal/requests", icon: Send, perm: "portal.executions.view" },
    { label: "Your Tasks", href: "/portal/tasks", icon: CheckSquare, perm: "portal.tasks.view" },
    { label: "Support Issues", href: "/portal/issues", icon: LifeBuoy, perm: "portal.issues.view" },
    { label: "Documents & Files", href: "/portal/documents", icon: FileText, perm: "portal.documents.view" },
    { label: "Feedback & Surveys", href: "/portal/surveys", icon: MessageSquareHeart, perm: "portal.feedback.view" },
    { label: "Goals & Contracts", href: "/portal/collaboration", icon: Briefcase, perm: "portal.view" },
    { label: "Team & Account", href: "/portal/account", icon: Users, perm: "portal.view" },
  ].filter((item) => permissions.includes(item.perm));

  const handleLogout = async () => {
    try {
      await api.externalPortal.logout();
    } catch {}
    if (typeof window !== "undefined") {
      localStorage.removeItem("flowforge_portal_token");
    }
    queryClient.clear();
    router.replace(`/portal/login?portal=${portal.slug || ""}`);
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-slate-900 flex flex-col">
      {/* Top Portal Header */}
      <header className="sticky top-0 z-40 h-16 border-b border-slate-200/80 bg-white/95 backdrop-blur-md px-4 lg:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            aria-label="Toggle Portal Menu"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <Link href="/portal/dashboard" className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl text-white font-bold shadow-xs"
              style={{ backgroundColor: primaryColor }}
            >
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 leading-tight">{branding.headerTitle || portal.name}</p>
              <p className="text-[11px] font-medium text-slate-500">{me.customerAccount?.name} · Customer Portal</p>
            </div>
          </Link>
        </div>

        {/* Center Search */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (searchQuery.trim()) {
              router.push(`/portal/issues?search=${encodeURIComponent(searchQuery.trim())}`);
            }
          }}
          className="hidden md:flex flex-1 max-w-md items-center rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 focus-within:border-blue-400 focus-within:bg-white transition-colors"
        >
          <Search className="h-4 w-4 text-slate-400 mr-2" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search issues, workflow requests, or topics..."
            className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
          />
        </form>

        {/* Right Controls */}
        <div className="flex items-center gap-3">
          <div className="relative">
            <button
              onClick={() => setNotifOpen(!notifOpen)}
              className="relative rounded-full p-2 text-slate-600 hover:bg-slate-100 transition-colors"
              aria-label="Portal Notifications"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl z-50">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
                  <span className="text-xs font-bold text-slate-900">Notifications</span>
                  <span className="text-[11px] text-slate-500">{unreadCount} unread</span>
                </div>
                <div className="max-h-64 overflow-y-auto space-y-1.5">
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500">All caught up!</p>
                  ) : (
                    notifications.map((n: any) => (
                      <div
                        key={n.id}
                        onClick={async () => {
                          if (!n.read) {
                            await api.externalPortal.markNotificationRead(n.id);
                            refetchNotifs();
                          }
                        }}
                        className={`cursor-pointer rounded-xl p-2.5 text-xs transition-colors ${
                          n.read ? "bg-white hover:bg-slate-50" : "bg-blue-50/70 hover:bg-blue-50"
                        }`}
                      >
                        <p className="font-semibold text-slate-900">{n.title}</p>
                        <p className="text-[11px] text-slate-600 mt-0.5">{n.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="hidden sm:flex items-center gap-2.5 border-l border-slate-200 pl-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600">
              <UserCircle2 className="h-5 w-5" />
            </div>
            <div className="text-left">
              <p className="text-xs font-bold text-slate-900 leading-tight">Hi, {me.identity?.name?.split(" ")[0]}</p>
              <p className="text-[10px] font-medium text-slate-500">{me.role?.replace("CUSTOMER_", "")}</p>
            </div>
          </div>

          <button
            onClick={handleLogout}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            title="Sign Out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="flex flex-1">
        {/* Left Sidebar (Desktop + Mobile Drawer) */}
        <aside
          className={`${
            mobileMenuOpen ? "fixed inset-y-0 left-0 top-16 z-30 block bg-white shadow-xl" : "hidden"
          } lg:block w-64 shrink-0 border-r border-slate-200/80 bg-white px-3 py-5 flex flex-col justify-between`}
        >
          <div className="space-y-6">
            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(item.href + "/");
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-all ${
                      active ? "shadow-xs" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                    style={
                      active
                        ? { backgroundColor: `${primaryColor}15`, color: primaryColor }
                        : undefined
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            {/* Support Hours Card (Image 1 reference) */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Clock className="h-4 w-4 text-blue-600" /> Support Hours
              </div>
              <p className="text-[11px] leading-relaxed text-slate-600">
                {branding.supportHours || "Monday – Friday, 9:00 AM – 6:00 PM UTC (Excluding Holidays)"}
              </p>
              {branding.supportEmail && (
                <p className="text-[11px] font-medium text-blue-600 truncate">{branding.supportEmail}</p>
              )}
            </div>

            {/* Feedback Widget (Image 1 reference) */}
            {branding.showQuickFeedbackWidget !== false && permissions.includes("portal.feedback.submit") && (
              <div className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-indigo-50 p-4 text-center space-y-2">
                <p className="text-xs font-bold text-slate-900">We value your feedback!</p>
                <p className="text-[11px] text-slate-600">
                  Help us improve your automation & support experience.
                </p>
                <Link
                  href="/portal/surveys"
                  className="inline-block w-full rounded-xl bg-white border border-slate-200 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs hover:bg-slate-50"
                >
                  Give Feedback
                </Link>
              </div>
            )}
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
          {(title || action) && (
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                {title && <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>}
                {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
              </div>
              {action && <div>{action}</div>}
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Footer Strip */}
      <footer className="border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2">
        <p>{branding.footerText || "Powered by FlowForge Enterprise Portal"}</p>
        <div className="flex items-center gap-4">
          <span>Tenant-Isolated External Experience</span>
          <span>·</span>
          <span>Role: {me.role}</span>
        </div>
      </footer>
    </div>
  );
}
