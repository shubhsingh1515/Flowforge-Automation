"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PortalShell } from "../../../components/portal/PortalShell";
import { api } from "../../../lib/api";
import { Target, Briefcase, Calendar, FileCheck2, MessageCircle } from "lucide-react";

export default function PortalCollaborationPage() {
  const queryClient = useQueryClient();
  const [commentMap, setCommentMap] = useState<Record<string, string>>({});

  const { data: collabResp, isLoading } = useQuery({
    queryKey: ["external-portal-collaboration"],
    queryFn: () => api.externalPortal.collaboration(),
  });

  const commentMutation = useMutation({
    mutationFn: (vars: { resourceType: "OBJECTIVE" | "INITIATIVE" | "EXECUTIVE_REVIEW"; resourceId: string; body: string }) =>
      api.externalPortal.addCollaborationComment(vars),
    onSuccess: (_, vars) => {
      setCommentMap((prev) => ({ ...prev, [vars.resourceId]: "" }));
      queryClient.invalidateQueries({ queryKey: ["external-portal-collaboration"] });
    },
  });

  const data = collabResp?.data || {};
  const contracts = data.contracts || [];
  const objectives = data.objectives || [];
  const initiatives = data.initiatives || [];
  const reviews = data.executiveReviews || [];

  return (
    <PortalShell
      title="Shared Goals, Initiatives & Contracts"
      subtitle="Transparent external collaboration on explicitly shared objectives, executive reviews, and active agreements."
    >
      {isLoading ? (
        <div className="p-8 text-xs text-slate-500">Loading shared collaboration workspace...</div>
      ) : (
        <div className="space-y-6">
          {/* Shared Strategic Objectives */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Target className="h-4 w-4 text-blue-600" /> Shared Success Objectives ({objectives.length})
            </h2>
            {objectives.length === 0 ? (
              <p className="text-xs text-slate-500">No objectives have been explicitly shared with your portal yet.</p>
            ) : (
              <div className="space-y-4">
                {objectives.map((obj: any) => (
                  <div key={obj.id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-mono text-slate-500">{obj.objectiveNumber}</span>
                        <h3 className="text-sm font-bold text-slate-900">{obj.title}</h3>
                        {obj.description && <p className="text-xs text-slate-600 mt-0.5">{obj.description}</p>}
                      </div>
                      <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                        {obj.status} · {Math.round(obj.progressPercent || 0)}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-600"
                        style={{ width: `${Math.min(100, Math.max(0, obj.progressPercent || 0))}%` }}
                      />
                    </div>
                    {/* Collaboration Thread */}
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      {(obj.comments || []).map((c: any) => (
                        <div key={c.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                          <span className="font-bold text-slate-800">{c.authorName}: </span>
                          <span className="text-slate-700">{c.body}</span>
                        </div>
                      ))}
                      <div className="flex gap-2">
                        <input
                          value={commentMap[obj.id] || ""}
                          onChange={(e) => setCommentMap({ ...commentMap, [obj.id]: e.target.value })}
                          placeholder="Add milestone note or evidence comment..."
                          className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                        />
                        <button
                          disabled={!(commentMap[obj.id] || "").trim() || commentMutation.isPending}
                          onClick={() =>
                            commentMutation.mutate({
                              resourceType: "OBJECTIVE",
                              resourceId: obj.id,
                              body: commentMap[obj.id],
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          <MessageCircle className="h-3.5 w-3.5" /> Comment
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Shared Strategic Initiatives & Executive Reviews */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-indigo-600" /> Active Initiatives ({initiatives.length})
              </h2>
              {initiatives.length === 0 ? (
                <p className="text-xs text-slate-500">No strategic initiatives shared.</p>
              ) : (
                initiatives.map((init: any) => (
                  <div key={init.id} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="font-bold text-slate-900">{init.title}</span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold">{init.status}</span>
                    </div>
                    <p className="text-slate-500">Target: {new Date(init.targetCompletionDate).toLocaleDateString()}</p>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="h-4 w-4 text-emerald-600" /> Executive Business Reviews ({reviews.length})
              </h2>
              {reviews.length === 0 ? (
                <p className="text-xs text-slate-500">No executive reviews shared.</p>
              ) : (
                reviews.map((rev: any) => (
                  <div key={rev.id} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="font-bold text-slate-900">{rev.reviewPeriod} ({rev.reviewNumber})</span>
                      <span className="rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">{rev.status}</span>
                    </div>
                    {rev.agreedSummary && <p className="text-slate-600">{rev.agreedSummary}</p>}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Shared Contracts Summary (Strict Commercial Visibility) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-amber-600" /> Shared Contracts & Renewal Dates ({contracts.length})
            </h2>
            {contracts.length === 0 ? (
              <p className="text-xs text-slate-500">
                No commercial contracts are shared (or your portal role does not include contract visibility).
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {contracts.map((c: any) => (
                  <div key={c.id} className="rounded-xl border border-slate-200 p-4 text-xs space-y-1">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-slate-900">{c.name}</span>
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        {c.status}
                      </span>
                    </div>
                    <p className="text-slate-500 font-mono">{c.contractNumber}</p>
                    <p className="text-slate-700 pt-1">
                      Term: {new Date(c.startDate).toLocaleDateString()} – {new Date(c.termEndDate).toLocaleDateString()}
                    </p>
                    <p className="text-slate-600">
                      Renewal: {new Date(c.renewalDate).toLocaleDateString()} ({c.renewalType}) · Value: {c.currency}{" "}
                      {Number(c.contractValue).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </PortalShell>
  );
}
