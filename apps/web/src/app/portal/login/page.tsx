"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import { Sparkles, Lock, Mail, Globe, ArrowRight } from "lucide-react";

function PortalLoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialSlug = searchParams.get("portal") || "acme-support";

  const [portalSlug, setPortalSlug] = useState(initialSlug);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "forgot" | "reset">("login");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { data: publicResp } = useQuery({
    queryKey: ["portal-public-meta", portalSlug],
    queryFn: () => api.externalPortal.getPublicPortal(portalSlug),
    enabled: Boolean(portalSlug && portalSlug.length >= 2),
    retry: false,
  });

  useEffect(() => {
    const qSlug = searchParams.get("portal");
    if (qSlug) setPortalSlug(qSlug);
  }, [searchParams]);

  const portalMeta = publicResp?.data;
  const branding = portalMeta?.brandingConfig || {};
  const primaryColor = branding.primaryColor || "#2563EB";
  const heroColor = branding.heroBannerColor || "#0F172A";

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await api.externalPortal.login({ portalSlug, email, password });
      if (typeof window !== "undefined") {
        localStorage.setItem("flowforge_portal_token", res.data.token);
      }
      router.push("/portal/dashboard");
    } catch (err: any) {
      setErrorMsg(err?.message || "Sign in failed. Verify your portal slug, email, and password.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await api.externalPortal.forgotPassword({ portalSlug, email });
      setInfoMsg(
        res.data?.resetTokenPreview
          ? `Reset token issued (dev preview): ${res.data.resetTokenPreview}`
          : "If an external portal account exists for this email, password reset instructions have been queued."
      );
      if (res.data?.resetTokenPreview) {
        setResetToken(res.data.resetTokenPreview);
        setMode("reset");
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to request reset.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await api.externalPortal.resetPassword({ token: resetToken, newPassword });
      setInfoMsg("Password updated. You can now sign in with your new password.");
      setMode("login");
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to reset password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-4">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">
        {/* Branded Hero Header */}
        <div className="p-7 text-white" style={{ backgroundColor: heroColor }}>
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: primaryColor }}
            >
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-widest opacity-75">External Customer Portal</p>
              <h1 className="text-lg font-bold">{portalMeta?.name || "Client Self-Service Portal"}</h1>
            </div>
          </div>
          {portalMeta?.maintenanceMode && (
            <div className="mt-4 rounded-xl bg-amber-500/20 border border-amber-300/40 px-3 py-2 text-xs text-amber-100">
              {portalMeta.maintenanceMessage || "Portal is currently undergoing scheduled maintenance."}
            </div>
          )}
        </div>

        <div className="p-7 space-y-5">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-medium text-blue-800 break-all">
              {infoMsg}
            </div>
          )}

          {mode === "login" && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Portal Identifier</label>
                <div className="mt-1 relative">
                  <Globe className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    required
                    value={portalSlug}
                    onChange={(e) => setPortalSlug(e.target.value.toLowerCase())}
                    placeholder="portal-slug"
                    className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Work Email</label>
                <div className="mt-1 relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Password</label>
                <div className="mt-1 relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    required
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50"
                style={{ backgroundColor: primaryColor }}
              >
                {submitting ? "Signing in..." : "Sign In to Customer Portal"} <ArrowRight className="h-4 w-4" />
              </button>
              <div className="flex justify-between text-xs text-slate-500 pt-1">
                <button type="button" onClick={() => setMode("forgot")} className="hover:text-slate-900 font-medium">
                  Forgot password?
                </button>
                <span>External customer access only</span>
              </div>
            </form>
          )}

          {mode === "forgot" && (
            <form onSubmit={handleForgot} className="space-y-4">
              <h2 className="text-sm font-bold text-slate-900">Reset Portal Password</h2>
              <input
                required
                value={portalSlug}
                onChange={(e) => setPortalSlug(e.target.value)}
                placeholder="Portal Slug"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
              />
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl py-2.5 text-sm font-semibold text-white"
                style={{ backgroundColor: primaryColor }}
              >
                Send Reset Link
              </button>
              <button type="button" onClick={() => setMode("login")} className="text-xs text-slate-600 hover:underline">
                Back to Sign In
              </button>
            </form>
          )}

          {mode === "reset" && (
            <form onSubmit={handleReset} className="space-y-4">
              <h2 className="text-sm font-bold text-slate-900">Set New Password</h2>
              <input
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                placeholder="Reset Token"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
              />
              <input
                required
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl py-2.5 text-sm font-semibold text-white"
                style={{ backgroundColor: primaryColor }}
              >
                Update Password
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PortalLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F4F7FB]" />}>
      <PortalLoginInner />
    </Suspense>
  );
}
