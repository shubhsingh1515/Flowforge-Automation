"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "../../../components/layout/AppShell";
import { GovernanceSubNav } from "../../../components/governance/GovernanceSubNav";
import { api } from "../../../lib/api";
import { Download, FileSpreadsheet } from "lucide-react";

const REPORT_TYPES = [
  "POLICY_INVENTORY",
  "POLICY_EVALUATIONS",
  "APPROVAL_HISTORY",
  "EXCEPTION_HISTORY",
  "WORKFLOW_RISK_INVENTORY",
  "DEPLOYMENT_CHECKS",
  "CONNECTOR_COMPLIANCE",
  "DATA_GOVERNANCE",
  "VIOLATIONS_SUMMARY",
];

export default function GovernanceReportsPage() {
  const queryClient = useQueryClient();
  const [reportType, setReportType] = useState("POLICY_EVALUATIONS");
  const [format, setFormat] = useState<"JSON" | "CSV">("JSON");
  const [selectedReport, setSelectedReport] = useState<any | null>(null);

  const { data: reportsResp, isLoading } = useQuery({
    queryKey: ["governance-reports"],
    queryFn: () => api.governance.listReports(),
  });

  const generateMutation = useMutation({
    mutationFn: () => api.governance.generateReport({ reportType, format }),
    onSuccess: (res) => {
      setSelectedReport(res.data);
      queryClient.invalidateQueries({ queryKey: ["governance-reports"] });
    },
  });

  const reports = reportsResp?.data || [];

  return (
    <AppShell
      title="Governance Reports & Evidence Exports"
      description="Generate integrity-hashed evidence snapshots of policies, evaluations, approvals, exceptions, and risk posture."
    >
      <GovernanceSubNav />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Generate Governance Evidence Export</h3>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              {REPORT_TYPES.map((rt) => (
                <option key={rt} value={rt}>{rt}</option>
              ))}
            </select>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as any)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="JSON">JSON Evidence Package</option>
              <option value="CSV">CSV Tabular Export</option>
            </select>
            <button
              disabled={generateMutation.isPending}
              onClick={() => generateMutation.mutate()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#6558E8] py-2 text-xs font-semibold text-white hover:bg-[#5446D9]"
            >
              <Download className="h-3.5 w-3.5" />
              {generateMutation.isPending ? "Generating..." : "Generate Evidence Package"}
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">Generated Exports ({reports.length})</h3>
            {isLoading ? (
              <p className="text-xs text-slate-500">Loading reports...</p>
            ) : (
              reports.map((r: any) => (
                <div
                  key={r.id}
                  onClick={async () => {
                    const full = await api.governance.getReport(r.id);
                    setSelectedReport(full.data);
                  }}
                  className="cursor-pointer rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs hover:bg-slate-100"
                >
                  <div className="flex justify-between font-bold">
                    <span><FileSpreadsheet className="inline h-3.5 w-3.5 mr-1 text-[#6558E8]" />{r.reportType}</span>
                    <span>{r.format}</span>
                  </div>
                  <p className="font-mono text-[10px] text-slate-500 mt-1">SHA256: {r.integritySha256?.slice(0, 20)}...</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Report Integrity & Evidence Payload</h3>
          {!selectedReport ? (
            <p className="text-xs text-slate-500">Generate or select an export on the left to inspect its integrity metadata and contents.</p>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-amber-900">
                {selectedReport.disclaimer}
              </div>
              <p className="font-mono text-[11px] text-slate-600">SHA-256: {selectedReport.integritySha256}</p>
              <pre className="max-h-[450px] overflow-auto rounded-lg bg-slate-50 p-3 text-[11px] font-mono">
                {JSON.stringify(selectedReport.payloadJson, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
