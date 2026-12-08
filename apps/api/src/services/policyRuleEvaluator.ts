import {
  PolicyConditionLeaf,
  PolicyRuleNode,
  validatePolicyRuleAst,
} from "@flowforge/shared";

export interface AstEvaluationResult {
  matched: boolean;
  matchedClauses: string[];
}

function evaluateLeaf(leaf: PolicyConditionLeaf, ctx: Record<string, any>): boolean {
  const actual = ctx[leaf.field];
  const expected = leaf.value;

  switch (leaf.operator) {
    case "EXISTS":
      if (actual === undefined || actual === null || actual === "") return false;
      if (Array.isArray(actual)) return actual.length > 0;
      return true;

    case "EQUALS":
      if (Array.isArray(actual)) {
        return actual.includes(expected as any);
      }
      return actual === expected;

    case "NOT_EQUALS":
      if (Array.isArray(actual)) {
        return !actual.includes(expected as any);
      }
      return actual !== expected;

    case "IN":
      if (!Array.isArray(expected)) return false;
      if (Array.isArray(actual)) {
        return actual.some((item) => expected.includes(item));
      }
      return expected.includes(actual);

    case "NOT_IN":
      if (!Array.isArray(expected)) return true;
      if (Array.isArray(actual)) {
        return !actual.some((item) => expected.includes(item));
      }
      return !expected.includes(actual);

    case "GREATER_THAN":
      return typeof actual === "number" && typeof expected === "number" && actual > expected;

    case "LESS_THAN":
      return typeof actual === "number" && typeof expected === "number" && actual < expected;

    case "MATCHES": {
      if (typeof expected !== "string") return false;
      const rx = new RegExp(expected, "i");
      if (Array.isArray(actual)) {
        return actual.some((item) => rx.test(String(item)));
      }
      if (actual === undefined || actual === null) return false;
      return rx.test(String(actual));
    }

    default:
      return false;
  }
}

export function evaluatePolicyRuleAst(
  ruleAst: PolicyRuleNode,
  context: Record<string, any>
): AstEvaluationResult {
  const validation = validatePolicyRuleAst(ruleAst);
  if (!validation.valid) {
    throw Object.assign(
      new Error(`Invalid policy rule AST: ${validation.errors.join("; ")}`),
      { statusCode: 400, code: "INVALID_POLICY_AST" }
    );
  }

  const matchedClauses: string[] = [];

  function walk(node: PolicyRuleNode): boolean {
    if (node.type === "CONDITION") {
      const ok = evaluateLeaf(node, context);
      if (ok) {
        matchedClauses.push(`${node.field} ${node.operator} ${JSON.stringify(node.value ?? "")}`);
      }
      return ok;
    }
    if (node.type === "NOT") {
      return !walk(node.children[0]);
    }
    if (node.type === "AND") {
      for (const child of node.children) {
        if (!walk(child)) return false;
      }
      return true;
    }
    if (node.type === "OR") {
      for (const child of node.children) {
        if (walk(child)) return true;
      }
      return false;
    }
    return false;
  }

  const matched = walk(ruleAst);
  return { matched, matchedClauses };
}
