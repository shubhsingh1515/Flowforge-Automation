"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PortalShell } from "../../../components/portal/PortalShell";
import { api } from "../../../lib/api";
import { MessageSquareHeart, Star, CheckCircle2 } from "lucide-react";

export default function PortalSurveysPage() {
  const queryClient = useQueryClient();
  const [scoreType, setScoreType] = useState<"CSAT" | "NPS" | "CES">("CSAT");
  const [scoreValue, setScoreValue] = useState<number>(5);
  const [comment, setComment] = useState("");
  const [submittedBanner, setSubmittedBanner] = useState<string | null>(null);

  const { data: fbResp, isLoading } = useQuery({
    queryKey: ["external-portal-feedback"],
    queryFn: () => api.externalPortal.getFeedbackAndSurveys(),
  });

  const submitFeedbackMutation = useMutation({
    mutationFn: () =>
      api.externalPortal.submitFeedback({
        scoreType,
        scoreValue,
        comment,
      }),
    onSuccess: () => {
      setComment("");
      setSubmittedBanner("Thank you! Your feedback has been recorded for our customer experience team.");
      queryClient.invalidateQueries({ queryKey: ["external-portal-feedback"] });
    },
  });

  const respondSurveyMutation = useMutation({
    mutationFn: (delivery: any) =>
      api.externalPortal.submitSurveyResponse(delivery.id, {
        primaryScore: delivery.surveyType === "NPS" ? 10 : 5,
        answers: { submittedVia: "portal", rating: delivery.surveyType === "NPS" ? 10 : 5 },
        comment: "Completed via FlowForge Customer Portal",
      }),
    onSuccess: () => {
      setSubmittedBanner("Survey response submitted. Thank you!");
      queryClient.invalidateQueries({ queryKey: ["external-portal-feedback"] });
    },
  });

  const data = fbResp?.data || {};
  const records = data.feedbackRecords || [];
  const surveys = data.surveyDeliveries || [];
  const benchmark = data.aggregateBenchmark;

  return (
    <PortalShell
      title="Feedback & Customer Surveys"
      subtitle="Share your satisfaction rating directly and complete assigned customer surveys."
    >
      <div className="space-y-6">
        {submittedBanner && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
            {submittedBanner}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Submit Feedback */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <MessageSquareHeart className="h-4 w-4 text-blue-600" /> Submit Experience Feedback
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Metric Type</label>
                <select
                  value={scoreType}
                  onChange={(e) => {
                    const next = e.target.value as any;
                    setScoreType(next);
                    setScoreValue(next === "NPS" ? 9 : next === "CES" ? 6 : 5);
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="CSAT">CSAT (1–5)</option>
                  <option value="NPS">NPS (0–10)</option>
                  <option value="CES">Customer Effort (1–7)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Score</label>
                <input
                  type="number"
                  min={scoreType === "NPS" ? 0 : 1}
                  max={scoreType === "NPS" ? 10 : scoreType === "CES" ? 7 : 5}
                  value={scoreValue}
                  onChange={(e) => setScoreValue(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Tell us what went well or where we can improve..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              disabled={!comment.trim() || submitFeedbackMutation.isPending}
              onClick={() => submitFeedbackMutation.mutate()}
              className="w-full rounded-xl bg-[#2563EB] py-2.5 text-xs font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              Submit Feedback
            </button>
          </div>

          {/* Assigned Surveys & Aggregate Privacy-Gated Benchmark */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Your Survey Invitations ({surveys.length})</h3>
              {surveys.length === 0 ? (
                <p className="text-xs text-slate-500">No active survey invitations assigned to your account.</p>
              ) : (
                surveys.map((s: any) => (
                  <div key={s.id} className="rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-slate-900">{s.version?.title || s.surveyName}</p>
                      <p className="text-[11px] text-slate-500">{s.surveyType} · Status: {s.status}</p>
                    </div>
                    {s.status === "RESPONDED" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Completed
                      </span>
                    ) : (
                      <button
                        onClick={() => respondSurveyMutation.mutate(s)}
                        className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white"
                      >
                        Quick Respond
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {benchmark && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Star className="h-3.5 w-3.5 text-amber-500" /> Community Satisfaction Benchmark
                </p>
                {benchmark.available ? (
                  <p className="mt-2 text-xs text-slate-700">
                    Aggregate NPS: <span className="font-bold text-slate-900">{benchmark.npsScore}</span> (based on{" "}
                    {benchmark.sampleSize} anonymized responses)
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">{benchmark.message}</p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* History */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Your Feedback History ({records.length})</h3>
          {isLoading ? (
            <p className="text-xs text-slate-500">Loading feedback history...</p>
          ) : records.length === 0 ? (
            <p className="text-xs text-slate-500">No feedback submitted yet.</p>
          ) : (
            <div className="space-y-2">
              {records.map((r: any) => (
                <div key={r.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs flex justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">{r.comment}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {r.feedbackType} {r.scoreValue !== null ? `· Score: ${r.scoreValue}` : ""} · Sentiment: {r.sentiment}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {new Date(r.submittedAt).toLocaleDateString()}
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
