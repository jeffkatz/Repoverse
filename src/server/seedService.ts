import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { repositories } from '../db/schema.ts';
import { SEED_REPOSITORIES } from '../data/seedRepos.ts';

let seedPromise: Promise<void> | null = null;
let seededChecked = false;

export async function ensureRepositoriesSeeded(): Promise<void> {
  if (seededChecked) return;
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const countRes = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(repositories);
      const existingCount = countRes[0]?.count ?? 0;

      if (existingCount < SEED_REPOSITORIES.length) {
        for (let i = 0; i < SEED_REPOSITORIES.length; i += 30) {
          const batch = SEED_REPOSITORIES.slice(i, i + 30);
          await db
            .insert(repositories)
            .values(
              batch.map((r) => ({
                githubId: r.githubId,
                owner: r.owner,
                name: r.name,
                fullName: r.fullName,
                repoUrl: r.repoUrl,
                homepageUrl: r.homepageUrl ?? null,
                description: r.description,
                primaryCategory: r.primaryCategory,
                categories: r.categories,
                topics: r.topics,
                capabilities: r.capabilities,
                primaryLanguage: r.primaryLanguage,
                languages: r.languages ?? {},
                licenseName: r.licenseName,
                spdxId: r.spdxId,
                licenseStatus: r.licenseStatus,
                stars: r.stars,
                forks: r.forks,
                openIssues: r.openIssues,
                defaultBranch: r.defaultBranch,
                archived: r.archived,
                readmeAvailable: r.readmeAvailable,
                selfHostable: r.selfHostable,
                commercialFriendly: r.commercialFriendly,
                maturity: r.maturity,
                discoveryModes: r.discoveryModes,
                featured: r.featured,
                editorialSummary: r.editorialSummary,
                whyInteresting: r.whyInteresting,
                potentialApplications: r.potentialApplications,
                limitations: r.limitations,
                repoDna: r.repoDna,
                connections: r.connections,
                repoCreatedAt: r.repoCreatedAt,
                lastUpdatedAt: r.lastUpdatedAt,
                dataSource: r.dataSource,
              }))
            )
            .onConflictDoNothing({ target: repositories.fullName });
        }
      }

      // Sync seed license commercialFriendly & fixed connections once on boot for curated_seed rows
      const seedMap = new Map(SEED_REPOSITORIES.map((r) => [r.fullName, r]));
      const dbRows = await db
        .select({
          id: repositories.id,
          fullName: repositories.fullName,
          commercialFriendly: repositories.commercialFriendly,
          dataSource: repositories.dataSource,
          connections: repositories.connections,
        })
        .from(repositories);

      for (const row of dbRows) {
        if (row.dataSource !== 'curated_seed') continue;
        const seed = seedMap.get(row.fullName);
        if (!seed) continue;
        const connChanged = JSON.stringify(row.connections ?? []) !== JSON.stringify(seed.connections ?? []);
        if (row.commercialFriendly !== seed.commercialFriendly || connChanged) {
          await db
            .update(repositories)
            .set({
              commercialFriendly: seed.commercialFriendly,
              connections: seed.connections,
              repoDna: seed.repoDna,
            })
            .where(eq(repositories.id, row.id));
        }
      }

      seededChecked = true;
    } catch (error) {
      console.error('Repository seeding failed:', error);
      throw new Error('Failed to initialize repository library.', { cause: error });
    } finally {
      seedPromise = null;
    }
  })();

  return seedPromise;
}
