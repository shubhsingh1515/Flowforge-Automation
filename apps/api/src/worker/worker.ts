import { Worker, Job } from "bullmq";
import { QUEUE_NAME, redisConnection, WorkflowJobData } from "./queue.js";
import { runWorkflowExecution } from "../engine/runner.js";
import { prisma, ExecutionStatus } from "@flowforge/database";
import { config } from "../config.js";
import { policyEngineService } from "../services/policyEngineService.js";

const NON_RETRYABLE_ERROR_CATEGORIES = new Set([
  "INVALID_CONFIG",
  "INVALID_INPUT",
  "SSRF_VIOLATION",
  "AUTH_FAILURE",
  "RESOURCE_LIMIT_EXCEEDED",
  "GOVERNANCE_BLOCKED",
]);

let workerInstance: Worker<WorkflowJobData> | null = null;

export function createWorkflowWorker(concurrency = config.workerConcurrency): Worker<WorkflowJobData> {
  const worker = new Worker<WorkflowJobData>(
    QUEUE_NAME,
    async (job: Job<WorkflowJobData>) => {
      let { executionId, workflowId, versionId, triggerPayload, correlationId, traceparent, attempt, resumeNodeId } = job.data;

      // If scheduled repeatable job, create execution record if not present
      let workflowWorkspaceId: string | null = null;
      const isScheduled = !executionId;
      if (!executionId) {
        const workflow = await prisma.workflow.findUnique({
          where: { id: workflowId },
          include: { versions: { orderBy: { version: "desc" }, take: 1 } },
        });

        if (!workflow || workflow.status !== "ACTIVE") {
          console.log(`Skipping scheduled execution for inactive/deleted workflow: ${workflowId}`);
          return;
        }
        workflowWorkspaceId = workflow.workspaceId;

        const schedPolicyEval = await policyEngineService.evaluatePolicy({
          workspaceId: workflow.workspaceId,
          actorType: "SCHEDULER",
          action: "SCHEDULED_EXECUTE",
          workflowId,
          workflowVersionId: workflow.versions[0]?.id,
          correlationId: correlationId || `sched_${Date.now()}`,
        });

        if (!schedPolicyEval.allowed) {
          await prisma.workflowExecution.create({
            data: {
              workflowId,
              versionId: workflow.versions[0]?.id,
              status: ExecutionStatus.FAILED,
              errorCategory: "GOVERNANCE_BLOCKED",
              errorSummary: schedPolicyEval.explanation,
              triggerEvent: triggerPayload || {},
              correlationId: correlationId || `sched_${Date.now()}`,
              traceparent: traceparent || null,
            },
          });
          return;
        }

        const execRecord = await prisma.workflowExecution.create({
          data: {
            workflowId,
            versionId: workflow.versions[0]?.id,
            status: ExecutionStatus.PENDING,
            triggerEvent: triggerPayload || {},
            correlationId: correlationId || `sched_${Date.now()}`,
            traceparent: traceparent || null,
            attempt: 1,
            maxAttempts: 3,
          },
        });
        executionId = execRecord.id;
        versionId = execRecord.versionId;
      }

      if (!isScheduled) {
        const wfMeta = await prisma.workflow.findUnique({
          where: { id: workflowId },
          select: { workspaceId: true },
        });
        workflowWorkspaceId = wfMeta?.workspaceId || null;
        if (workflowWorkspaceId) {
          const workerPolicyEval = await policyEngineService.evaluatePolicy({
            workspaceId: workflowWorkspaceId,
            actorType: "WORKER",
            action: "WORKER_EXECUTE",
            workflowId,
            workflowVersionId: versionId || undefined,
            correlationId,
          });
          if (!workerPolicyEval.allowed) {
            await prisma.workflowExecution.update({
              where: { id: executionId },
              data: {
                status: ExecutionStatus.FAILED,
                errorCategory: "GOVERNANCE_BLOCKED",
                errorSummary: workerPolicyEval.explanation,
                finishedAt: new Date(),
              },
            });
            return;
          }
        }
      }

      console.log(
        JSON.stringify({
          level: "info",
          msg: "Worker processing execution job",
          jobId: job.id,
          executionId,
          workflowId,
          correlationId,
          traceparent: traceparent || null,
          attempt: attempt || job.attemptsMade + 1,
          resumeNodeId: resumeNodeId || null,
          timestamp: new Date().toISOString(),
        })
      );

      const result = await runWorkflowExecution({
        executionId,
        workflowId,
        versionId,
        triggerPayload,
        correlationId,
        traceparent,
        attempt: attempt || job.attemptsMade + 1,
        resumeNodeId,
      });

      if (result.status === "FAILED") {
        if (result.errorCategory && NON_RETRYABLE_ERROR_CATEGORIES.has(result.errorCategory)) {
          console.log(
            JSON.stringify({
              level: "warn",
              msg: "Workflow execution failed with permanent error, skipping retry",
              jobId: job.id,
              executionId,
              errorCategory: result.errorCategory,
              errorSummary: result.errorSummary,
              timestamp: new Date().toISOString(),
            })
          );
          return result;
        }
        throw new Error(result.errorSummary || "Workflow execution failed");
      }

      if (result.status === "WAITING_APPROVAL") {
        console.log(
          JSON.stringify({
            level: "info",
            msg: "Workflow execution yielded for human approval",
            executionId,
            workflowId,
            timestamp: new Date().toISOString(),
          })
        );
      }

      return result;
    },
    {
      connection: redisConnection,
      concurrency,
    }
  );

  worker.on("completed", (job) => {
    console.log(
      JSON.stringify({
        level: "info",
        msg: "Worker execution job succeeded",
        jobId: job.id,
        executionId: job.data.executionId,
        timestamp: new Date().toISOString(),
      })
    );
  });

  worker.on("failed", (job, err) => {
    console.log(
      JSON.stringify({
        level: "warn",
        msg: "Worker execution job failed",
        jobId: job?.id,
        executionId: job?.data.executionId,
        error: err.message,
        timestamp: new Date().toISOString(),
      })
    );
  });

  return worker;
}

export function startWorker(concurrency = config.workerConcurrency) {
  if (!workerInstance) {
    workerInstance = createWorkflowWorker(concurrency);
    console.log(`⚡ Workflow execution worker started (concurrency: ${concurrency})`);
  }
  return workerInstance;
}

export async function stopWorker() {
  if (workerInstance) {
    console.log("Shutting down workflow worker...");
    await workerInstance.close();
    workerInstance = null;
  }
}
