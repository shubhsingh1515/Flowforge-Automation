"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { AppShell } from "../../components/layout/AppShell";
import {
  HeartHandshake,
  MessageSquare,
  FileCheck,
  AlertOctagon,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  CheckCircle2,
  Search,
  Plus,
  RefreshCw,
  Send,
  X,
  AlertTriangle,
  BarChart3,
  ThumbsUp,
  Building2,
  Tag,
  ChevronRight,
  Copy,
  Check,
  ShieldCheck,
  Ban,
  Database,
} from "lucide-react";

const FEEDBACK_SOURCE_OPTIONS = [
  { value: "USER_MANUAL", label: "Manual Entry" },
  { value: "SURVEY", label: "Survey" },
  { value: "CUSTOMER_SUCCESS_REVIEW", label: "Customer Success Review" },
  { value: "SUPPORT_CASE", label: "Support Case" },
  { value: "PRODUCT_FEEDBACK", label: "Product Feedback" },
  { value: "CUSTOMER_INTERVIEW", label: "Customer Interview" },
  { value: "CRM_INTEGRATION", label: "CRM Integration" },
  { value: "CUSTOMER_EVENT", label: "Customer Event" },
];

const FEEDBACK_CATEGORY_OPTIONS = [
  { value: "PRODUCT_USABILITY", label: "Product Usability" },
  { value: "WORKFLOW_RELIABILITY", label: "Workflow Reliability" },
  { value: "INTEGRATION_QUALITY", label: "Integration Problems" },
  { value: "PERFORMANCE", label: "Performance" },
  { value: "ONBOARDING", label: "Onboarding Friction" },
  { value: "DOCUMENTATION", label: "Documentation" },
  { value: "SUPPORT_EXPERIENCE", label: "Support Experience" },
  { value: "PRICING_COMMERCIAL", label: "Pricing Concerns" },
  { value: "BILLING_EXPERIENCE", label: "Billing Experience" },
  { value: "SECURITY_GOVERNANCE", label: "Security Concerns" },
  { value: "CUSTOMER_COMMUNICATION", label: "Customer Communication" },
  { value: "FEATURE_REQUEST", label: "Feature Requests" },
  { value: "BUSINESS_OUTCOMES", label: "Business Outcomes" },
  { value: "OTHER", label: "Other" },
];

const ISSUE_LIFECYCLE_STATUSES = [
  "OPEN",
  "TRIAGED",
  "INVESTIGATING",
  "ACTION_PLANNED",
  "IN_PROGRESS",
  "RESOLVED",
  "VERIFIED",
  "CLOSED",
  "WONT_FIX",
];

