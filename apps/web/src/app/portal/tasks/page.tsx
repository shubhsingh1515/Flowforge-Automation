"use client";

import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PortalShell } from "../../../components/portal/PortalShell";
import { api } from "../../../lib/api";
import { CheckCircle2, Circle } from "lucide-react";

export default function PortalTasksPage() {
  const queryClient = useQueryClient();
  const { data: tasksResp, isLoading } = useQuery({
    queryKey: ["external-portal-tasks"],
    queryFn: () => api.externalPortal.listTasks(),
  });

  const completeMutation = useMutation({
    mutationFn: (taskId: string) => api.externalPortal.completeTask(taskId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["external-portal-tasks"] });
      queryClient.invalidateQueries({ queryKey: ["external-portal-overview"] });
    },
  });

  const tasks = tasksResp?.data || [];

  return (
    <PortalShell
      title="Your Collaboration & Onboarding Tasks"
      subtitle="Review required deliverables and mark milestones completed as you progress."
    >
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        {isLoading ? (
          <p className="text-xs text-slate-500">Loading tasks...</p>
        ) : tasks.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">No assigned onboarding or success tasks.</p>
        ) : (
          <div className="space-y-3">
            {tasks.map((task: any) => {
              const done = task.status === "COMPLETED";
              return (
                <div
                  key={task.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex items-start gap-3">
                    <button
                      disabled={done || completeMutation.isPending}
                      onClick={() => completeMutation.mutate(task.id)}
                      className="mt-0.5 text-emerald-600 disabled:cursor-default"
                    >
                      {done ? <CheckCircle2 className="h-5 w-5" /> : <Circle className="h-5 w-5 text-slate-300 hover:text-blue-600" />}
                    </button>
                    <div>
                      <p className={`text-sm font-bold ${done ? "line-through text-slate-400" : "text-slate-900"}`}>
                        {task.title}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">{task.description}</p>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Priority: {task.priority}
                        {task.dueDate ? ` · Due ${new Date(task.dueDate).toLocaleDateString()}` : ""}
                      </p>
                    </div>
                  </div>
                  {!done && (
                    <button
                      onClick={() => completeMutation.mutate(task.id)}
                      className="shrink-0 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Mark Completed
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PortalShell>
  );
}
