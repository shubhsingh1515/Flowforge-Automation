import { prisma } from "@flowforge/database";

interface CachedWorkspacePolicies {
  loadedAt: number;
  policies: any[];
}

const CACHE_TTL_MS = 30_000;
const workspacePolicyCache = new Map<string, CachedWorkspacePolicies>();

export const policyCacheService = {
  /**
   * Loads active published workspace policies + assignments strictly scoped to workspaceId.
   */
  async getActivePoliciesForWorkspace(workspaceId: string) {
    const existing = workspacePolicyCache.get(workspaceId);
    if (existing && Date.now() - existing.loadedAt < CACHE_TTL_MS) {
      return existing.policies;
    }

    const policies = await prisma.governancePolicy.findMany({
      where: {
        workspaceId,
        status: "ACTIVE",
        publishedVersionId: { not: null },
      },
      include: {
        versions: {
          where: { isPublished: true },
          orderBy: { versionNumber: "desc" },
          take: 1,
        },
        assignments: {
          where: {
            isActive: true,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
        },
      },
      orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
    });

    workspacePolicyCache.set(workspaceId, {
      loadedAt: Date.now(),
      policies,
    });
    return policies;
  },

  invalidateWorkspace(workspaceId: string) {
    workspacePolicyCache.delete(workspaceId);
  },

  clearAll() {
    workspacePolicyCache.clear();
  },
};
