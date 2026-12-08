"use client";

import React from "react";
import {
  APPROVED_POLICY_ATTRIBUTES,
  POLICY_OPERATORS,
  PolicyConditionGroup,
  PolicyConditionLeaf,
  PolicyRuleNode,
} from "@flowforge/shared";
import { Plus, Trash2 } from "lucide-react";

interface PolicyRuleBuilderProps {
  value: PolicyRuleNode;
  onChange: (next: PolicyRuleNode) => void;
  readOnly?: boolean;
}

export function PolicyRuleBuilder({ value, onChange, readOnly = false }: PolicyRuleBuilderProps) {
  const renderNode = (node: PolicyRuleNode, onUpdate: (n: PolicyRuleNode) => void, onRemove?: () => void, depth = 1) => {
    if (node.type === "CONDITION") {
      const leaf = node as PolicyConditionLeaf;
      const valueStr = Array.isArray(leaf.value) ? leaf.value.join(", ") : leaf.value !== undefined ? String(leaf.value) : "";

      const handleValChange = (raw: string) => {
        let parsed: any = raw;
        if (leaf.operator === "IN" || leaf.operator === "NOT_IN") {
          parsed = raw.split(",").map((s) => s.trim()).filter(Boolean);
        } else if (leaf.operator === "GREATER_THAN" || leaf.operator === "LESS_THAN") {
          const num = Number(raw);
          parsed = isNaN(num) ? 0 : num;
        } else if (raw === "true") {
          parsed = true;
        } else if (raw === "false") {
          parsed = false;
        }
        onUpdate({ ...leaf, value: parsed });
      };

      return (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
          <select
            disabled={readOnly}
            value={leaf.field}
            onChange={(e) => onUpdate({ ...leaf, field: e.target.value as any })}
            className="rounded-md border border-slate-300 px-2 py-1.5 font-mono text-xs bg-slate-50"
          >
            {APPROVED_POLICY_ATTRIBUTES.map((attr) => (
              <option key={attr} value={attr}>{attr}</option>
            ))}
          </select>

          <select
            disabled={readOnly}
            value={leaf.operator}
            onChange={(e) => onUpdate({ ...leaf, operator: e.target.value as any })}
            className="rounded-md border border-slate-300 px-2 py-1.5 font-semibold text-xs text-indigo-700 bg-indigo-50/60"
          >
            {POLICY_OPERATORS.map((op) => (
              <option key={op} value={op}>{op}</option>
            ))}
          </select>

          {leaf.operator !== "EXISTS" && (
            <input
              disabled={readOnly}
              value={valueStr}
              onChange={(e) => handleValChange(e.target.value)}
              placeholder={
                leaf.operator === "IN" || leaf.operator === "NOT_IN"
                  ? "comma, separated, values"
                  : leaf.operator === "GREATER_THAN" || leaf.operator === "LESS_THAN"
                  ? "numeric threshold"
                  : "value (e.g. RESTRICTED, true)"
              }
              className="flex-1 min-w-[160px] rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          )}

          {!readOnly && onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="rounded p-1 text-red-500 hover:bg-red-50"
              title="Remove condition"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      );
    }

    const group = node as PolicyConditionGroup;
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase text-slate-500">Logic Group</span>
            <select
              disabled={readOnly}
              value={group.type}
              onChange={(e) => {
                const nextType = e.target.value as "AND" | "OR" | "NOT";
                const nextChildren = nextType === "NOT" ? [group.children[0]] : group.children;
                onUpdate({ type: nextType, children: nextChildren });
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800"
            >
              <option value="AND">ALL match (AND)</option>
              <option value="OR">ANY matches (OR)</option>
              <option value="NOT">NEGATE (NOT)</option>
            </select>
          </div>

          {!readOnly && (
            <div className="flex items-center gap-1.5">
              {group.type !== "NOT" && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      ...group,
                      children: [
                        ...group.children,
                        { type: "CONDITION", field: "riskLevel", operator: "EQUALS", value: "CRITICAL" },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3 w-3" /> Condition
                </button>
              )}
              {group.type !== "NOT" && depth < 4 && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      ...group,
                      children: [
                        ...group.children,
                        {
                          type: "OR",
                          children: [{ type: "CONDITION", field: "environmentType", operator: "EQUALS", value: "PRODUCTION" }],
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3 w-3" /> Nested Group
                </button>
              )}
              {onRemove && (
                <button
                  type="button"
                  onClick={onRemove}
                  className="rounded p-1 text-red-500 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2 pl-2 border-l-2 border-indigo-200">
          {group.children.map((child, idx) => (
            <div key={idx}>
              {renderNode(
                child,
                (updatedChild) => {
                  const copy = [...group.children];
                  copy[idx] = updatedChild;
                  onUpdate({ ...group, children: copy });
                },
                group.children.length > 1
                  ? () => {
                      const copy = group.children.filter((_, i) => i !== idx);
                      onUpdate({ ...group, children: copy });
                    }
                  : undefined,
                depth + 1
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  return <div className="space-y-2">{renderNode(value, onChange)}</div>;
}
