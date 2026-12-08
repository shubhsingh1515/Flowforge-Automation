"use client";

import React, { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery, useMutation } from "@tanstack/react-query";
import { api } from "../../../../lib/api";
import { Sparkles, CheckCircle2, Send } from "lucide-react";

export default function PortalEmbedWidgetPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [comment, setComment] = useState("");
  const [rating, setRating] = useState(5);
  const [submitted, setSubmitted] = useState(false);

  const { data: embedResp, isLoading, error } = useQuery({
    queryKey: ["portal-embed-widget", token],
    queryFn: () => api.externalPortal.getEmbed(token),
    retry: false,
  });

  const feedbackMutation = useMutation({
    mutationFn: () =>
      api.externalPortal.submitEmbedFeedback(token, {
        scoreType: "CSAT",
        scoreValue: rating,
        comment,
      }),
    onSuccess: () => setSubmitted(true),
  });

  if (isLoading) {
    return <div className="p-6 text-xs text-slate-500">Loading embedded experience...</div>;
  }

  if (error || !embedResp?.data) {
    return (
      <div className="p-6 text-center text-xs text-red-600 font-semibold">
        {(error as any)?.message || "Embed token expired, revoked, or origin unauthorized."}
      </div>
    );
  }

  const embed = embedResp.data;
  const primaryColor = embed.portal?.brandingConfig?.primaryColor || "#2563EB";

  return (
    <div className="min-h-screen bg-white p-4 sm:p-6">
      <div className="max-w-lg mx-auto rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <span
            className="flex h-7 w-7 items-center justify-center rounded-lg text-white"
            style={{ backgroundColor: primaryColor }}
          >
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-xs font-bold text-slate-900">{embed.portal?.name}</p>
            <p className="text-[11px] text-slate-500">{embed.customerAccount?.name} · {embed.widgetType}</p>
          </div>
        </div>

        {submitted ? (
          <div className="py-6 text-center space-y-2">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
            <p className="text-sm font-bold text-slate-900">Submission Received</p>
            <p className="text-xs text-slate-500">Thank you for collaborating via FlowForge.</p>
          </div>
        ) : embed.widgetType === "FEEDBACK_FORM" ? (
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-700">Rate your experience (1–5)</p>
            <input
              type="number"
              min={1}
              max={5}
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share your feedback..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              disabled={!comment.trim() || feedbackMutation.isPending}
              onClick={() => feedbackMutation.mutate()}
              className="w-full flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold text-white"
              style={{ backgroundColor: primaryColor }}
            >
              <Send className="h-3.5 w-3.5" /> Submit Feedback
            </button>
          </div>
        ) : embed.widgetType === "EXECUTION_STATUS" || embed.widgetType === "ACTIVITY_SUMMARY" ? (
          <div className="space-y-2">
            {(embed.data?.requests || []).length === 0 ? (
              <p className="text-xs text-slate-500">No recent workflow requests.</p>
            ) : (
              (embed.data?.requests || []).map((r: any) => (
                <div key={r.id} className="flex justify-between rounded-xl bg-slate-50 p-2.5 text-xs">
                  <span className="font-semibold">{r.referenceNumber} · {r.title}</span>
                  <span className="font-bold text-blue-700">{r.status}</span>
                </div>
              ))
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-600">Widget ready ({embed.widgetType}).</p>
        )}
      </div>
    </div>
  );
}
