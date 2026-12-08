"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ShieldCheck,
  FileCode2,
  Activity,
  CheckSquare,
  AlertTriangle,
  ShieldAlert,
  Rocket,
  FileSpreadsheet,
} from "lucide-react";

const NAV_ITEMS = [
  { label: "Center Overview", href: "/governance", icon: ShieldCheck, exact: true },
  { label: "Policy Library", href: "/governance/policies", icon: FileCode2 },
  { label: "Evaluations", href: "/governance/evaluations", icon: Activity },
  { label: "Approval Center", href: "/governance/approvals", icon: CheckSquare },
  { label: "Exceptions", href: "/governance/exceptions", icon: AlertTriangle },
  { label: "Risk Explorer", href: "/governance/risks", icon: ShieldAlert },
  { label: "Deployment Readiness", href: "/governance/deployment-readiness", icon: Rocket },
  { label: "Reports & Evidence", href: "/governance/reports", icon: FileSpreadsheet },
];

export function GovernanceSubNav() {
  const pathname = usePathname();
  return (
    <div className="mb-6 flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xs">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              active
                ? "bg-[#6558E8] text-white shadow-2xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