function MetricCard({
  title,
  metric,
  unit = "",
  icon: Icon,
  iconColor,
}: {
  title: string;
  metric: any;
  unit?: string;
  icon: any;
  iconColor: string;
}) {
  const isValid = metric?.status === "VALID" && metric?.score !== null && metric?.score !== undefined;
  return (
    <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-xs space-y-1">
      <div className="flex items-center justify-between text-gray-500">
        <span className="text-xs font-semibold uppercase tracking-wider">{title}</span>
        <Icon className={`w-4 h-4 ${iconColor}`} />
      </div>
      <div className="text-2xl font-bold text-gray-900 dark:text-white">
        {isValid ? (
          <span>
            {metric.metricType === "NPS" && metric.score > 0 ? `+${metric.score}` : metric.score}
            {unit}
          </span>
        ) : (
          <span className="text-xs text-amber-600 dark:text-amber-400 font-semibold">
            INSUFFICIENT_DATA ({metric?.sampleCount ?? 0}/5)
          </span>
        )}
      </div>
      <div className="text-[11px] text-gray-400">
        {metric?.sampleCount ? `${metric.sampleCount} samples` : "Sample gate active (min 5)"}
        {metric?.comparison?.delta !== null && metric?.comparison?.delta !== undefined && (
          <span className={`ml-1.5 font-semibold ${metric.comparison.delta >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
            ({metric.comparison.delta >= 0 ? "+" : ""}{metric.comparison.delta} vs prior)
          </span>
        )}
      </div>
    </div>
  );
}

export default function CustomerExperiencePage() {
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<
    "overview" | "feedback" | "surveys" | "themes" | "issues" | "actions" | "account360"
  >("overview");

  // Filters & Pagination
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [feedbackSearch, setFeedbackSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [sentimentFilter, setSentimentFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [feedbackPage, setFeedbackPage] = useState(0);
  const pageSize = 20;

  // Action feedback banners
  const [actionBanner, setActionBanner] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [issuedSurveyLink, setIssuedSurveyLink] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Modals & Drawers
  const [showLogFeedbackModal, setShowLogFeedbackModal] = useState(false);
  const [showNewSurveyModal, setShowNewSurveyModal] = useState(false);
  const [showNewVersionModal, setShowNewVersionModal] = useState<any | null>(null);
  const [showDeliverSurveyModal, setShowDeliverSurveyModal] = useState(false);
  const [showNewIssueModal, setShowNewIssueModal] = useState(false);
  const [showNewActionPlanModal, setShowNewActionPlanModal] = useState<string | null>(null);
  const [showResolveFeedbackModal, setShowResolveFeedbackModal] = useState<any | null>(null);
  const [showVerifyOutcomeModal, setShowVerifyOutcomeModal] = useState<any | null>(null);
  const [selectedFeedbackDrawer, setSelectedFeedbackDrawer] = useState<any | null>(null);
  const [aiProposal, setAiProposal] = useState<any | null>(null);

  // Forms
  const [feedbackForm, setFeedbackForm] = useState({
    customerAccountId: "",
    contactId: "",
    source: "USER_MANUAL",
    category: "PRODUCT_USABILITY",
    feedbackType: "UNSOLICITED_FEEDBACK",
    sentiment: "",
    rating: 8,
    rawText: "",
  });

  const [surveyForm, setSurveyForm] = useState({
    name: "Enterprise Quarterly NPS",
    slug: `nps-q${Math.floor((new Date().getMonth() + 3) / 3)}-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`,
    title: "How likely are you to recommend FlowForge?",
    surveyType: "NPS",
    description: "Standard quarterly net promoter score evaluation for enterprise workflows.",
    cooldownDays: 30,
    questionsJson: JSON.stringify(
      [
        {
          id: "q1",
          text: "How likely are you to recommend FlowForge Automation to a colleague or peer?",
          questionType: "NPS_SCALE",
          scaleMin: 0,
          scaleMax: 10,
          isRequired: true,
        },
        {
          id: "q2",
          text: "What is the primary reason for your score?",
          questionType: "LONG_TEXT",
          isRequired: false,
        },
      ],
      null,
      2
    ),
  });

  const [newVersionForm, setNewVersionForm] = useState({
    title: "",
    introText: "",
    thankYouText: "Thank you for your feedback.",
    questionsJson: "[]",
    publishImmediately: true,
  });

  const [deliveryForm, setDeliveryForm] = useState({
    surveyDefinitionId: "",
    customerAccountId: "",
    contactId: "",
    channel: "EMAIL",
    recipientEmail: "",
    allowMultipleResponses: false,
  });

  const [issueForm, setIssueForm] = useState({
    customerAccountId: "",
    title: "",
    description: "",
    severity: "HIGH",
    priority: "HIGH",
    category: "WORKFLOW_RELIABILITY",
    rootCauseDetails: "",
    preventDuplicates: true,
  });

  const [actionPlanForm, setActionPlanForm] = useState({
    title: "",
    description: "",
    priority: "HIGH",
    dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
    expectedOutcome: "",
    successMeasure: "",
    milestoneTitle: "",
    materializeTask: true,
  });

  const [resolveFeedbackForm, setResolveFeedbackForm] = useState({
    resolutionSummary: "",
    actionTaken: "",
  });

  const [verifyOutcomeForm, setVerifyOutcomeForm] = useState({
    metricType: "NPS",
    windowDays: 30,
    verificationNotes: "",
  });

  const notify = (type: "success" | "error", message: string) => {
    setActionBanner({ type, message });
    setTimeout(() => setActionBanner(null), 6000);
  };

  // Queries
  const { data: accountsData } = useQuery({
    queryKey: ["customers", "accounts"],
    queryFn: () => api.customers.listAccounts(),
  });
  const accounts: any[] = Array.isArray(accountsData?.data)
    ? accountsData.data
    : (accountsData?.data as any)?.accounts || [];

  const { data: account360Data } = useQuery({
    queryKey: ["customers", "360", selectedAccountId],
    queryFn: () => api.customers.get360Profile(selectedAccountId),
    enabled: Boolean(selectedAccountId && activeTab === "account360"),
  });
  const account360 = account360Data?.data;

  const { data: overviewData, refetch: refetchOverview } = useQuery({
    queryKey: ["customerExperience", "overview", selectedAccountId],
    queryFn: () => api.customerExperience.getOverview(selectedAccountId || undefined),
  });
  const overview = overviewData?.data || {};

  const { data: feedbackData, refetch: refetchFeedback } = useQuery({
    queryKey: [
      "customerExperience",
      "feedback",
      selectedAccountId,
      sourceFilter,
      sentimentFilter,
      statusFilter,
      categoryFilter,
      feedbackSearch,
      feedbackPage,
    ],
    queryFn: () =>
      api.customerExperience.listFeedback({
        customerAccountId: selectedAccountId || undefined,
        source: sourceFilter !== "ALL" ? sourceFilter : undefined,
        sentiment: sentimentFilter !== "ALL" ? sentimentFilter : undefined,
        status: statusFilter !== "ALL" ? statusFilter : undefined,
        category: categoryFilter !== "ALL" ? categoryFilter : undefined,
        search: feedbackSearch || undefined,
        limit: pageSize,
        offset: feedbackPage * pageSize,
      }),
  });
  const feedbackList: any[] = feedbackData?.data?.records || [];
  const feedbackTotal: number = feedbackData?.data?.total ?? feedbackList.length;
  const feedbackTotalPages: number = feedbackData?.data?.totalPages ?? 1;

  const { data: surveysData, refetch: refetchSurveys } = useQuery({
    queryKey: ["customerExperience", "surveys"],
    queryFn: () => api.customerExperience.listSurveys(),
  });
  const surveysList: any[] = surveysData?.data || [];

  const { data: deliveriesData, refetch: refetchDeliveries } = useQuery({
    queryKey: ["customerExperience", "deliveries", selectedAccountId],
    queryFn: () =>
      api.customerExperience.listDeliveries({
        customerAccountId: selectedAccountId || undefined,
      }),
  });
  const deliveriesList: any[] = deliveriesData?.data || [];

  const { data: responsesData, refetch: refetchResponses } = useQuery({
    queryKey: ["customerExperience", "surveyResponses", selectedAccountId],
    queryFn: () =>
      api.customerExperience.listSurveyResponses({
        customerAccountId: selectedAccountId || undefined,
      }),
  });
  const surveyResponses: any[] = responsesData?.data || [];

  const { data: themesData, refetch: refetchThemes } = useQuery({
    queryKey: ["customerExperience", "themes"],
    queryFn: () => api.customerExperience.listThemes(),
  });
  const themesList: any[] = themesData?.data || [];

  const { data: themeAnalyticsData } = useQuery({
    queryKey: ["customerExperience", "themeAnalytics"],
    queryFn: () => api.customerExperience.getThemeAnalytics(30),
  });
  const themeAnalytics = themeAnalyticsData?.data || {};

  const { data: issuesData, refetch: refetchIssues } = useQuery({
    queryKey: ["customerExperience", "issues", selectedAccountId],
    queryFn: () =>
      api.customerExperience.listIssues({
        customerAccountId: selectedAccountId || undefined,
      }),
  });
  const issuesList: any[] = issuesData?.data || [];

  // Mutations
  const createFeedbackMutation = useMutation({
    mutationFn: (body: any) =>
      api.customerExperience.createFeedback({
        customerAccountId: body.customerAccountId,
        source: body.source,
        category: body.category,
        feedbackType: body.feedbackType,
        ...(body.sentiment ? { sentiment: body.sentiment } : {}),
        ...(body.rating !== undefined ? { rating: Number(body.rating) } : {}),
        rawText: body.rawText,
      }),
    onSuccess: () => {
      setShowLogFeedbackModal(false);
      setFeedbackForm({
        customerAccountId: "",
        contactId: "",
        source: "USER_MANUAL",
        category: "PRODUCT_USABILITY",
        feedbackType: "UNSOLICITED_FEEDBACK",
        sentiment: "",
        rating: 8,
        rawText: "",
      });
      notify("success", "Customer feedback ingested with automatic PII redaction.");
      queryClient.invalidateQueries({ queryKey: ["customerExperience"] });
    },
    onError: (err: any) => notify("error", err?.message || "Failed to log feedback."),
  });

  const updateFeedbackStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api.customerExperience.updateFeedbackStatus(id, { status }),
    onSuccess: () => {
      notify("success", "Feedback lifecycle status updated.");
      queryClient.invalidateQueries({ queryKey: ["customerExperience"] });
    },
    onError: (err: any) => notify("error", err?.message || "Status transition rejected."),
  });

  const resolveFeedbackMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: any }) =>
      api.customerExperience.resolveFeedback(id, {
        resolutionSummary: body.resolutionSummary,
        resolutionEvidence: { actionTaken: body.actionTaken },
      }),
    onSuccess: () => {
      setShowResolveFeedbackModal(null);
      setResolveFeedbackForm({ resolutionSummary: "", actionTaken: "" });
      notify("success", "Feedback resolved with recorded evidence.");
      queryClient.invalidateQueries({ queryKey: ["customerExperience"] });
    },
    onError: (err: any) => notify("error", err?.message || "Unable to resolve feedback."),
  });

  const classifyFeedbackMutation = useMutation({
    mutationFn: ({ id, useAi }: { id: string; useAi?: boolean }) =>
      api.customerExperience.classifyFeedback(id, useAi ? { useAi: true } : {}),
    onSuccess: () => {
      notify("success", "Feedback classification staged in review queue.");
      queryClient.invalidateQueries({ queryKey: ["customerExperience"] });
    },
    onError: (err: any) => notify("error", err?.message || "Classification failed."),
  });

  const createSurveyMutation = useMutation({
    mutationFn: (body: any) => {
      let parsedQuestions = [];
      try {
        parsedQuestions = JSON.parse(body.questionsJson);
      } catch (_e) {
        throw new Error("Invalid JSON in questions specification.");
      }
      return api.customerExperience.createSurvey({
        name: body.name,
        slug: body.slug,
        title: body.title || body.name,
        surveyType: body.surveyType,
        description: body.description,
        cooldownDays: Number(body.cooldownDays) || 30,
        initialQuestions: parsedQuestions,
      });
    },
    onSuccess: () => {
      setShowNewSurveyModal(false);
      notify("success", "Survey blueprint created with immutable Version 1.");
      queryClient.invalidateQueries({ queryKey: ["customerExperience", "surveys"] });
    },
    onError: (err: any) => notify("error", err?.message || "Failed to create survey."),
  });

  const createVersionMutation = useMutation({
    mutationFn: ({ surveyId, body }: { surveyId: string; body: any }) => {
      const questionsJson = JSON.parse(body.questionsJson);
      return api.customerExperience.createSurveyVersion(surveyId, {
        title: body.title,
        introText: body.introText || undefined,
        thankYouText: body.thankYouText || undefined,
        questionsJson,
        publishImmediately: body.publishImmediately,
      });
    },
    onSuccess: () => {
      setShowNewVersionModal(null);
      notify("success", "New immutable survey version created.");
      queryClient.invalidateQueries({ queryKey: ["customerExperience", "surveys"] });
    },
    onError: (err: any) => notify("error", err?.message || "Failed to create survey version."),
  });

  const deliverSurveyMutation = useMutation({
    mutationFn: (body: any) =>
      api.customerExperience.deliverSurvey({
        surveyDefinitionId: body.surveyDefinitionId,
        customerAccountId: body.customerAccountId,
        channel: body.channel,
        recipientEmail: body.recipientEmail || undefined,
        allowMultipleResponses: body.allowMultipleResponses,
      }),
    onSuccess: (res: any) => {
      setShowDeliverSurveyModal(false);
      const token = res?.data?.token;
      if (token && token !== "[IDEMPOTENT_EXISTING_RECORD]") {
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        setIssuedSurveyLink(`${origin}/surveys/respond/${token}`);
      }
      setDeliveryForm({
        surveyDefinitionId: "",
        customerAccountId: "",
        contactId: "",
        channel: "EMAIL",
        recipientEmail: "",
        allowMultipleResponses: false,
      });
      notify("success", "Survey invitation issued with consent & cooldown validation.");
      queryClient.invalidateQueries({ queryKey: ["customerExperience"] });
    },
    onError: (err: any) => notify("error", err?.message || "Delivery blocked by consent or cooldown policy."),
  });

  const revokeDeliveryMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.customerExperience.revokeDelivery(id, reason),
    onSuccess: () => {
      notify("success", "Survey token revoked.");
      queryClient.invalidateQueries({ queryKey: ["customerExperience", "deliveries"] });
    },
    onError: (err: any) => notify("error", err?.message || "Failed to revoke token."),
  });

  const createIssueMutation = useMutation({
    mutationFn: (body: any) =>
      api.customerExperience.createIssue({
        customerAccountId: body.customerAccountId || undefined,
        title: body.title,
        description: body.description,
        severity: body.severity,
        priority: body.priority,
        category: body.category,
        rootCauseDetails: body.rootCauseDetails || undefined,
        preventDuplicates: body.preventDuplicates,
      }),
    onSuccess: () => {
      setShowNewIssueModal(false);
      setIssueForm({
        customerAccountId: "",
        title: "",
        description: "",
        severity: "HIGH",
        priority: "HIGH",
        category: "WORKFLOW_RELIABILITY",
        rootCauseDetails: "",
        preventDuplicates: true,
      });
      notify("success", "Experience issue created.");
      queryClient.invalidateQueries({ queryKey: ["customerExperience"] });
    },
    onError: (err: any) => notify("error", err?.message || "Unable to create issue."),
  });

  const updateIssueMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: any }) =>
      api.customerExperience.updateIssue(id, body),
    onSuccess: () => {
      notify("success", "Experience issue lifecycle updated.");
      queryClient.invalidateQueries({ queryKey: ["customerExperience"] });
    },
    onError: (err: any) => notify("error", err?.message || "Invalid lifecycle transition."),
  });

  const createActionPlanMutation = useMutation({
    mutationFn: ({ issueId, body }: { issueId: string; body: any }) =>
      api.customerExperience.createActionPlan(issueId, {
        title: body.title,
        description: body.description,
        priority: body.priority,
        dueDate: body.dueDate ? new Date(body.dueDate).toISOString() : undefined,
        expectedOutcome: body.expectedOutcome || undefined,
        successMeasure: body.successMeasure || undefined,
        milestones: body.milestoneTitle
          ? [{ id: "ms-1", title: body.milestoneTitle, completed: false }]
          : [],
        materializeTask: body.materializeTask,
      }),
    onSuccess: () => {
      setShowNewActionPlanModal(null);
      setActionPlanForm({
        title: "",
        description: "",
        priority: "HIGH",
        dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
        expectedOutcome: "",
        successMeasure: "",
        milestoneTitle: "",
        materializeTask: true,
      });
      notify("success", "Action plan committed and synchronized with Customer Success Tasks.");
      queryClient.invalidateQueries({ queryKey: ["customerExperience"] });
    },
    onError: (err: any) => notify("error", err?.message || "Failed to create action plan."),
  });

  const verifyOutcomeMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: any }) =>
      api.customerExperience.verifyActionOutcome(id, {
        metricType: body.metricType,
        windowDays: Number(body.windowDays),
        verificationNotes: body.verificationNotes || undefined,
      }),
    onSuccess: () => {
      setShowVerifyOutcomeModal(null);
      notify("success", "Outcome verification completed against pre-action baseline.");
      queryClient.invalidateQueries({ queryKey: ["customerExperience"] });
    },
    onError: (err: any) => notify("error", err?.message || "Outcome verification failed."),
  });

  const reviewClassificationMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: any }) =>
      api.customerExperience.reviewClassification(id, body),
    onSuccess: () => {
      notify("success", "Classification review recorded in audit history.");
      queryClient.invalidateQueries({ queryKey: ["customerExperience"] });
    },
    onError: (err: any) => notify("error", err?.message || "Review failed."),
  });

  const aiAnalyzeMutation = useMutation({
    mutationFn: () =>
      api.customerExperience.analyzeWithAi({
        customerAccountId: selectedAccountId || undefined,
        analysisType: "THEME_SUMMARY",
        windowDays: 30,
      }),
    onSuccess: (res: any) => {
      setAiProposal(res?.data || null);
      notify("success", "AI proposal generated with grounded evidence citations.");
    },
    onError: (err: any) => notify("error", err?.message || "AI analysis unavailable."),
  });

  const allActionPlans = issuesList.flatMap((issue) =>
    (issue.actionPlans || []).map((ap: any) => ({
      ...ap,
      issueTitle: issue.title,
      issueNumber: issue.issueNumber,
      issueSeverity: issue.severity,
      issueAccountName: issue.customerAccount?.name || "Global Portfolio",
    }))
  );

  return (
    <AppShell>
      <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-gray-800 p-6 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                Phase 28
              </span>
              <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                VoC &amp; Closed Loop
              </span>
            </div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <HeartHandshake className="w-7 h-7 text-indigo-600" />
              Customer Experience Intelligence &amp; VoC
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Multi-channel customer feedback, deterministic NPS/CSAT/CES metrics, survey governance, and closed-loop corrective action management.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => {
                refetchOverview();
                refetchFeedback();
                refetchSurveys();
                refetchDeliveries();
                refetchResponses();
                refetchThemes();
                refetchIssues();
              }}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              onClick={() => setShowLogFeedbackModal(true)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Feedback
            </button>
            <button
              onClick={() => setShowNewSurveyModal(true)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-purple-600 hover:bg-purple-700 text-white shadow-sm transition-colors"
            >
              <FileCheck className="w-3.5 h-3.5" />
              New Survey
            </button>
            <button
              onClick={() => setShowDeliverSurveyModal(true)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              Deliver Survey
            </button>
            <button
              onClick={() => setShowNewIssueModal(true)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-amber-600 hover:bg-amber-700 text-white shadow-sm transition-colors"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Report Issue
            </button>
          </div>
        </div>

        {/* Action Banner & Issued Survey Token Banner */}
        {actionBanner && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
              actionBanner.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            <span>{actionBanner.message}</span>
            <button onClick={() => setActionBanner(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {issuedSurveyLink && (
          <div className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 flex items-center justify-between gap-3 text-xs">
            <div className="truncate">
              <strong className="text-indigo-800 dark:text-indigo-300">Public Survey Response Link (shown once):</strong>{" "}
              <span className="font-mono text-indigo-700 dark:text-indigo-400">{issuedSurveyLink}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(issuedSurveyLink);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold flex items-center gap-1"
              >
                {copiedLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedLink ? "Copied" : "Copy"}
              </button>
              <button onClick={() => setIssuedSurveyLink(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Global Account Scope Filter */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50 dark:bg-gray-800/60 p-3.5 rounded-xl border border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Building2 className="w-4 h-4 text-gray-400" />
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-300 whitespace-nowrap">
              Scope by Account:
            </span>
            <select
              value={selectedAccountId}
              onChange={(e) => {
                setSelectedAccountId(e.target.value);
                setFeedbackPage(0);
              }}
              className="text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-64"
            >
              <option value="">All Customer Accounts (Portfolio View)</option>
              {accounts.map((acc: any) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.tier || acc.lifecycleState || "Account"})
                </option>
              ))}
            </select>
            {selectedAccountId && (
              <button
                onClick={() => setSelectedAccountId("")}
                className="text-xs text-indigo-600 hover:underline ml-1"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() =>
                api.customerExperience
                  .syncDataProduct()
                  .then(() => notify("success", "Synchronized CX Intelligence Data Product & Lineage."))
                  .catch((err) => notify("error", err?.message || "Sync failed."))
              }
              className="text-[11px] font-semibold text-indigo-600 hover:underline flex items-center gap-1"
            >
              <Database className="w-3.5 h-3.5" /> Sync Data Product
            </button>
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {selectedAccountId
                ? `Account: ${accounts.find((a) => a.id === selectedAccountId)?.name || "Selected"}`
                : "Portfolio View"}
            </div>
          </div>
        </div>

        {/* 6 Top KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-semibold uppercase tracking-wider">Total Feedback</span>
              <MessageSquare className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="text-2xl font-bold text-gray-900 dark:text-white">
              {overview.totalFeedbackCount ?? feedbackTotal}
            </div>
            <div className="text-[11px] text-gray-400">
              {overview.unreviewedFeedbackCount ?? 0} unreviewed / received
            </div>
          </div>

          <MetricCard
            title="Net Promoter (NPS)"
            metric={{ ...(overview.nps || {}), metricType: "NPS" }}
            icon={TrendingUp}
            iconColor="text-blue-500"
          />

          <MetricCard
            title="Satisfaction (CSAT)"
            metric={{ ...(overview.csat || {}), metricType: "CSAT" }}
            unit="%"
            icon={ThumbsUp}
            iconColor="text-emerald-500"
          />

          <MetricCard
            title="Effort Score (CES)"
            metric={{ ...(overview.ces || {}), metricType: "CES" }}
            unit="/7"
            icon={Sparkles}
            iconColor="text-purple-500"
          />

          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-semibold uppercase tracking-wider">Active Themes</span>
              <Tag className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="text-2xl font-bold text-gray-900 dark:text-white">{themesList.length}</div>
            <div className="text-[11px] text-gray-400">
              {overview.pendingClassificationReviews ?? 0} pending review
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-semibold uppercase tracking-wider">Open Issues</span>
              <AlertOctagon className="w-4 h-4 text-rose-500" />
            </div>
            <div className="text-2xl font-bold text-gray-900 dark:text-white">
              {issuesList.filter((i) => !["RESOLVED", "VERIFIED", "CLOSED", "WONT_FIX"].includes(i.status)).length}
            </div>
            <div className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
              {overview.openHighSeverityIssuesCount ?? 0} high/critical &bull; {overview.overdueActionPlansCount ?? 0} overdue actions
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="border-b border-gray-200 dark:border-gray-700 flex overflow-x-auto gap-4">
          {[
            { id: "overview", label: "Overview & Analytics", icon: BarChart3 },
            { id: "feedback", label: `Feedback Inbox (${feedbackTotal})`, icon: MessageSquare },
            { id: "surveys", label: `Surveys & Responses (${surveysList.length})`, icon: FileCheck },
            { id: "themes", label: `VoC Themes (${themesList.length})`, icon: Tag },
            { id: "issues", label: `Experience Issues (${issuesList.length})`, icon: AlertTriangle },
            { id: "actions", label: `Closed-Loop Actions (${allActionPlans.length})`, icon: CheckCircle2 },
            { id: "account360", label: "Account Experience 360", icon: Building2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 py-3 px-1 border-b-2 font-semibold text-xs transition-colors cursor-pointer shrink-0 ${
                  isActive
                    ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                    : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: OVERVIEW & ANALYTICS */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {/* AI Experience Intelligence Synthesis Card */}
            <div className="bg-white dark:bg-gray-800 p-5 rounded-2xl border border-indigo-200/70 dark:border-indigo-900/50 shadow-sm space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    Governed AI Experience Intelligence (Cited Proposals)
                  </h2>
                  <p className="text-xs text-gray-500">
                    Synthesizes themes, metric changes, and candidate root causes strictly from recorded feedback and metric snapshots.
                  </p>
                </div>
                <button
                  onClick={() => aiAnalyzeMutation.mutate()}
                  disabled={aiAnalyzeMutation.isPending}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {aiAnalyzeMutation.isPending ? "Analyzing..." : "Generate AI Experience Summary"}
                </button>
              </div>

              {aiProposal && (
                <div className="p-4 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                      PROPOSAL (HUMAN REVIEW REQUIRED)
                    </span>
                    <button onClick={() => setAiProposal(null)} className="text-gray-400 hover:text-gray-600">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[11px] text-gray-500">{aiProposal.disclaimer}</p>
                  <ul className="list-disc pl-4 space-y-1 text-gray-800 dark:text-gray-200">
                    {(aiProposal.findings || []).map((f: string, idx: number) => (
                      <li key={idx}>{f}</li>
                    ))}
                  </ul>
                  {aiProposal.citations && (
                    <div className="text-[11px] text-indigo-700 dark:text-indigo-300">
                      Citations: Feedback [{aiProposal.citations.feedbackNumbers?.join(", ") || "None"}] &bull; Issues [
                      {aiProposal.citations.issueNumbers?.join(", ") || "None"}]
                    </div>
                  )}
                  {aiProposal.limitations?.length > 0 && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-400">
                      Limitations: {aiProposal.limitations.join(" ")}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* NPS & CSAT Breakdown Hero */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* NPS Card */}
              <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <TrendingUp className="w-5 h-5 text-indigo-600" />
                      Net Promoter Score (NPS) Evaluation
                    </h2>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Deterministic standard score (-100 to +100). Minimum sample requirement: 5 responses.
                    </p>
                  </div>
                  {overview.nps?.status === "VALID" ? (
                    <span className="text-xl font-extrabold px-3 py-1 rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      {overview.nps.score > 0 ? `+${overview.nps.score}` : overview.nps.score}
                    </span>
                  ) : (
                    <span className="text-xs px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
                      {overview.nps?.status || "INSUFFICIENT_DATA"} ({overview.nps?.sampleCount ?? 0}/5)
                    </span>
                  )}
                </div>

                {overview.nps?.status === "VALID" ? (
                  <div className="space-y-3">
                    <div className="h-4 bg-gray-100 dark:bg-gray-700 rounded-full flex overflow-hidden">
                      <div
                        style={{ width: `${overview.nps.breakdown?.promoterPct || 0}%` }}
                        className="bg-emerald-500 h-full"
                      />
                      <div
                        style={{ width: `${overview.nps.breakdown?.passivePct || 0}%` }}
                        className="bg-amber-400 h-full"
                      />
                      <div
                        style={{ width: `${overview.nps.breakdown?.detractorPct || 0}%` }}
                        className="bg-rose-500 h-full"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                        <div className="font-bold">{overview.nps.breakdown?.promoterPct ?? 0}%</div>
                        <div className="text-[10px]">Promoters (9-10)</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300">
                        <div className="font-bold">{overview.nps.breakdown?.passivePct ?? 0}%</div>
                        <div className="text-[10px]">Passives (7-8)</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300">
                        <div className="font-bold">{overview.nps.breakdown?.detractorPct ?? 0}%</div>
                        <div className="text-[10px]">Detractors (0-6)</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-6 text-center rounded-xl bg-gray-50 dark:bg-gray-800/40 border border-dashed border-gray-200 dark:border-gray-700">
                    <TrendingUp className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                    <p className="text-xs text-gray-500 font-medium">
                      At least 5 verified NPS responses are required to publish an authoritative score.
                    </p>
                  </div>
                )}
              </div>

              {/* CSAT Card */}
              <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <ThumbsUp className="w-5 h-5 text-emerald-600" />
                      Customer Satisfaction (CSAT) Evaluation
                    </h2>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Percentage of satisfied ratings (4 &amp; 5 out of 5 scale).
                    </p>
                  </div>
                  {overview.csat?.status === "VALID" ? (
                    <span className="text-xl font-extrabold px-3 py-1 rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                      {overview.csat.score}%
                    </span>
                  ) : (
                    <span className="text-xs px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
                      {overview.csat?.status || "INSUFFICIENT_DATA"} ({overview.csat?.sampleCount ?? 0}/5)
                    </span>
                  )}
                </div>

                {overview.csat?.status === "VALID" ? (
                  <div className="space-y-3">
                    <div className="h-4 bg-gray-100 dark:bg-gray-700 rounded-full flex overflow-hidden">
                      <div style={{ width: `${overview.csat.score}%` }} className="bg-emerald-500 h-full" />
                      <div
                        style={{ width: `${100 - overview.csat.score}%` }}
                        className="bg-gray-300 dark:bg-gray-600 h-full"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                        <div className="font-bold text-base">{overview.csat.breakdown?.satisfied ?? 0}</div>
                        <div className="text-[11px]">Satisfied (4-5 Stars)</div>
                      </div>
                      <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-700/40 text-gray-700 dark:text-gray-300">
                        <div className="font-bold text-base">
                          {(overview.csat.breakdown?.neutral ?? 0) + (overview.csat.breakdown?.dissatisfied ?? 0)}
                        </div>
                        <div className="text-[11px]">Neutral &amp; Dissatisfied (&le; 3)</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-6 text-center rounded-xl bg-gray-50 dark:bg-gray-800/40 border border-dashed border-gray-200 dark:border-gray-700">
                    <ThumbsUp className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                    <p className="text-xs text-gray-500 font-medium">
                      A minimum of 5 CSAT responses is required to compute satisfaction rates deterministically.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Top Themes & Recent Feedback Feeds */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <Tag className="w-4 h-4 text-indigo-600" />
                    Top Voice of Customer Themes
                  </h3>
                  <button
                    onClick={() => setActiveTab("themes")}
                    className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-1"
                  >
                    View All ({themesList.length}) <ChevronRight className="w-3 h-3" />
                  </button>
                </div>

                {(overview.topThemes || []).length === 0 ? (
                  <div className="text-center py-8 text-xs text-gray-400">
                    No classified VoC themes recorded in the last 30 days.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {overview.topThemes.map((t: any) => (
                      <div
                        key={t.themeName}
                        className="p-3 rounded-xl border border-gray-100 dark:border-gray-700/60 bg-gray-50/50 dark:bg-gray-700/20 flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-xs font-bold text-gray-900 dark:text-white">{t.themeName}</div>
                          <div className="text-[11px] text-gray-500">
                            {t.affectedAccountsCount} account(s) &bull; {t.confirmedCount} human-confirmed
                          </div>
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold">
                          {t.feedbackCount} mentions
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-indigo-600" />
                    Recent Customer Feedback
                  </h3>
                  <button
                    onClick={() => setActiveTab("feedback")}
                    className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-1"
                  >
                    View Inbox ({feedbackTotal}) <ChevronRight className="w-3 h-3" />
                  </button>
                </div>

                {feedbackList.length === 0 ? (
                  <div className="text-center py-8 text-xs text-gray-400">
                    No customer feedback records found. Click &quot;Log Feedback&quot; to ingest feedback.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {feedbackList.slice(0, 5).map((fb: any) => (
                      <div
                        key={fb.id}
                        onClick={() => setSelectedFeedbackDrawer(fb)}
                        className="p-3 rounded-xl border border-gray-100 dark:border-gray-700/60 bg-white dark:bg-gray-800 hover:border-indigo-300 cursor-pointer space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-gray-900 dark:text-white">
                            {fb.customerAccount?.name || "Account"}
                          </span>
                          <span className="px-2 py-0.5 text-[10px] rounded-full font-bold bg-gray-100 text-gray-700">
                            {fb.sentiment || fb.classifications?.[0]?.sentiment || "UNCLASSIFIED"}
                          </span>
                        </div>
                        <p className="text-xs text-gray-600 dark:text-gray-300 line-clamp-2">
                          {fb.redactedText || fb.rawText}
                        </p>
                        <div className="flex items-center justify-between text-[10px] text-gray-400">
                          <span>{fb.source} &bull; {fb.category}</span>
                          <span>{new Date(fb.submissionTimestamp || fb.createdAt).toLocaleDateString()}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: FEEDBACK INBOX */}
        {activeTab === "feedback" && (
          <div className="space-y-4">
            <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search redacted feedback, account or FB number..."
                  value={feedbackSearch}
                  onChange={(e) => {
                    setFeedbackSearch(e.target.value);
                    setFeedbackPage(0);
                  }}
                  className="w-full text-xs bg-transparent border-none focus:outline-none text-gray-800 dark:text-gray-200"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={sourceFilter}
                  onChange={(e) => {
                    setSourceFilter(e.target.value);
                    setFeedbackPage(0);
                  }}
                  className="text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2.5 py-1.5"
                >
                  <option value="ALL">All Sources</option>
                  {FEEDBACK_SOURCE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>

                <select
                  value={sentimentFilter}
                  onChange={(e) => {
                    setSentimentFilter(e.target.value);
                    setFeedbackPage(0);
                  }}
                  className="text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2.5 py-1.5"
                >
                  <option value="ALL">All Sentiments</option>
                  <option value="POSITIVE">Positive</option>
                  <option value="NEUTRAL">Neutral</option>
                  <option value="NEGATIVE">Negative</option>
                  <option value="MIXED">Mixed</option>
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setFeedbackPage(0);
                  }}
                  className="text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2.5 py-1.5"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="RECEIVED">Received</option>
                  <option value="REVIEW_REQUIRED">Review Required</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="CLOSED">Closed</option>
                  <option value="DISMISSED">Dismissed</option>
                </select>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 dark:bg-gray-700/50 text-gray-500 font-semibold border-b border-gray-200 dark:border-gray-700">
                    <tr>
                      <th className="py-3 px-4">Feedback ID</th>
                      <th className="py-3 px-4">Account &amp; Contact</th>
                      <th className="py-3 px-4">Source &amp; Category</th>
                      <th className="py-3 px-4">Sentiment / Score</th>
                      <th className="py-3 px-4">Redacted Feedback Content</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60 text-gray-700 dark:text-gray-300">
                    {feedbackList.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-gray-400">
                          No feedback entries match your filters.
                        </td>
                      </tr>
                    ) : (
                      feedbackList.map((fb) => {
                        const effectiveSentiment = fb.sentiment || fb.classifications?.[0]?.sentiment;
                        return (
                          <tr key={fb.id} className="hover:bg-gray-50/60 dark:hover:bg-gray-700/30 transition-colors">
                            <td className="py-3 px-4 font-mono font-medium text-gray-900 dark:text-white">
                              {fb.feedbackNumber}
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-gray-900 dark:text-white">
                                {fb.customerAccount?.name || "Unassigned"}
                              </div>
                              <div className="text-[11px] text-gray-400">
                                {fb.contact?.email || "Account-level"}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <span className="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 font-medium">
                                {fb.source}
                              </span>
                              <div className="text-[10px] text-gray-400 mt-0.5">{fb.category}</div>
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  effectiveSentiment === "POSITIVE"
                                    ? "bg-emerald-100 text-emerald-700"
                                    : effectiveSentiment === "NEGATIVE"
                                    ? "bg-rose-100 text-rose-700"
                                    : "bg-gray-100 text-gray-700"
                                }`}
                              >
                                {effectiveSentiment || "EVIDENCE_PENDING"}
                              </span>
                              {fb.rating !== null && fb.rating !== undefined && (
                                <span className="ml-1.5 font-mono font-bold">{fb.rating}</span>
                              )}
                            </td>
                            <td className="py-3 px-4 max-w-xs">
                              <p className="truncate">{fb.redactedText || fb.rawText}</p>
                              {(fb.consentContext as any)?.hasPiiRedacted && (
                                <span className="text-[10px] text-amber-600 font-semibold flex items-center gap-0.5 mt-0.5">
                                  <ShieldAlert className="w-2.5 h-2.5" /> PII Redacted
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">
                                {fb.status}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                onClick={() => classifyFeedbackMutation.mutate({ id: fb.id })}
                                className="px-2 py-1 text-xs rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                              >
                                Classify
                              </button>
                              <button
                                onClick={() => setSelectedFeedbackDrawer(fb)}
                                className="px-2 py-1 text-xs rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100"
                              >
                                Inspect
                              </button>
                              {fb.status !== "RESOLVED" && (
                                <button
                                  onClick={() => setShowResolveFeedbackModal(fb)}
                                  className="px-2 py-1 text-xs rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                                >
                                  Resolve
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between text-xs text-gray-500">
                <span>
                  Showing page {feedbackPage + 1} of {feedbackTotalPages} ({feedbackTotal} total records)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    disabled={feedbackPage === 0}
                    onClick={() => setFeedbackPage((p) => Math.max(0, p - 1))}
                    className="px-2.5 py-1 rounded border border-gray-300 dark:border-gray-600 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    disabled={feedbackPage + 1 >= feedbackTotalPages}
                    onClick={() => setFeedbackPage((p) => p + 1)}
                    className="px-2.5 py-1 rounded border border-gray-300 dark:border-gray-600 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: SURVEYS & RESPONSES */}
        {activeTab === "surveys" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Survey Blueprints */}
              <div className="md:col-span-1 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">Survey Blueprints</h3>
                  <button
                    onClick={() => setShowNewSurveyModal(true)}
                    className="text-xs text-indigo-600 hover:underline flex items-center gap-1 font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" /> New
                  </button>
                </div>

                <div className="space-y-3">
                  {surveysList.length === 0 ? (
                    <div className="p-6 text-center text-xs text-gray-400 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
                      No surveys configured.
                    </div>
                  ) : (
                    surveysList.map((survey: any) => {
                      const latestVer = survey.versions?.[0];
                      return (
                        <div
                          key={survey.id}
                          className="p-4 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-xs space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-gray-900 dark:text-white">{survey.name}</span>
                            <span className="px-2 py-0.5 text-[10px] rounded-full font-bold bg-indigo-50 text-indigo-700">
                              {survey.surveyType}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-500 line-clamp-2">{survey.description}</p>
                          <div className="flex items-center justify-between text-[11px] text-gray-400 pt-2 border-t border-gray-100 dark:border-gray-700">
                            <span>
                              v{survey.currentVersionNumber} ({survey._count?.responses ?? 0} responses)
                            </span>
                            <button
                              onClick={() => {
                                setShowNewVersionModal(survey);
                                setNewVersionForm({
                                  title: latestVer?.title || survey.name,
                                  introText: latestVer?.introText || "",
                                  thankYouText: latestVer?.thankYouText || "Thank you!",
                                  questionsJson: JSON.stringify(latestVer?.questionsJson || [], null, 2),
                                  publishImmediately: true,
                                });
                              }}
                              className="text-indigo-600 font-semibold hover:underline"
                            >
                              New Version
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Deliveries & Responses */}
              <div className="md:col-span-2 space-y-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                      Survey Deliveries ({deliveriesList.length})
                    </h3>
                    <button
                      onClick={() => setShowDeliverSurveyModal(true)}
                      className="text-xs px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold flex items-center gap-1 hover:bg-indigo-700"
                    >
                      <Send className="w-3.5 h-3.5" /> Deliver Survey
                    </button>
                  </div>

                  <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden shadow-xs">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-gray-50 dark:bg-gray-700/50 text-gray-500 font-semibold border-b border-gray-200 dark:border-gray-700">
                        <tr>
                          <th className="py-2.5 px-4">Survey</th>
                          <th className="py-2.5 px-4">Account</th>
                          <th className="py-2.5 px-4">Channel</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4 text-right">Governance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
                        {deliveriesList.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-gray-400">
                              No survey deliveries issued yet.
                            </td>
                          </tr>
                        ) : (
                          deliveriesList.map((d: any) => (
                            <tr key={d.id}>
                              <td className="py-2.5 px-4 font-semibold">{d.surveyDefinition?.name || "Survey"}</td>
                              <td className="py-2.5 px-4">{d.customerAccount?.name || "Account"}</td>
                              <td className="py-2.5 px-4">{d.channel}</td>
                              <td className="py-2.5 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    d.status === "RESPONDED"
                                      ? "bg-emerald-100 text-emerald-700"
                                      : d.status === "REVOKED" || d.status === "EXPIRED"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-indigo-50 text-indigo-700"
                                  }`}
                                >
                                  {d.status}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-right">
                                {d.status !== "REVOKED" && d.status !== "EXPIRED" && (
                                  <button
                                    onClick={() =>
                                      revokeDeliveryMutation.mutate({
                                        id: d.id,
                                        reason: "Revoked from Experience Console",
                                      })
                                    }
                                    className="text-rose-600 hover:underline inline-flex items-center gap-1 font-semibold"
                                  >
                                    <Ban className="w-3 h-3" /> Revoke
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                    Recorded Responses ({surveyResponses.length})
                  </h3>
                  <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden shadow-xs">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-gray-50 dark:bg-gray-700/50 text-gray-500 font-semibold border-b border-gray-200 dark:border-gray-700">
                        <tr>
                          <th className="py-2.5 px-4">Survey</th>
                          <th className="py-2.5 px-4">Account</th>
                          <th className="py-2.5 px-4">Score</th>
                          <th className="py-2.5 px-4">Classification</th>
                          <th className="py-2.5 px-4">Submitted</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
                        {surveyResponses.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-gray-400">
                              No survey responses recorded yet.
                            </td>
                          </tr>
                        ) : (
                          surveyResponses.map((res: any) => (
                            <tr key={res.id}>
                              <td className="py-2.5 px-4 font-semibold">{res.surveyDefinition?.name || "Survey"}</td>
                              <td className="py-2.5 px-4">{res.customerAccount?.name || "Account"}</td>
                              <td className="py-2.5 px-4 font-mono font-bold">{res.primaryScore ?? "N/A"}</td>
                              <td className="py-2.5 px-4">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">
                                  {res.scoreClassification || "RECORDED"}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-gray-500">
                                {new Date(res.submittedAt || res.createdAt).toLocaleDateString()}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: VOC THEMES & HUMAN REVIEW QUEUE */}
        {activeTab === "themes" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Tag className="w-4 h-4 text-indigo-600" />
                Taxonomy &amp; Extracted Themes ({themesList.length})
              </h3>
              <div className="space-y-2.5">
                {themesList.map((theme: any) => {
                  const analyticsRow = (themeAnalytics.themes || []).find(
                    (a: any) => a.themeName.toLowerCase() === theme.name.toLowerCase()
                  );
                  return (
                    <div
                      key={theme.id}
                      className="p-4 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs text-gray-900 dark:text-white">{theme.name}</span>
                        <span className="px-2 py-0.5 text-[10px] rounded-full font-bold bg-indigo-50 text-indigo-700">
                          {theme.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500">{theme.description}</p>
                      <div className="text-[11px] text-gray-400 pt-1">
                        Total mentions: {theme._count?.classifications ?? 0}
                        {analyticsRow && (
                          <span className="ml-2">
                            (Pos: {analyticsRow.sentimentDistribution?.positive}, Neg:{" "}
                            {analyticsRow.sentimentDistribution?.negative})
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Human Classification Review Queue
                </h3>
                <span className="text-xs text-gray-400">Audit &amp; Correction Trail</span>
              </div>

              <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-xs space-y-3">
                <p className="text-xs text-gray-500">
                  AI or rule-based classifications remain PROPOSED until confirmed or corrected by an authorized reviewer.
                </p>

                <div className="divide-y divide-gray-100 dark:divide-gray-700">
                  {feedbackList
                    .filter((fb) => (fb.classifications || []).some((c: any) => c.reviewStatus === "PROPOSED"))
                    .map((fb) => {
                      const proposed = (fb.classifications || []).find((c: any) => c.reviewStatus === "PROPOSED");
                      if (!proposed) return null;
                      return (
                        <div key={proposed.id} className="py-3 space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-gray-900 dark:text-white">
                              {fb.feedbackNumber} &bull; {fb.customerAccount?.name}
                            </span>
                            <span className="text-[10px] text-amber-600 font-bold px-2 py-0.5 rounded bg-amber-50">
                              {proposed.classificationMethod} ({Math.round((proposed.confidenceScore || 0.8) * 100)}%)
                            </span>
                          </div>
                          <p className="text-xs text-gray-600 dark:text-gray-300 italic">
                            &quot;{fb.redactedText || fb.rawText}&quot;
                          </p>
                          <div className="flex items-center justify-between text-xs pt-1">
                            <div className="text-[11px] text-gray-500">
                              Proposed: <strong className="text-indigo-600">{proposed.themeName}</strong> (
                              {proposed.sentiment})
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() =>
                                  reviewClassificationMutation.mutate({
                                    id: proposed.id,
                                    body: { reviewStatus: "CONFIRMED" },
                                  })
                                }
                                className="px-2.5 py-1 text-xs rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                              >
                                Confirm
                              </button>
                              <button
                                onClick={() =>
                                  reviewClassificationMutation.mutate({
                                    id: proposed.id,
                                    body: {
                                      reviewStatus: "REJECTED",
                                      correctionReason: "Rejected during queue review",
                                    },
                                  })
                                }
                                className="px-2.5 py-1 text-xs rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100"
                              >
                                Reject
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  {feedbackList.every((fb) =>
                    !(fb.classifications || []).some((c: any) => c.reviewStatus === "PROPOSED")
                  ) && (
                    <div className="py-8 text-center text-xs text-gray-400">
                      No classifications currently pending human review.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: EXPERIENCE ISSUES */}
        {activeTab === "issues" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                  Experience Issues &amp; Root Cause Tracking ({issuesList.length})
                </h3>
                <p className="text-xs text-gray-500">
                  Lifecycle: OPEN &rarr; TRIAGED &rarr; INVESTIGATING &rarr; ACTION_PLANNED &rarr; IN_PROGRESS &rarr; RESOLVED &rarr; VERIFIED &rarr; CLOSED.
                </p>
              </div>
              <button
                onClick={() => setShowNewIssueModal(true)}
                className="text-xs px-3 py-2 rounded-xl bg-amber-600 text-white font-semibold flex items-center gap-1.5 hover:bg-amber-700"
              >
                <Plus className="w-3.5 h-3.5" /> Log Issue
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {issuesList.length === 0 ? (
                <div className="col-span-full py-16 text-center text-xs text-gray-400 bg-white dark:bg-gray-800 rounded-2xl border border-dashed border-gray-200 dark:border-gray-700">
                  No experience issues recorded yet.
                </div>
              ) : (
                issuesList.map((issue: any) => (
                  <div
                    key={issue.id}
                    className="p-5 bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-xs space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-indigo-600">{issue.issueNumber}</span>
                        <span
                          className={`px-2 py-0.5 text-[10px] rounded-full font-bold ${
                            issue.severity === "CRITICAL"
                              ? "bg-rose-100 text-rose-700"
                              : issue.severity === "HIGH"
                              ? "bg-amber-100 text-amber-700"
                              : "bg-blue-100 text-blue-700"
                          }`}
                        >
                          {issue.severity} / {issue.priority || "MEDIUM"}
                        </span>
                      </div>
                      <h4 className="font-bold text-sm text-gray-900 dark:text-white line-clamp-2">{issue.title}</h4>
                      <p className="text-xs text-gray-500 line-clamp-3">{issue.description}</p>
                    </div>

                    <div className="pt-3 border-t border-gray-100 dark:border-gray-700 space-y-2 text-xs">
                      <div className="flex items-center justify-between text-[11px] text-gray-400">
                        <span>{issue.customerAccount?.name || "Global"}</span>
                        <span>
                          Feedback: {issue._count?.feedbackLinks ?? 0} &bull; Plans: {issue.actionPlans?.length ?? 0}
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <select
                          value={issue.status}
                          onChange={(e) =>
                            updateIssueMutation.mutate({
                              id: issue.id,
                              body: {
                                status: e.target.value,
                                ...(e.target.value === "VERIFIED"
                                  ? { resolutionSummary: issue.resolutionSummary || "Verified via QA & Customer confirmation" }
                                  : {}),
                                ...(e.target.value === "WONT_FIX" ? { closeReason: "Closed by operator" } : {}),
                              },
                            })
                          }
                          className="text-[11px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1"
                        >
                          {ISSUE_LIFECYCLE_STATUSES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>

                        <button
                          onClick={() => setShowNewActionPlanModal(issue.id)}
                          className="text-[11px] font-semibold text-indigo-600 hover:underline flex items-center gap-0.5"
                        >
                          <Plus className="w-3 h-3" /> Action Plan
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 6: CLOSED-LOOP ACTION PLANS */}
        {activeTab === "actions" && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                Closed-Loop Action Plans ({allActionPlans.length})
              </h3>
              <p className="text-xs text-gray-500">
                Governed corrective plans with approvals, milestones, Phase 25 task sync, and pre/post outcome verification.
              </p>
            </div>

            <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 dark:bg-gray-700/50 text-gray-500 font-semibold border-b border-gray-200 dark:border-gray-700">
                    <tr>
                      <th className="py-3 px-4">Action Plan &amp; Milestones</th>
                      <th className="py-3 px-4">Issue</th>
                      <th className="py-3 px-4">Approval</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Outcome Verification</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
                    {allActionPlans.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-gray-400">
                          No action plans created yet. Create one from any Experience Issue.
                        </td>
                      </tr>
                    ) : (
                      allActionPlans.map((ap: any) => (
                        <tr key={ap.id}>
                          <td className="py-3 px-4">
                            <div className="font-bold text-gray-900 dark:text-white">{ap.title}</div>
                            <div className="text-[11px] text-gray-500">{ap.issueAccountName}</div>
                            {Array.isArray(ap.milestones) && ap.milestones.length > 0 && (
                              <div className="text-[10px] text-indigo-600 mt-0.5">
                                Milestones: {ap.milestones.filter((m: any) => m.completed).length}/
                                {ap.milestones.length} completed
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono font-medium text-indigo-600">{ap.issueNumber}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                ap.approvalStatus === "APPROVED"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : ap.approvalStatus === "REJECTED"
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-amber-100 text-amber-700"
                              }`}
                            >
                              {ap.approvalStatus || "PENDING_APPROVAL"}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">
                              {ap.status}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            {ap.outcomeVerification ? (
                              <span className="text-[11px] font-semibold">
                                {ap.outcomeVerification.verdict} (delta: {ap.outcomeVerification.delta ?? "N/A"})
                              </span>
                            ) : (
                              <span className="text-[11px] text-gray-400">Pending verification</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                            {ap.approvalStatus !== "APPROVED" && (
                              <button
                                onClick={() =>
                                  api.customerExperience
                                    .approveActionPlan(ap.id, { approvalStatus: "APPROVED" })
                                    .then(() => {
                                      notify("success", "Action plan approved.");
                                      queryClient.invalidateQueries({ queryKey: ["customerExperience"] });
                                    })
                                    .catch((e) => notify("error", e?.message || "Approval requires ADMIN/OWNER role."))
                                }
                                className="px-2 py-1 text-xs rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                              >
                                Approve
                              </button>
                            )}
                            {ap.status !== "COMPLETED" && (
                              <button
                                onClick={() =>
                                  api.customerExperience
                                    .updateActionPlan(ap.id, {
                                      status: "COMPLETED",
                                      completionEvidence: { verifiedByOperator: true },
                                    })
                                    .then(() => {
                                      notify("success", "Action plan marked complete.");
                                      queryClient.invalidateQueries({ queryKey: ["customerExperience"] });
                                    })
                                }
                                className="px-2 py-1 text-xs rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                              >
                                Complete
                              </button>
                            )}
                            <button
                              onClick={() => setShowVerifyOutcomeModal(ap)}
                              className="px-2 py-1 text-xs rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                            >
                              Verify Outcome
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 7: ACCOUNT EXPERIENCE 360 */}
        {activeTab === "account360" && (
          <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-indigo-600" />
                  Account Experience 360 Deep-Dive
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Reads unified Customer 360 experience history, themes, issues, and corrective plans directly from Customer 360.
                </p>
              </div>
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="text-xs rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 w-full sm:w-64"
              >
                <option value="">Select Account...</option>
                {accounts.map((acc: any) => (
                  <option key={acc.id} value={acc.id}>{acc.name}</option>
                ))}
              </select>
            </div>

            {!selectedAccountId ? (
              <div className="py-16 text-center text-xs text-gray-400 border border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
                Select an account above to inspect its Customer 360 Experience Intelligence profile.
              </div>
            ) : (
              <div className="space-y-4 pt-2">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-700/30 border border-gray-200 dark:border-gray-700">
                    <div className="text-[11px] text-gray-400 uppercase font-semibold">Recent Feedback</div>
                    <div className="text-base font-bold mt-0.5">
                      {account360?.customerExperience?.recentFeedback?.length ?? 0}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-700/30 border border-gray-200 dark:border-gray-700">
                    <div className="text-[11px] text-gray-400 uppercase font-semibold">Open Experience Issues</div>
                    <div className="text-base font-bold mt-0.5">
                      {account360?.customerExperience?.openIssues?.length ?? 0}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-700/30 border border-gray-200 dark:border-gray-700">
                    <div className="text-[11px] text-gray-400 uppercase font-semibold">Outstanding Actions</div>
                    <div className="text-base font-bold mt-0.5">
                      {account360?.customerExperience?.outstandingActionPlans?.length ?? 0}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-700/30 border border-gray-200 dark:border-gray-700">
                    <div className="text-[11px] text-gray-400 uppercase font-semibold">Survey Participations</div>
                    <div className="text-base font-bold mt-0.5">
                      {account360?.customerExperience?.recentSurveys?.length ?? 0}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* MODAL 1: LOG FEEDBACK */}
        {showLogFeedbackModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-xl max-w-lg w-full p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-indigo-600" />
                  Log Customer Feedback
                </h3>
                <button onClick={() => setShowLogFeedbackModal(false)} className="text-gray-400">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Customer Account</label>
                  <select
                    value={feedbackForm.customerAccountId}
                    onChange={(e) => setFeedbackForm({ ...feedbackForm, customerAccountId: e.target.value })}
                    className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                  >
                    <option value="">Select Account...</option>
                    {accounts.map((acc: any) => (
                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Source</label>
                    <select
                      value={feedbackForm.source}
                      onChange={(e) => setFeedbackForm({ ...feedbackForm, source: e.target.value })}
                      className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                    >
                      {FEEDBACK_SOURCE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Category</label>
                    <select
                      value={feedbackForm.category}
                      onChange={(e) => setFeedbackForm({ ...feedbackForm, category: e.target.value })}
                      className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                    >
                      {FEEDBACK_CATEGORY_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Sentiment (Evidence-backed)</label>
                    <select
                      value={feedbackForm.sentiment}
                      onChange={(e) => setFeedbackForm({ ...feedbackForm, sentiment: e.target.value })}
                      className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                    >
                      <option value="">Unclassified (Do not assume)</option>
                      <option value="POSITIVE">Positive</option>
                      <option value="NEUTRAL">Neutral</option>
                      <option value="NEGATIVE">Negative</option>
                      <option value="MIXED">Mixed</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Rating (0 - 10)</label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={feedbackForm.rating}
                      onChange={(e) => setFeedbackForm({ ...feedbackForm, rating: Number(e.target.value) })}
                      className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Customer Feedback Text</label>
                  <textarea
                    rows={4}
                    value={feedbackForm.rawText}
                    onChange={(e) => setFeedbackForm({ ...feedbackForm, rawText: e.target.value })}
                    placeholder="Emails, phone numbers, card numbers, and secrets are automatically redacted..."
                    className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setShowLogFeedbackModal(false)}
                  className="px-3 py-2 text-xs rounded-xl border border-gray-300 dark:border-gray-600"
                >
                  Cancel
                </button>
                <button
                  onClick={() => createFeedbackMutation.mutate(feedbackForm)}
                  disabled={!feedbackForm.customerAccountId || !feedbackForm.rawText || createFeedbackMutation.isPending}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white disabled:opacity-50"
                >
                  Submit &amp; Redact PII
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL 2: NEW SURVEY */}
        {showNewSurveyModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-xl max-w-lg w-full p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <FileCheck className="w-5 h-5 text-indigo-600" />
                  Define Customer Survey Blueprint
                </h3>
                <button onClick={() => setShowNewSurveyModal(false)} className="text-gray-400">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Survey Name</label>
                  <input
                    type="text"
                    value={surveyForm.name}
                    onChange={(e) => setSurveyForm({ ...surveyForm, name: e.target.value })}
                    className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Slug</label>
                    <input
                      type="text"
                      value={surveyForm.slug}
                      onChange={(e) => setSurveyForm({ ...surveyForm, slug: e.target.value })}
                      className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Survey Metric Type</label>
                    <select
                      value={surveyForm.surveyType}
                      onChange={(e) => setSurveyForm({ ...surveyForm, surveyType: e.target.value })}
                      className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                    >
                      <option value="NPS">Net Promoter Score (NPS)</option>
                      <option value="CSAT">Customer Satisfaction (CSAT)</option>
                      <option value="CES">Customer Effort Score (CES)</option>
                      <option value="ONBOARDING">Onboarding</option>
                      <option value="POST_SUPPORT">Post Support</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Survey Display Title</label>
                  <input
                    type="text"
                    value={surveyForm.title}
                    onChange={(e) => setSurveyForm({ ...surveyForm, title: e.target.value })}
                    className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Questions Schema (JSON)</label>
                  <textarea
                    rows={5}
                    value={surveyForm.questionsJson}
                    onChange={(e) => setSurveyForm({ ...surveyForm, questionsJson: e.target.value })}
                    className="w-full font-mono rounded-xl border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setShowNewSurveyModal(false)}
                  className="px-3 py-2 text-xs rounded-xl border border-gray-300 dark:border-gray-600"
                >
                  Cancel
                </button>
                <button
                  onClick={() => createSurveyMutation.mutate(surveyForm)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-purple-600 text-white"
                >
                  Create Blueprint &amp; Publish V1
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL 2B: NEW IMMUTABLE SURVEY VERSION */}
        {showNewVersionModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-xl max-w-lg w-full p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">
                  Create Immutable Version ({showNewVersionModal.name})
                </h3>
                <button onClick={() => setShowNewVersionModal(null)} className="text-gray-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-xs">
                <input
                  type="text"
                  value={newVersionForm.title}
                  onChange={(e) => setNewVersionForm({ ...newVersionForm, title: e.target.value })}
                  placeholder="Version Title"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                />
                <textarea
                  rows={6}
                  value={newVersionForm.questionsJson}
                  onChange={(e) => setNewVersionForm({ ...newVersionForm, questionsJson: e.target.value })}
                  className="w-full font-mono rounded-xl border border-gray-300 px-3 py-2 text-xs"
                />
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={newVersionForm.publishImmediately}
                    onChange={(e) =>
                      setNewVersionForm({ ...newVersionForm, publishImmediately: e.target.checked })
                    }
                  />
                  Publish immediately
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => setShowNewVersionModal(null)} className="px-3 py-2 text-xs border rounded-xl">
                  Cancel
                </button>
                <button
                  onClick={() =>
                    createVersionMutation.mutate({ surveyId: showNewVersionModal.id, body: newVersionForm })
                  }
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white"
                >
                  Save New Version
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL 3: DELIVER SURVEY */}
        {showDeliverSurveyModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-xl max-w-lg w-full p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Send className="w-5 h-5 text-indigo-600" />
                  Deliver Governed Survey Invitation
                </h3>
                <button onClick={() => setShowDeliverSurveyModal(false)} className="text-gray-400">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Survey Template</label>
                  <select
                    value={deliveryForm.surveyDefinitionId}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, surveyDefinitionId: e.target.value })}
                    className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                  >
                    <option value="">Select Survey...</option>
                    {surveysList.map((s: any) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.surveyType})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Recipient Account</label>
                  <select
                    value={deliveryForm.customerAccountId}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, customerAccountId: e.target.value })}
                    className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                  >
                    <option value="">Select Account...</option>
                    {accounts.map((acc: any) => (
                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Recipient Email (Optional if contact linked)</label>
                  <input
                    type="email"
                    value={deliveryForm.recipientEmail}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, recipientEmail: e.target.value })}
                    placeholder="contact@enterprise.com"
                    className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setShowDeliverSurveyModal(false)}
                  className="px-3 py-2 text-xs rounded-xl border border-gray-300 dark:border-gray-600"
                >
                  Cancel
                </button>
                <button
                  onClick={() => deliverSurveyMutation.mutate(deliveryForm)}
                  disabled={!deliveryForm.surveyDefinitionId || !deliveryForm.customerAccountId}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white disabled:opacity-50"
                >
                  Validate Cooldown &amp; Deliver
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL 4: REPORT ISSUE */}
        {showNewIssueModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-xl max-w-lg w-full p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-600" />
                  Report Systemic Experience Issue
                </h3>
                <button onClick={() => setShowNewIssueModal(false)} className="text-gray-400">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Impacted Account</label>
                  <select
                    value={issueForm.customerAccountId}
                    onChange={(e) => setIssueForm({ ...issueForm, customerAccountId: e.target.value })}
                    className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                  >
                    <option value="">Global / Cross-Account</option>
                    {accounts.map((acc: any) => (
                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Issue Title</label>
                  <input
                    type="text"
                    value={issueForm.title}
                    onChange={(e) => setIssueForm({ ...issueForm, title: e.target.value })}
                    placeholder="e.g. OAuth token refresh intermittent failures"
                    className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Severity</label>
                    <select
                      value={issueForm.severity}
                      onChange={(e) => setIssueForm({ ...issueForm, severity: e.target.value })}
                      className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                    >
                      <option value="CRITICAL">Critical</option>
                      <option value="HIGH">High</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="LOW">Low</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Category</label>
                    <select
                      value={issueForm.category}
                      onChange={(e) => setIssueForm({ ...issueForm, category: e.target.value })}
                      className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                    >
                      {FEEDBACK_CATEGORY_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Description</label>
                  <textarea
                    rows={3}
                    value={issueForm.description}
                    onChange={(e) => setIssueForm({ ...issueForm, description: e.target.value })}
                    className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setShowNewIssueModal(false)}
                  className="px-3 py-2 text-xs rounded-xl border border-gray-300 dark:border-gray-600"
                >
                  Cancel
                </button>
                <button
                  onClick={() => createIssueMutation.mutate(issueForm)}
                  disabled={!issueForm.title || !issueForm.description}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-amber-600 text-white disabled:opacity-50"
                >
                  Create Issue
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL 5: NEW ACTION PLAN */}
        {showNewActionPlanModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-xl max-w-lg w-full p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-indigo-600" />
                  Create Closed-Loop Action Plan
                </h3>
                <button onClick={() => setShowNewActionPlanModal(null)} className="text-gray-400">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Action Plan Title</label>
                  <input
                    type="text"
                    value={actionPlanForm.title}
                    onChange={(e) => setActionPlanForm({ ...actionPlanForm, title: e.target.value })}
                    className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Description</label>
                  <textarea
                    rows={3}
                    value={actionPlanForm.description}
                    onChange={(e) => setActionPlanForm({ ...actionPlanForm, description: e.target.value })}
                    className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Initial Milestone (Optional)</label>
                  <input
                    type="text"
                    value={actionPlanForm.milestoneTitle}
                    onChange={(e) => setActionPlanForm({ ...actionPlanForm, milestoneTitle: e.target.value })}
                    placeholder="e.g. Deploy connector retry patch & verify with account"
                    className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Target Due Date</label>
                    <input
                      type="date"
                      value={actionPlanForm.dueDate}
                      onChange={(e) => setActionPlanForm({ ...actionPlanForm, dueDate: e.target.value })}
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Priority</label>
                    <select
                      value={actionPlanForm.priority}
                      onChange={(e) => setActionPlanForm({ ...actionPlanForm, priority: e.target.value })}
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                    >
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                      <option value="URGENT">Urgent</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setShowNewActionPlanModal(null)}
                  className="px-3 py-2 text-xs rounded-xl border border-gray-300"
                >
                  Cancel
                </button>
                <button
                  onClick={() =>
                    createActionPlanMutation.mutate({ issueId: showNewActionPlanModal, body: actionPlanForm })
                  }
                  disabled={!actionPlanForm.title || !actionPlanForm.description}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white disabled:opacity-50"
                >
                  Commit Action Plan
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL 6: RESOLVE FEEDBACK */}
        {showResolveFeedbackModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-xl max-w-lg w-full p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  Resolve Feedback with Evidence
                </h3>
                <button onClick={() => setShowResolveFeedbackModal(null)} className="text-gray-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-xs">
                <input
                  type="text"
                  value={resolveFeedbackForm.actionTaken}
                  onChange={(e) => setResolveFeedbackForm({ ...resolveFeedbackForm, actionTaken: e.target.value })}
                  placeholder="Action taken (e.g. Fixed OAuth token retry)"
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                />
                <textarea
                  rows={3}
                  value={resolveFeedbackForm.resolutionSummary}
                  onChange={(e) =>
                    setResolveFeedbackForm({ ...resolveFeedbackForm, resolutionSummary: e.target.value })
                  }
                  placeholder="Resolution summary & verification evidence..."
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setShowResolveFeedbackModal(null)}
                  className="px-3 py-2 text-xs border rounded-xl"
                >
                  Cancel
                </button>
                <button
                  onClick={() =>
                    resolveFeedbackMutation.mutate({
                      id: showResolveFeedbackModal.id,
                      body: resolveFeedbackForm,
                    })
                  }
                  disabled={!resolveFeedbackForm.resolutionSummary}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-600 text-white disabled:opacity-50"
                >
                  Confirm Resolution
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL 7: VERIFY ACTION OUTCOME */}
        {showVerifyOutcomeModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-xl max-w-lg w-full p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-indigo-600" />
                  Verify Corrective Action Outcome
                </h3>
                <button onClick={() => setShowVerifyOutcomeModal(null)} className="text-gray-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-xs">
                <p className="text-gray-500">
                  Compares equivalent pre-action and post-action metric windows and records sample-size limitations transparently.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={verifyOutcomeForm.metricType}
                    onChange={(e) => setVerifyOutcomeForm({ ...verifyOutcomeForm, metricType: e.target.value })}
                    className="rounded-xl border border-gray-300 px-3 py-2 text-xs"
                  >
                    <option value="NPS">NPS</option>
                    <option value="CSAT">CSAT</option>
                    <option value="CES">CES</option>
                  </select>
                  <input
                    type="number"
                    min={7}
                    max={90}
                    value={verifyOutcomeForm.windowDays}
                    onChange={(e) =>
                      setVerifyOutcomeForm({ ...verifyOutcomeForm, windowDays: Number(e.target.value) })
                    }
                    className="rounded-xl border border-gray-300 px-3 py-2 text-xs"
                  />
                </div>
                <textarea
                  rows={2}
                  value={verifyOutcomeForm.verificationNotes}
                  onChange={(e) => setVerifyOutcomeForm({ ...verifyOutcomeForm, verificationNotes: e.target.value })}
                  placeholder="Verification notes..."
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setShowVerifyOutcomeModal(null)}
                  className="px-3 py-2 text-xs border rounded-xl"
                >
                  Cancel
                </button>
                <button
                  onClick={() =>
                    verifyOutcomeMutation.mutate({ id: showVerifyOutcomeModal.id, body: verifyOutcomeForm })
                  }
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white"
                >
                  Run Pre/Post Verification
                </button>
              </div>
            </div>
          </div>
        )}

        {/* DRAWER: FEEDBACK DETAILS */}
        {selectedFeedbackDrawer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-xl max-w-xl w-full p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-indigo-600">
                    {selectedFeedbackDrawer.feedbackNumber}
                  </span>
                  <span className="px-2 py-0.5 text-[10px] rounded-full font-bold bg-blue-100 text-blue-700">
                    {selectedFeedbackDrawer.status}
                  </span>
                </div>
                <button onClick={() => setSelectedFeedbackDrawer(null)} className="text-gray-400">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="text-[11px] font-semibold text-gray-400 uppercase">Redacted Feedback Text</div>
                  <div className="mt-1 p-3 bg-gray-50 dark:bg-gray-700/40 rounded-xl">
                    {selectedFeedbackDrawer.redactedText || selectedFeedbackDrawer.rawText}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl border border-gray-100 dark:border-gray-700">
                    <span className="text-[10px] text-gray-400 uppercase font-semibold">Account</span>
                    <div className="font-bold mt-0.5">{selectedFeedbackDrawer.customerAccount?.name || "N/A"}</div>
                  </div>
                  <div className="p-3 rounded-xl border border-gray-100 dark:border-gray-700">
                    <span className="text-[10px] text-gray-400 uppercase font-semibold">Provenance</span>
                    <div className="font-bold mt-0.5">
                      {selectedFeedbackDrawer.source} ({selectedFeedbackDrawer.sourceSystem})
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-gray-700">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => {
                      updateFeedbackStatusMutation.mutate({
                        id: selectedFeedbackDrawer.id,
                        status: "REVIEW_REQUIRED",
                      });
                      setSelectedFeedbackDrawer(null);
                    }}
                    className="px-2.5 py-1.5 text-xs rounded-xl border hover:bg-gray-50"
                  >
                    Mark Review Required
                  </button>
                  <button
                    onClick={() => {
                      updateFeedbackStatusMutation.mutate({
                        id: selectedFeedbackDrawer.id,
                        status: "IN_PROGRESS",
                      });
                      setSelectedFeedbackDrawer(null);
                    }}
                    className="px-2.5 py-1.5 text-xs rounded-xl border hover:bg-gray-50"
                  >
                    Move In Progress
                  </button>
                </div>
                <button
                  onClick={() => setSelectedFeedbackDrawer(null)}
                  className="px-4 py-1.5 text-xs font-semibold rounded-xl bg-gray-900 text-white"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
