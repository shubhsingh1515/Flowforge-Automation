"use client";

import React, { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PortalShell } from "../../../components/portal/PortalShell";
import { api } from "../../../lib/api";
import { UserCog, Users } from "lucide-react";

export default function PortalAccountPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [locale, setLocale] = useState("en-US");
  const [timezone, setTimezone] = useState("UTC");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const { data: meResp } = useQuery({
    queryKey: ["external-portal-me"],
    queryFn: () => api.externalPortal.me(),
  });
  const me = meResp?.data;
  const canViewMembers = (me?.permissions || []).includes("portal.members.view");

  const { data: membersResp } = useQuery({
    queryKey: ["external-portal-members"],
    queryFn: () => api.externalPortal.listMembers(),
    enabled: canViewMembers,
  });

  useEffect(() => {
    if (me?.identity) {
      setName(me.identity.name || "");
      setLocale(me.identity.locale || "en-US");
      setTimezone(me.identity.timezone || "UTC");
    }
  }, [me]);

  const updateMeMutation = useMutation({
    mutationFn: () => api.externalPortal.updateMe({ name, locale, timezone }),
    onSuccess: () => {
      setSavedMsg("Profile preferences saved.");
      queryClient.invalidateQueries({ queryKey: ["external-portal-me"] });
    },
  });

  const members = membersResp?.data || [];

  return (
    <PortalShell
      title="Account & Organization Team"
      subtitle="Manage your external customer profile, locale, and customer organization team members."
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <UserCog className="h-4 w-4 text-blue-600" /> Your External Profile
          </h3>
          {savedMsg && <p className="text-xs font-semibold text-emerald-700">{savedMsg}</p>}
          <div>
            <label className="block text-xs font-semibold text-slate-700">Full Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Locale</label>
              <select
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="en-US">English (US)</option>
                <option value="en-GB">English (UK)</option>
                <option value="de-DE">Deutsch</option>
                <option value="fr-FR">Français</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Timezone</label>
              <input
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
          <button
            onClick={() => updateMeMutation.mutate()}
            className="rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8]"
          >
            Save Preferences
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Users className="h-4 w-4 text-indigo-600" /> Organization Portal Members
          </h3>
          {!canViewMembers ? (
            <p className="text-xs text-slate-500">
              Your portal role ({me?.role}) does not include organization team administration.
            </p>
          ) : members.length === 0 ? (
            <p className="text-xs text-slate-500">No members listed.</p>
          ) : (
            <div className="space-y-2">
              {members.map((m: any) => (
                <div key={m.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-xs">
                  <div>
                    <p className="font-bold text-slate-900">{m.identity?.name}</p>
                    <p className="text-[11px] text-slate-500">{m.identity?.email}</p>
                  </div>
                  <span className="rounded bg-white border border-slate-200 px-2 py-0.5 font-mono text-[10px]">
                    {m.role}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PortalShell>
  );
}
