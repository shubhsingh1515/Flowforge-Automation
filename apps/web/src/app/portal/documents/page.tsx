"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PortalShell } from "../../../components/portal/PortalShell";
import { api, getPortalApiBase } from "../../../lib/api";
import { FileText, Download, Upload, ShieldCheck } from "lucide-react";

export default function PortalDocumentsPage() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [fileName, setFileName] = useState("customer-input.txt");
  const [content, setContent] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: docsResp, isLoading } = useQuery({
    queryKey: ["external-portal-documents"],
    queryFn: () => api.externalPortal.listDocuments(),
  });

  const uploadMutation = useMutation({
    mutationFn: () =>
      api.externalPortal.uploadDocument({
        title,
        category: "INPUT_FILE",
        fileName,
        mimeType: "text/plain",
        contentBase64: typeof window !== "undefined" ? btoa(unescape(encodeURIComponent(content))) : "",
      }),
    onSuccess: () => {
      setTitle("");
      setContent("");
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ["external-portal-documents"] });
    },
    onError: (err: any) => setErrorMsg(err?.message || "Failed to upload document"),
  });

  const handleDownload = async (docId: string) => {
    try {
      const tokResp = await api.externalPortal.issueDownloadToken(docId);
      const token = tokResp.data.downloadToken;
      window.open(`${getPortalApiBase()}/customer-portal/documents/${docId}/download?token=${token}`, "_blank");
    } catch (err: any) {
      setErrorMsg(err?.message || "Download denied");
    }
  };

  const docs = docsResp?.data || [];

  return (
    <PortalShell
      title="Documents & Shared Deliverables"
      subtitle="Upload input files securely and download verified deliverables."
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 self-start">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Upload className="h-4 w-4 text-blue-600" /> Upload Document
          </h3>
          {errorMsg && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-2.5 text-xs text-red-700">{errorMsg}</div>
          )}
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Document Title"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
            placeholder="filename.txt"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
          />
          <textarea
            rows={3}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Paste file contents or notes..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <button
            disabled={!title || !content || uploadMutation.isPending}
            onClick={() => uploadMutation.mutate()}
            className="w-full rounded-xl bg-[#2563EB] py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            {uploadMutation.isPending ? "Uploading..." : "Upload File Safely"}
          </button>
        </div>

        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Available Files ({docs.length})</h3>
          {isLoading ? (
            <p className="text-xs text-slate-500">Loading files...</p>
          ) : docs.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">No shared documents yet.</p>
          ) : (
            <div className="space-y-2.5">
              {docs.map((doc: any) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{doc.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {doc.fileName} · {doc.category} · {(doc.sizeBytes / 1024).toFixed(1)} KB
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      <ShieldCheck className="h-3 w-3" /> {doc.scanStatus}
                    </span>
                    <button
                      onClick={() => handleDownload(doc.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                    >
                      <Download className="h-3.5 w-3.5" /> Download
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PortalShell>
  );
}
