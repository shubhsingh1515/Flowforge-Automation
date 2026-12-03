"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, AlertTriangle, Loader2, ShieldCheck } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api/v1";

export default function PublicSurveyResponsePage() {
  const params = useParams();
  const token = String(params?.token || "");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [survey, setSurvey] = useState<any | null>(null);
  const [primaryScore, setPrimaryScore] = useState<number | undefined>(undefined);
  const [freeTextFeedback, setFreeTextFeedback] = useState("");
  const [answersJson, setAnswersJson] = useState<Record<string, any>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setLoading(true);
    fetch(`${API_BASE}/customer-surveys/public/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) {
          throw new Error(body?.message || `Unable to load survey (${res.status})`);
        }
        if (active) {
          setSurvey(body.data);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err.message || "Invalid or expired survey link.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/customer-surveys/public/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          primaryScore,
          freeTextFeedback: freeTextFeedback.trim() || undefined,
          answersJson,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.message || "Failed to submit survey response.");
      }
      setSubmitted(true);
    } catch (err: any) {
      setError(err.message || "Unable to submit response.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950 p-6">
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
          Loading survey invitation...
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950 p-6">
        <div className="max-w-lg w-full bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 shadow-sm p-8 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Thank you for your feedback!</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {survey?.thankYouText || "Your response has been securely recorded."}
          </p>
        </div>
      </div>
    );
  }

  if (error && !survey) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950 p-6">
        <div className="max-w-lg w-full bg-white dark:bg-gray-900 rounded-2xl border border-rose-200 dark:border-rose-900/50 shadow-sm p-8 text-center space-y-3">
          <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Survey Unavailable</h1>
          <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
        </div>
      </div>
    );
  }

  const questions: any[] = Array.isArray(survey?.questions) ? survey.questions : [];
  const scaleMax =
    survey?.surveyType === "NPS" ? 10 : survey?.surveyType === "CSAT" ? 5 : survey?.surveyType === "CES" ? 7 : 10;
  const scaleMin = survey?.surveyType === "NPS" ? 0 : 1;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950 py-12 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto bg-white dark:bg-gray-900 rounded-2xl border border-slate-200 dark:border-gray-800 shadow-sm overflow-hidden">
        <div className="bg-indigo-600 px-6 py-5 text-white">
          <div className="flex items-center justify-between text-xs opacity-90 mb-1">
            <span>FlowForge Customer Experience Survey</span>
            <span className="font-mono">v{survey?.versionNumber} &bull; {survey?.surveyType}</span>
          </div>
          <h1 className="text-xl font-bold">{survey?.title}</h1>
          {survey?.introText && <p className="text-sm opacity-90 mt-1">{survey.introText}</p>}
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>
          )}

          {questions.map((q, idx) => {
            const isScale =
              q.questionType === "NUMERIC_SCALE" ||
              q.questionType === "RATING_SCALE" ||
              q.questionType === "NPS_SCALE" ||
              q.questionType === "CSAT_SCALE" ||
              q.questionType === "CES_SCALE";
            const minVal = q.scaleMin ?? scaleMin;
            const maxVal = q.scaleMax ?? scaleMax;
            const range = Array.from({ length: maxVal - minVal + 1 }, (_, i) => minVal + i);

            return (
              <div key={q.id || idx} className="space-y-2 pb-4 border-b border-slate-100 dark:border-gray-800">
                <label className="block text-sm font-semibold text-slate-900 dark:text-white">
                  {idx + 1}. {q.text}
                  {q.isRequired && <span className="text-rose-500 ml-1">*</span>}
                </label>

                {isScale ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {range.map((val) => {
                      const selected = answersJson[q.id] === val || (idx === 0 && primaryScore === val);
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => {
                            setAnswersJson({ ...answersJson, [q.id]: val });
                            if (primaryScore === undefined || idx === 0) setPrimaryScore(val);
                          }}
                          className={`w-9 h-9 rounded-lg text-xs font-bold border transition-all ${
                            selected
                              ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                              : "bg-white dark:bg-gray-800 border-slate-300 dark:border-gray-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400"
                          }`}
                        >
                          {val}
                        </button>
                      );
                    })}
                  </div>
                ) : q.questionType === "SINGLE_CHOICE" || q.questionType === "MULTIPLE_CHOICE" ? (
                  <div className="space-y-1.5 pt-1">
                    {(q.options || []).map((opt: string) => (
                      <label key={opt} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <input
                          type="radio"
                          name={`q_${q.id}`}
                          value={opt}
                          checked={answersJson[q.id] === opt}
                          onChange={() => setAnswersJson({ ...answersJson, [q.id]: opt })}
                        />
                        {opt}
                      </label>
                    ))}
                  </div>
                ) : (
                  <textarea
                    rows={3}
                    required={q.isRequired}
                    value={answersJson[q.id] ?? (idx === questions.length - 1 ? freeTextFeedback : "")}
                    onChange={(e) => {
                      setAnswersJson({ ...answersJson, [q.id]: e.target.value });
                      setFreeTextFeedback(e.target.value);
                    }}
                    placeholder="Share your thoughts..."
                    className="w-full rounded-xl border border-slate-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                  />
                )}
              </div>
            );
          })}

          {questions.length === 0 && (
            <div className="space-y-3">
              <label className="block text-sm font-semibold text-slate-900 dark:text-white">
                Additional Comments
              </label>
              <textarea
                rows={4}
                value={freeTextFeedback}
                onChange={(e) => setFreeTextFeedback(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-gray-700 px-3 py-2 text-xs"
              />
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              Tokenized privacy-protected submission
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {submitting ? "Submitting..." : "Submit Response"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
