"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "../../context/AuthContext";
import { APP_CONFIG } from "@flowforge/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import {
  LayoutDashboard,
  Workflow,
  PlusCircle,
  Boxes,
  Link as LinkIcon,
  History,
  FolderGit2,
  Settings,
  Bell,
  LogOut,
  ChevronDown,
  Sparkles,
  Layers,
  Menu,
  X,
  ExternalLink,
  ShieldCheck,
  Store,
  Activity,
  BarChart3,
  GitBranch,
  CheckCircle2,
  Building2,
  Radio,
  Database,
  Brain,
  Users,
  DollarSign,
  Target,
  HeartHandshake,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronRight,
  HelpCircle,
  BookOpen,
  Copy,
  Check,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { Tooltip } from "../ui/Tooltip";
import { CommandPalette } from "../ui/CommandPalette";

interface AppShellProps {
  children: React.ReactNode;
  title?: string;
  description?: string;
  action?: React.ReactNode;
}

export function AppShell({ children, title, description, action }: AppShellProps) {
  const { user, logout, isLoading } = useAuth();
  const pathname = usePathname();

  // Navigation overlays & interactive state
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [helpDropdownOpen, setHelpDropdownOpen] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [copiedWsId, setCopiedWsId] = useState(false);

  // Restore sidebar collapse state safely from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem("flowforge_sidebar_collapsed");
      if (stored === "true") {
        setSidebarCollapsed(true);
      }
    } catch {}
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("flowforge_sidebar_collapsed", String(next));
      } catch {}
      return next;
    });
  }, []);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key === "b") {
        e.preventDefault();
        toggleSidebar();
      } else if (e.key === "Escape") {
        setMobileMenuOpen(false);
        setUserDropdownOpen(false);
        setNotificationsOpen(false);
        setHelpDropdownOpen(false);
        setWorkspaceMenuOpen(false);
        setCommandPaletteOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleSidebar]);

  // Real Pending Approvals Query
  const { data: pendingApprovalsData } = useQuery({
    queryKey: ["approvals-pending-count"],
    queryFn: () => api.approvals.list({ status: "PENDING", limit: 1 }),
    enabled: Boolean(user),
    refetchInterval: 10000,
  });
  const pendingCount = pendingApprovalsData?.meta?.total || 0;

  // Real In-App Notifications Query
  const { data: notifData, refetch: refetchNotifs } = useQuery({
    queryKey: ["workspace-notifications-header"],
    queryFn: () => api.notifications.list({ limit: 8 }),
    enabled: Boolean(user),
    refetchInterval: 10000,
  });
  const unreadNotifCount = notifData?.unreadCount || 0;
  const notificationsList = notifData?.notifications || [];

  const handleMarkAllRead = async () => {
    await api.notifications.markAllAsRead();
    refetchNotifs();
  };

  const handleMarkOneRead = async (id: string) => {
    await api.notifications.markAsRead(id);
    refetchNotifs();
  };

  const handleCopyWorkspaceId = () => {
    if (!user?.activeWorkspaceId) return;
    navigator.clipboard.writeText(user.activeWorkspaceId);
    setCopiedWsId(true);
    setTimeout(() => setCopiedWsId(false), 2000);
  };

  // Structured Information Architecture Groups
  const navGroups = [
    {
      title: "Core Platform",
      items: [
        { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
        { label: "Workflows", href: "/workflows", icon: Workflow },
        { label: "AI Builder", href: "/workflows/ai-builder", icon: Sparkles, badge: "AI" },
        { label: "Create Workflow", href: "/workflows/new", icon: PlusCircle, highlight: true },
        {
          label: "Approvals",
          href: "/approvals",
          icon: ShieldCheck,
          badge: pendingCount > 0 ? pendingCount : undefined,
        },
        { label: "Execution History", href: "/executions", icon: History },
      ],
    },
    {
      title: "Integrations & Fabric",
      items: [
        { label: "Integrations", href: "/integrations", icon: Boxes },
        { label: "Connections", href: "/connections", icon: LinkIcon },
        { label: "Templates", href: "/templates", icon: FolderGit2 },
        { label: "Marketplace", href: "/marketplace", icon: Store },
        { label: "Event Fabric", href: "/events", icon: Radio },
      ],
    },
    {
      title: "Intelligence & Data",
      items: [
        { label: "Business Processes", href: "/processes", icon: Layers },
        { label: "Data Products", href: "/data-products", icon: Database },
        { label: "AI Intelligence", href: "/intelligence", icon: Brain, badge: "P24" },
        { label: "Customer Operations", href: "/customers", icon: Users, badge: "P25" },
        { label: "Revenue Intelligence", href: "/revenue", icon: DollarSign, badge: "P26" },
        { label: "Account Planning", href: "/account-planning", icon: Target, badge: "P27" },
        { label: "Customer Experience", href: "/customer-experience", icon: HeartHandshake, badge: "P28" },
        { label: "Customer Portals", href: "/settings/customer-portals", icon: ExternalLink, badge: "P29" },
        { label: "Analytics", href: "/analytics", icon: BarChart3 },
      ],
    },
    {
      title: "Platform & Governance",
      items: [
        { label: "Environments", href: "/environments", icon: GitBranch },
        { label: "Enterprise Governance", href: "/governance", icon: Building2 },
        { label: "Operations", href: "/operations", icon: Activity },
        { label: "System Status", href: "/status", icon: CheckCircle2 },
        { label: "Plans & Pricing", href: "/pricing", icon: Sparkles },
        { label: "Settings", href: "/settings", icon: Settings },
      ],
    },
  ];

  // Breadcrumbs parsing
  const pathSegments = pathname.split("/").filter(Boolean);
  const currentSection = pathSegments[0] || "dashboard";

  if (isLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#F5F7FB]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-3 border-[#6558E8] border-t-transparent" />
          <p className="text-xs font-semibold text-slate-600">Loading FlowForge Enterprise...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-[#101522] font-sans antialiased selection:bg-[#6558E8]/20">
      {/* Global Command Palette */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
      />

      {/* =========================================================================
          1. TRULY FIXED TOP HEADER (Attached permanently to Viewport Top: 0)
         ========================================================================= */}
      <header className="fixed top-0 left-0 right-0 h-16 z-40 flex items-center justify-between border-b border-[#E5E9F2] bg-white/95 px-4 sm:px-6 backdrop-blur-md shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        {/* Left Section: Mobile Menu, Brand Mark, Breadcrumbs */}
        <div className="flex items-center gap-3.5 min-w-0">
          {/* Mobile Drawer Trigger */}
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden transition-colors"
            aria-label="Open Navigation Drawer"
          >
            <Menu className="h-5 w-5" />
          </button>

          {/* Brand Logo & Name */}
          <Link href="/dashboard" className="flex items-center gap-2.5 mr-2 sm:mr-4 group">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#6558E8] to-[#4336BE] text-white shadow-md shadow-[#6558E8]/25 group-hover:scale-105 transition-transform">
              <Layers className="h-5 w-5 text-white" />
            </div>
            <div className="hidden sm:flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold tracking-tight text-[#101522]">
                  {APP_CONFIG.shortName}
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6558E8] bg-indigo-50 border border-indigo-200/60 px-1.5 py-0.2 rounded">
                  SaaS
                </span>
              </div>
              <span className="text-[10px] text-[#667085] font-medium leading-none">Enterprise Automation</span>
            </div>
          </Link>

          {/* Vertical Separator */}
          <div className="hidden lg:block h-5 w-px bg-[#E5E9F2]" />

          {/* Breadcrumb Path */}
          <nav aria-label="Breadcrumb" className="hidden sm:flex items-center text-xs text-[#667085] gap-1.5 font-medium truncate">
            <Link href="/dashboard" className="text-slate-500 hover:text-[#101522] transition-colors">
              Platform
            </Link>
            <ChevronRight className="h-3.5 w-3.5 text-slate-300 shrink-0" />
            <span className="capitalize font-semibold text-[#101522] truncate">
              {currentSection.replace(/-/g, " ")}
            </span>
            {pathSegments.length > 1 && (
              <>
                <ChevronRight className="h-3.5 w-3.5 text-slate-300 shrink-0" />
                <span className="capitalize text-[#667085] truncate">
                  {pathSegments[1].replace(/-/g, " ")}
                </span>
              </>
            )}
          </nav>
        </div>

        {/* Center Section: Quick Search & Command Center Trigger */}
        <div className="hidden md:flex flex-1 max-w-sm mx-4">
          <button
            onClick={() => setCommandPaletteOpen(true)}
            className="flex w-full items-center justify-between rounded-xl border border-[#E5E9F2] bg-[#F5F7FB] px-3.5 py-1.5 text-xs text-[#667085] hover:bg-slate-100 hover:border-slate-300 transition-all shadow-2xs group"
          >
            <div className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5 text-slate-400 group-hover:text-[#6558E8] transition-colors" />
              <span className="font-medium text-slate-500">Quick search or commands...</span>
            </div>
            <kbd className="inline-flex items-center gap-0.5 rounded border border-[#E5E9F2] bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 shadow-2xs">
              Ctrl+K
            </kbd>
          </button>
        </div>

        {/* Right Section: Help, Notifications, Workspace Switcher, User Menu */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Mobile Search Button */}
          <button
            onClick={() => setCommandPaletteOpen(true)}
            className="md:hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
            aria-label="Search Platform"
          >
            <Search className="h-4 w-4" />
          </button>

          {/* Help & Documentation Menu */}
          <div className="relative">
            <button
              onClick={() => setHelpDropdownOpen(!helpDropdownOpen)}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
              title="Help & Resources"
            >
              <HelpCircle className="h-4 w-4" />
            </button>

            {helpDropdownOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-[#E5E9F2] bg-white p-2 shadow-dropdown z-50 animate-fade-in text-xs">
                <div className="px-3 py-2 border-b border-slate-100">
                  <p className="font-bold text-[#101522]">FlowForge Help & Reference</p>
                  <p className="text-[11px] text-[#667085]">Developer documentation and API guides</p>
                </div>
                <div className="py-1">
                  <a
                    href="http://localhost:4000/api/v1/docs"
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-3.5 w-3.5 text-[#6558E8]" />
                      <span>Interactive OpenAPI Spec</span>
                    </div>
                    <ExternalLink className="h-3 w-3 text-slate-400" />
                  </a>

                  <Link
                    href="/status"
                    onClick={() => setHelpDropdownOpen(false)}
                    className="flex items-center justify-between rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      <span>System Health & Status</span>
                    </div>
                  </Link>

                  <Link
                    href="/pricing"
                    onClick={() => setHelpDropdownOpen(false)}
                    className="flex items-center justify-between rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                      <span>Plans & Entitlements</span>
                    </div>
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* In-App Notifications Dropdown */}
          <div className="relative">
            <button
              onClick={() => setNotificationsOpen(!notificationsOpen)}
              className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
              title="Notifications"
              data-testid="btn-notifications-menu"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifCount > 0 && (
                <span
                  data-testid="notifications-badge"
                  className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#DC4C64] text-[9px] font-bold text-white shadow-xs"
                >
                  {unreadNotifCount > 9 ? "9+" : unreadNotifCount}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div
                data-testid="notifications-dropdown"
                className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-[#E5E9F2] bg-white shadow-dropdown z-50 overflow-hidden animate-fade-in"
              >
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#101522]">Notifications</span>
                    {unreadNotifCount > 0 && (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        {unreadNotifCount} new
                      </span>
                    )}
                  </div>
                  {unreadNotifCount > 0 && (
                    <button
                      onClick={handleMarkAllRead}
                      data-testid="btn-mark-all-read"
                      className="text-[11px] font-semibold text-[#6558E8] hover:text-[#5345D8] transition-colors"
                    >
                      Mark all as read
                    </button>
                  )}
                </div>

                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 text-xs">
                  {notificationsList.length > 0 ? (
                    notificationsList.map((n: any) => (
                      <div
                        key={n.id}
                        className={cn(
                          "p-3.5 hover:bg-slate-50 transition space-y-1",
                          !n.read && "bg-indigo-50/30"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={cn(
                              "font-semibold text-slate-900 text-xs",
                              !n.read && "font-bold text-indigo-950"
                            )}
                          >
                            {n.title}
                          </span>
                          {!n.read && (
                            <button
                              onClick={() => handleMarkOneRead(n.id)}
                              className="text-[10px] text-[#6558E8] hover:underline shrink-0"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">{n.message}</p>
                        <div className="flex items-center justify-between pt-1 text-[10px] text-slate-400">
                          <span>
                            {new Date(n.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          {n.link && (
                            <Link
                              href={n.link}
                              onClick={() => {
                                if (!n.read) handleMarkOneRead(n.id);
                                setNotificationsOpen(false);
                              }}
                              className="text-[#6558E8] hover:underline font-semibold"
                            >
                              View Details →
                            </Link>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="py-8 text-center text-xs text-slate-400">
                      <CheckCircle2 className="h-6 w-6 text-slate-300 mx-auto mb-1.5" />
                      <p className="font-semibold text-slate-700">All caught up!</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">No active alerts or notifications.</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Workspace Context Switcher Dropdown */}
          <div className="relative">
            <button
              onClick={() => setWorkspaceMenuOpen(!workspaceMenuOpen)}
              className="hidden sm:flex items-center gap-2 rounded-xl border border-[#E5E9F2] bg-[#F5F7FB] px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
              title="Active workspace context"
            >
              <div className="h-2 w-2 rounded-full bg-emerald-500" />
              <span className="font-semibold text-[#101522] max-w-[110px] truncate">
                {user.workspaceName}
              </span>
              <ChevronDown className="h-3 w-3 text-slate-400" />
            </button>

            {workspaceMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-[#E5E9F2] bg-white p-3 shadow-dropdown z-50 animate-fade-in text-xs space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <div>
                    <p className="font-bold text-[#101522]">{user.workspaceName}</p>
                    <p className="text-[10px] text-[#667085] capitalize">{user.role?.toLowerCase() || "Workspace"} Tier</p>
                  </div>
                  <span className="rounded bg-indigo-50 border border-indigo-200 text-[#6558E8] px-1.5 py-0.5 text-[9px] font-mono font-bold">
                    PRO
                  </span>
                </div>

                <div className="rounded-xl bg-slate-50 p-2 border border-slate-200/70">
                  <p className="text-[10px] text-[#667085] font-medium">Workspace ID</p>
                  <div className="flex items-center justify-between mt-1">
                    <span className="font-mono text-[10px] text-slate-700 truncate max-w-[160px]">
                      {user.activeWorkspaceId}
                    </span>
                    <button
                      onClick={handleCopyWorkspaceId}
                      className="text-slate-500 hover:text-[#6558E8] transition-colors p-1"
                      title="Copy Workspace ID"
                    >
                      {copiedWsId ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                </div>

                <Link
                  href="/settings"
                  onClick={() => setWorkspaceMenuOpen(false)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E5E9F2] bg-white py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <Settings className="h-3 w-3 text-slate-400" />
                  <span>Manage Workspaces</span>
                </Link>
              </div>
            )}
          </div>

          {/* User Profile Dropdown */}
          <div className="relative">
            <button
              onClick={() => setUserDropdownOpen(!userDropdownOpen)}
              className="flex items-center gap-2 rounded-xl border border-[#E5E9F2] bg-white px-2 sm:px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 shadow-2xs transition-colors"
              aria-label="User Account Menu"
            >
              <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-[#6558E8] to-[#4336BE] text-white font-bold text-[11px] shadow-2xs">
                {user.name.charAt(0).toUpperCase()}
              </div>
              <span className="hidden md:inline font-semibold text-[#101522]">{user.name}</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {userDropdownOpen && (
              <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-[#E5E9F2] bg-white py-1.5 shadow-dropdown z-50 animate-fade-in">
                <div className="border-b border-slate-100 px-3.5 py-2.5 text-xs">
                  <p className="font-semibold text-[#101522]">{user.name}</p>
                  <p className="text-[11px] text-[#667085] truncate">{user.email}</p>
                </div>

                <div className="py-1">
                  <Link
                    href="/settings"
                    onClick={() => setUserDropdownOpen(false)}
                    className="flex items-center gap-2.5 px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <Settings className="h-3.5 w-3.5 text-slate-400" />
                    <span>Workspace Settings</span>
                  </Link>

                  <a
                    href="http://localhost:4000/api/v1/docs"
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2.5 px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                    <span>OpenAPI Reference</span>
                  </a>
                </div>

                <div className="border-t border-slate-100 my-1" />

                <button
                  onClick={() => {
                    setUserDropdownOpen(false);
                    logout();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-rose-600 hover:bg-rose-50 transition-colors font-medium"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* =========================================================================
          2. TRULY FIXED SIDEBAR (Beneath Header: top-16, left-0, bottom-0)
         ========================================================================= */}
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 top-16 z-40 bg-[#0B0F19]/60 backdrop-blur-sm lg:hidden transition-opacity"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          "fixed top-16 left-0 bottom-0 z-30 flex flex-col bg-[#0D111C] border-r border-[#1E2638] text-slate-300 transition-all duration-200 ease-in-out select-none shadow-xl lg:shadow-none",
          mobileMenuOpen ? "translate-x-0 w-64 pointer-events-auto" : "-translate-x-full lg:translate-x-0 pointer-events-none lg:pointer-events-auto",
          sidebarCollapsed ? "lg:w-[72px]" : "lg:w-64"
        )}
      >
        {/* Sidebar Header Row with Dedicated Collapse Control */}
        <div className="h-12 border-b border-[#1E2638] flex items-center shrink-0">
          {!sidebarCollapsed ? (
            <div className="flex w-full items-center justify-between px-3">
              <div className="flex items-center gap-2 truncate">
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <span className="text-xs font-semibold text-white truncate max-w-[140px]">
                  {user.workspaceName}
                </span>
              </div>
              <Tooltip content="Collapse sidebar (Ctrl+B)" side="right">
                <button
                  onClick={toggleSidebar}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#161D2E] transition-colors"
                  aria-label="Collapse sidebar"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </Tooltip>
            </div>
          ) : (
            <div className="flex w-full items-center justify-center">
              <Tooltip content="Expand sidebar (Ctrl+B)" side="right">
                <button
                  onClick={toggleSidebar}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-[#161D2E] transition-colors"
                  aria-label="Expand sidebar"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </button>
              </Tooltip>
            </div>
          )}
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto midnight-scrollbar py-2">
          {navGroups.map((group, groupIdx) => (
            <div key={group.title} className={cn(!sidebarCollapsed ? "space-y-1 px-2.5 mb-3" : "px-0 mb-1")}>
              {!sidebarCollapsed ? (
                <p className="px-3 text-[10px] font-bold tracking-wider uppercase text-slate-500 pt-2 pb-1">
                  {group.title}
                </p>
              ) : (
                groupIdx > 0 && <div className="my-2 border-t border-[#1E2638]/80 mx-3" />
              )}

              <div className={cn("space-y-1", sidebarCollapsed && "flex flex-col items-center")}>
                {group.items.map((item) => {
                  const isActive =
                    item.href === "/dashboard"
                      ? pathname === "/dashboard"
                      : pathname.startsWith(item.href);
                  const Icon = item.icon;

                  if (sidebarCollapsed) {
                    return (
                      <Tooltip key={item.href} content={item.label} side="right">
                        <Link
                          href={item.href}
                          onClick={() => setMobileMenuOpen(false)}
                          className={cn(
                            "relative flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-150",
                            isActive
                              ? "bg-[#6558E8] text-white shadow-md shadow-[#6558E8]/35 font-semibold"
                              : "text-slate-400 hover:bg-[#161D2E] hover:text-slate-100"
                          )}
                          aria-label={item.label}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          {item.badge !== undefined && (
                            <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-[#0D111C]" />
                          )}
                        </Link>
                      </Tooltip>
                    );
                  }

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        "flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-all duration-150",
                        isActive
                          ? "bg-[#161D2E] text-white font-semibold shadow-xs border-l-2 border-[#6558E8] pl-2.5"
                          : "text-slate-400 hover:bg-[#161D2E]/80 hover:text-slate-200",
                        item.highlight && !isActive && "text-indigo-400 hover:text-indigo-300 hover:bg-[#161D2E]/70"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0 transition-colors",
                            isActive
                              ? "text-[#6558E8]"
                              : item.highlight
                              ? "text-indigo-400"
                              : "text-slate-500 group-hover:text-slate-300"
                          )}
                        />
                        <span className="truncate">{item.label}</span>
                      </div>

                      {item.badge !== undefined && (
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-bold shadow-2xs tabular-nums",
                            item.badge === "AI"
                              ? "bg-gradient-to-r from-indigo-500 to-purple-500 text-white"
                              : item.badge === "P24" || item.badge === "P25"
                              ? "bg-[#22B8CF]/20 text-[#22B8CF] border border-[#22B8CF]/30"
                              : "bg-amber-500 text-white"
                          )}
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Sidebar Footer */}
        <div className="border-t border-[#1E2638] shrink-0 p-3">
          {!sidebarCollapsed ? (
            <div className="rounded-xl bg-[#161D2E] p-2.5 border border-[#24304A]">
              <div className="flex items-center justify-between text-xs font-semibold text-white">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#6558E8]" />
                  <span className="text-[11px]">FlowForge Core</span>
                </div>
                <span className="text-[9px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-500/20 px-1 rounded">
                  v25.0
                </span>
              </div>
              <p className="mt-1 text-[10px] text-slate-400 leading-tight">
                Twin & Event Fabric Active.
              </p>
            </div>
          ) : (
            <div className="flex justify-center">
              <Tooltip content="FlowForge Platform v25.0 (Optimal)" side="right">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#161D2E] text-emerald-400 border border-[#24304A]">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                </div>
              </Tooltip>
            </div>
          )}
        </div>
      </aside>

      {/* =========================================================================
          3. MAIN CONTENT REGION (Offset pt-16 for header, synchronized pl for sidebar)
         ========================================================================= */}
      <div
        className={cn(
          "pt-16 min-h-screen transition-[padding] duration-200 ease-in-out min-w-0 max-w-full overflow-x-clip",
          sidebarCollapsed ? "lg:pl-[72px]" : "lg:pl-64"
        )}
      >
        <main className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto w-full min-w-0">
          {(title || action) && (
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                {title && (
                  <h1 className="text-xl font-bold tracking-tight text-[#101522] sm:text-2xl">
                    {title}
                  </h1>
                )}
                {description && (
                  <p className="mt-1 text-xs sm:text-sm text-[#667085] leading-relaxed max-w-3xl">
                    {description}
                  </p>
                )}
              </div>
              {action && <div className="flex items-center gap-2.5 shrink-0">{action}</div>}
            </div>
          )}

          {children}
        </main>
      </div>
    </div>
  );
}
