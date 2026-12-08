"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PortalShell } from "../../../components/portal/PortalShell";
import { api } from "../../../lib/api";
import { Send, CheckCircle2, Clock, ShieldCheck, AlertCircle, Sparkles } from "lucide-react";

export default function PortalRequestsPage() {
  const queryClient = useQueryClient();
  const [selectedFormId, setSelectedFormId] = useState<string>("");
  const [payload, setPayload] = useState<Record<string, any>>({});
  const [selectedReqId, setSelectedReqId] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const { data: formsResp } = useQuery({
    queryKey: ["external-portal-request-forms"],
    queryFn: () => api.externalPortal.listRequestForms(),
  });

  const { data: reqsResp } = useQuery({
    queryKey: ["external-portal-requests"],
    queryFn: () => api.externalPortal.listRequests(),
    refetchInterval: 8000,
  });

  const forms = formsResp?.data || [];
  const requests = reqsResp?.data || [];
  const activeForm = forms.find((f: any) => f.id === selectedFormId) || forms[0];
  const selectedRequest = requests.find((r: any) => r.id === selectedReqId) || requests[0];

  const submitMutation = useMutation({
    mutationFn: () =>
      api.externalPortal.submitRequest({
        formId: activeForm.id,
        payload,
      }),
    onSuccess: (res) => {
      setPayload({});
      setErrorBanner(null);
      setSuccessBanner(`Request ${res.data.request.referenceNumber} submitted safely!`);
      setSelectedReqId(res.data.request.id);
      queryClient.invalidateQueries({ queryKey: ["external-portal-requests"] });
      queryClient.invalidateQueries({ queryKey: ["external-portal-overview"] });
    },
    onError: (err: any) => {
      setErrorBanner(err?.message || "Failed to submit workflow request");
    },
  });

  return (
    <PortalShell
      title="Self-Service Workflow Requests"
      subtitle="Submit validated requests and monitor real-time automated execution milestones without internal system complexity."
    >
      <div className="space-y-6">
        {successBanner && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
            {successBanner}
          </div>
        )}
        {errorBanner && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
            {errorBanner}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Interactive Customer Form + Visual Execution Pipeline (Image 4 reference) */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Submit Request</h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-blue-700">
                  <ShieldCheck className="h-3 w-3" /> Validated Boundary
                </span>
              </div>

              {forms.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No published workflow request forms are enabled for this portal yet.
                </p>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Select Request Template</label>
                    <select
                      value={activeForm?.id || ""}
                      onChange={(e) => {
                        setSelectedFormId(e.target.value);
                        setPayload({});
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium"
                    >
                      {forms.map((f: any) => (
                        <option key={f.id} value={f.id}>{f.title}</option>
                      ))}
                    </select>
                  </div>

                  {activeForm && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        submitMutation.mutate();
                      }}
                      className="space-y-3.5 pt-2"
                    >
                      {(activeForm.fields || []).map((field: any) => (
                        <div key={field.key}>
                          <label className="block text-xs font-semibold text-slate-700">
                            {field.label} {field.required && <span className="text-red-500">*</span>}
                          </label>
                          {field.helpText && <p className="text-[11px] text-slate-500 mt-0.5">{field.helpText}</p>}

                          {field.type === "TEXTAREA" ? (
                            <textarea
                              required={field.required}
                              rows={3}
                              value={payload[field.key] || ""}
                              onChange={(e) => setPayload({ ...payload, [field.key]: e.target.value })}
                              placeholder={field.placeholder || ""}
                              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                            />
                          ) : field.type === "SELECT" ? (
                            <select
                              required={field.required}
                              value={payload[field.key] || ""}
                              onChange={(e) => setPayload({ ...payload, [field.key]: e.target.value })}
                              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                            >
                              <option value="">Choose option...</option>
                              {(field.options || []).map((opt: string) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          ) : field.type === "CHECKBOX" ? (
                            <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-700">
                              <input
                                type="checkbox"
                                checked={Boolean(payload[field.key])}
                                onChange={(e) => setPayload({ ...payload, [field.key]: e.target.checked })}
                              />
                              Confirm
                            </label>
                          ) : (
                            <input
                              required={field.required}
                              type={
                                field.type === "DATE"
                                  ? "date"
                                  : field.type === "NUMBER"
                                  ? "number"
                                  : field.type === "EMAIL"
                                  ? "email"
                                  : "text"
                              }
                              value={payload[field.key] || ""}
                              onChange={(e) => setPayload({ ...payload, [field.key]: e.target.value })}
                              placeholder={field.placeholder || ""}
                              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                            />
                          )}
                        </div>
                      ))}

                      <button
                        type="submit"
                        disabled={submitMutation.isPending}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#1D4ED8] disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {submitMutation.isPending ? "Submitting..." : activeForm.submitButtonLabel || "Submit Request"}
                      </button>
                    </form>
                  )}
                </>
              )}
            </div>

            {/* Automated Processing Stages Card (Image 4 right-side step stack inspiration) */}
            {activeForm && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-blue-600" /> Connected Automation Stages
                </p>
                {(activeForm.stageLabels || ["Request Submitted", "Policy Check", "Workflow Execution", "Notification"]).map(
                  (stage: string, i: number) => (
                    <div
                      key={i}
                      className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
                    >
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-100 text-blue-700 text-[10px]">
                        {i + 1}
                      </span>
                      {stage}
                    </div>
                  )
                )}
              </div>
            )}
          </div>

          {/* Right: Submitted Requests Table & Customer-Safe Execution Projection */}
          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900 mb-3">Your Submitted Requests ({requests.length})</h3>
              {requests.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">No requests submitted yet.</p>
              ) : (
                <div className="space-y-2">
                  {requests.map((r: any) => (
                    <div
                      key={r.id}
                      onClick={() => setSelectedReqId(r.id)}
                      className={`cursor-pointer rounded-xl border p-3.5 text-xs transition-colors flex items-center justify-between gap-3 ${
                        selectedRequest?.id === r.id
                          ? "border-blue-500 bg-blue-50/40"
                          : "border-slate-100 hover:bg-slate-50"
                      }`}
                    >
                      <div>
                        <p className="font-bold text-slate-900">
                          <span className="font-mono text-blue-700 mr-2">{r.referenceNumber}</span>
                          {r.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {r.formName} · Submitted {new Date(r.submittedAt).toLocaleString()}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                        {r.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Safe Execution Milestone Projection */}
            {selectedRequest && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono font-bold text-blue-600">{selectedRequest.referenceNumber}</p>
                    <h3 className="text-base font-bold text-slate-900">{selectedRequest.title}</h3>
                  </div>
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                    {selectedRequest.projection?.status}
                  </span>
                </div>

                {/* Stages Stepper */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                  {(selectedRequest.projection?.stages || []).map((st: any) => (
                    <div
                      key={st.stage}
                      className={`rounded-xl border p-3 text-xs ${
                        st.state === "COMPLETED"
                          ? "border-emerald-200 bg-emerald-50/60"
                          : st.state === "CURRENT"
                          ? "border-blue-300 bg-blue-50/60"
                          : st.state === "FAILED"
                          ? "border-red-200 bg-red-50/60"
                          : "border-slate-100 bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        {st.state === "COMPLETED" ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : st.state === "FAILED" ? (
                          <AlertCircle className="h-3.5 w-3.5 text-red-600" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 text-blue-600" />
                        )}
                        Step {st.stage}
                      </div>
                      <p className="mt-1 text-[11px] font-medium text-slate-700">{st.label}</p>
                    </div>
                  ))}
                </div>

                {selectedRequest.projection?.safeErrorMessage && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    {selectedRequest.projection.safeErrorMessage}
                  </div>
                )}

                {selectedRequest.projection?.safeOutputSummary && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-[11px] font-bold uppercase text-slate-500 mb-1">Approved Output Summary</p>
                    <pre className="text-xs font-mono text-slate-800 overflow-x-auto">
                      {JSON.stringify(selectedRequest.projection.safeOutputSummary, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </PortalShell>
  );
}
