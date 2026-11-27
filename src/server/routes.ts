import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { like } from 'drizzle-orm';
import crypto from 'crypto';
import {
  activityLogs,
  collectionItems,
  collections,
  comparisons,
  followedRepos,
  githubCache,
  remixes,
  repositories,
  researchNotes,
  users,
  workspaceComments,
} from '../db/schema.ts';
import { ALL_45_CATEGORIES } from '../data/categories.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { ensureRepositoriesSeeded } from './seedService.ts';
import {
  fetchContentsFromGitHub,
  fetchContributorsFromGitHub,
  fetchReadmeFromGitHub,
  fetchReleasesFromGitHub,
  getGitHubStatus,
  searchGitHubLive,
  syncRepositoryFromGitHub,
} from './githubService.ts';
import {
  analyzePairCompatibility,
  computeRepoRelationships,
  parseNaturalLanguageQuery,
} from './searchService.ts';
import {
  analyzeProjectOpportunity,
  buildDeterministicRemixSpec,
  generateRemixWithGemini,
  generateRepoIntelligenceWithGemini,
  isGeminiConfigured,
} from './aiService.ts';
import { normalizeRemixVariation, normalizeResearchStatus } from '../utils/licenseUtils.ts';
import {
  CURRENT_ANALYSIS_VERSION,
  assessProjectFeasibility,
  buildOpenSourceRadarSignals,
  buildTechnologyGenome,
  compareRepositoryGenomes,
  computeContentFingerprint,
  extractRepositoryIntelligence,
  hydrateRepositoryWithIntelligence,
} from './intelligenceService.ts';
import type {
  RelationshipDimension,
  RepositoryRecord,
} from '../types/repoverse.ts';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    geminiConfigured: isGeminiConfigured(),
    github: getGitHubStatus(),
  });
});

apiRouter.get('/categories', async (_req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const allRepos = await db.select().from(repositories);
    const counts = new Map<string, number>();
    for (const r of allRepos) {
      for (const c of r.categories ?? []) {
        counts.set(c, (counts.get(c) ?? 0) + 1);
      }
    }
    const categories = ALL_45_CATEGORIES.map((cat) => ({
      ...cat,
      count: counts.get(cat.name) ?? 0,
    }));
    res.json({ categories, totalRepositories: allRepos.length });
  } catch (err: any) {
    console.error('GET /api/categories failed:', err);
    res.status(500).json({ error: 'Failed to load category taxonomy.' });
  }
});

apiRouter.get('/repositories', async (req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const allRows = (await db.select().from(repositories)) as unknown as RepositoryRecord[];

    const q = String(req.query.q ?? '').trim();
    const parseNl = req.query.nl !== 'false';
    const parsedNl = q && parseNl ? parseNaturalLanguageQuery(q) : null;

    const category = String(req.query.category ?? '').trim();
    const language = String(req.query.language ?? '').trim() || parsedNl?.language || '';
    const license = String(req.query.license ?? '').trim() || parsedNl?.license || '';
    const capability = String(req.query.capability ?? '').trim();
    const mode = String(req.query.mode ?? '').trim() || parsedNl?.discoveryMode || '';
    const maturity = String(req.query.maturity ?? '').trim();
    const selfHostableParam = req.query.selfHostable;
    const commercialParam = req.query.commercialFriendly;
    const archivedParam = req.query.archived;
    const featuredParam = req.query.featured;
    const minStars = req.query.minStars ? Number(req.query.minStars) : parsedNl?.minStars;
    const maxStars = req.query.maxStars ? Number(req.query.maxStars) : parsedNl?.maxStars;
    const sort = String(req.query.sort ?? 'relevance');
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(500, Math.max(1, Number(req.query.limit ?? 24)));

    const selfHostable =
      selfHostableParam === 'true'
        ? true
        : selfHostableParam === 'false'
        ? false
        : parsedNl?.selfHostable;

    const commercialFriendly =
      commercialParam === 'true'
        ? true
        : commercialParam === 'false'
        ? false
        : parsedNl?.commercialFriendly;

    const nlCategories = !category && parsedNl?.categories.length ? parsedNl.categories : [];
    const nlCapabilities = !capability && parsedNl?.capabilities.length ? parsedNl.capabilities : [];

    // Load cached README text when query is active so README search works where cached
    const cachedReadmeMap = new Map<string, string>();
    if (q) {
      const readmeRows = await db
        .select({ cacheKey: githubCache.cacheKey, payload: githubCache.payload })
        .from(githubCache)
        .where(like(githubCache.cacheKey, 'readme:%'));
      for (const r of readmeRows) {
        const repoKey = r.cacheKey.replace(/^readme:/, '').toLowerCase();
        const text = typeof (r.payload as any)?.content === 'string' ? (r.payload as any).content.toLowerCase() : '';
        if (text) cachedReadmeMap.set(repoKey, text);
      }
    }

    const filtered = allRows
      .map((repo) => {
        if (category && !repo.categories.some((c) => c.toLowerCase() === category.toLowerCase())) {
          return null;
        }
        if (
          nlCategories.length > 0 &&
          !nlCategories.some((nc) => repo.categories.some((c) => c.toLowerCase() === nc.toLowerCase()))
        ) {
          return null;
        }
        if (language && (repo.primaryLanguage || '').toLowerCase() !== language.toLowerCase()) {
          return null;
        }
        if (license) {
          const licStr = `${repo.spdxId ?? ''} ${repo.licenseName ?? ''}`.toLowerCase();
          if (!licStr.includes(license.toLowerCase())) return null;
        }
        if (capability) {
          const hasCap =
            repo.capabilities.some((c) => c.toLowerCase().includes(capability.toLowerCase())) ||
            repo.topics.some((t) => t.toLowerCase().includes(capability.toLowerCase()));
          if (!hasCap) return null;
        }
        if (nlCapabilities.length > 0) {
          const hasAnyCap = nlCapabilities.some(
            (nc) =>
              repo.capabilities.some((c) => c.toLowerCase().includes(nc)) ||
              repo.description.toLowerCase().includes(nc.replace('-', ' ')) ||
              repo.editorialSummary.toLowerCase().includes(nc.replace('-', ' '))
          );
          if (!hasAnyCap && nlCategories.length === 0) return null;
        }
        if (mode && mode !== 'random') {
          if (mode === 'hidden-gems') {
            const isGem = repo.discoveryModes.includes('hidden-gems') || repo.stars < 5000;
            if (!isGem) return null;
          } else if (mode === 'recently-updated') {
            // Sorted by lastUpdatedAt below
          } else if (!repo.discoveryModes.includes(mode as any)) {
            return null;
          }
        }
        if (maturity && repo.maturity !== maturity) return null;
        if (selfHostable !== undefined && repo.selfHostable !== selfHostable) return null;
        if (commercialFriendly !== undefined && repo.commercialFriendly !== commercialFriendly) return null;
        if (archivedParam === 'true' && !repo.archived) return null;
        if (archivedParam === 'false' && repo.archived) return null;
        if (featuredParam === 'true' && !repo.featured) return null;
        if (minStars !== undefined && !Number.isNaN(minStars) && repo.stars < minStars) return null;
        if (maxStars !== undefined && !Number.isNaN(maxStars) && repo.stars > maxStars) return null;

        let score = repo.featured ? 5 : 0;
        if (q) {
          const tokens = parsedNl?.keywords.length ? parsedNl.keywords : q.toLowerCase().split(/\s+/).filter(Boolean);
          const hay = `${repo.fullName} ${repo.description} ${repo.editorialSummary} ${repo.whyInteresting} ${repo.categories.join(' ')} ${repo.capabilities.join(' ')} ${repo.topics.join(' ')} ${repo.primaryLanguage ?? ''}`.toLowerCase();
          const readmeText = cachedReadmeMap.get(repo.fullName.toLowerCase()) || '';

          if (repo.fullName.toLowerCase().includes(q.toLowerCase())) score += 40;
          if (repo.name.toLowerCase() === q.toLowerCase()) score += 50;
          let matched = 0;
          for (const t of tokens) {
            if (hay.includes(t)) {
              matched += 1;
              score += 10;
            } else if (readmeText.includes(t)) {
              matched += 1;
              score += 5;
            }
          }
          if (tokens.length > 0 && matched === 0 && !parsedNl?.appliedRules.length) {
            return null;
          }
        }
        return { repo, score };
      })
      .filter((item): item is { repo: RepositoryRecord; score: number } => item !== null);

    filtered.sort((a, b) => {
      if (mode === 'recently-updated' && sort === 'relevance') {
        return (b.repo.lastUpdatedAt || '').localeCompare(a.repo.lastUpdatedAt || '');
      }
      if (sort === 'stars') return b.repo.stars - a.repo.stars;
      if (sort === 'updated') return (b.repo.lastUpdatedAt || '').localeCompare(a.repo.lastUpdatedAt || '');
      if (sort === 'added') return (b.repo.id ?? 0) - (a.repo.id ?? 0);
      if (sort === 'alpha') return a.repo.fullName.localeCompare(b.repo.fullName);
      if (b.score !== a.score) return b.score - a.score;
      return b.repo.stars - a.repo.stars;
    });

    const total = filtered.length;
    const start = (page - 1) * limit;
    const items = filtered.slice(start, start + limit).map((x) => x.repo);

    res.json({
      items,
      total,
      page,
      limit,
      cachedReadmeCount: cachedReadmeMap.size,
      parsedFilters: parsedNl,
    });
  } catch (err) {
    console.error('GET /api/repositories failed:', err);
    res.status(500).json({ error: 'Failed to search repositories.' });
  }
});

apiRouter.get('/repositories/random', async (req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const category = String(req.query.category ?? '').trim();
    const excludeRaw = String(req.query.exclude ?? '').trim();
    const excluded = new Set(
      excludeRaw
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );

    const allRows = (await db.select().from(repositories)) as unknown as RepositoryRecord[];
    let pool = allRows.filter((r) => !excluded.has(r.fullName.toLowerCase()));
    if (category) {
      pool = pool.filter((r) => r.categories.some((c) => c.toLowerCase() === category.toLowerCase()));
    }
    if (pool.length === 0) {
      pool = category
        ? allRows.filter((r) => r.categories.some((c) => c.toLowerCase() === category.toLowerCase()))
        : allRows;
    }
    if (pool.length === 0) {
      return res.status(404).json({ error: 'No matching repositories found for roulette.' });
    }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    res.json({ repository: pick, remainingPoolSize: pool.length });
  } catch (err) {
    console.error('GET /api/repositories/random failed:', err);
    res.status(500).json({ error: 'Failed to draw random repository.' });
  }
});

apiRouter.get('/repositories/by-name/:owner/:name', async (req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const target = `${req.params.owner}/${req.params.name}`;
    const allRows = (await db.select().from(repositories)) as unknown as RepositoryRecord[];
    const repo = allRows.find((r) => r.fullName.toLowerCase() === target.toLowerCase());
    if (!repo) {
      return res.status(404).json({ error: 'Repository not found in library.' });
    }

    // Resolve Rabbit-Hole connections + dynamic same-category alternatives
    const directRefs = repo.connections
      .map((conn) => ({
        ...conn,
        repo: allRows.find((r) => r.fullName.toLowerCase() === conn.targetFullName.toLowerCase()) ?? null,
      }))
      .filter((c) => c.repo !== null);

    const reverseRefs = allRows
      .filter(
        (other) =>
          other.fullName !== repo.fullName &&
          !directRefs.some((d) => d.targetFullName.toLowerCase() === other.fullName.toLowerCase()) &&
          other.connections.some((c) => c.targetFullName.toLowerCase() === repo.fullName.toLowerCase())
      )
      .map((other) => {
        const edge = other.connections.find((c) => c.targetFullName.toLowerCase() === repo.fullName.toLowerCase())!;
        return {
          targetFullName: other.fullName,
          type: edge.type,
          reason: edge.reason,
          repo: other,
        };
      });

    const relatedByCategory = allRows
      .filter(
        (other) =>
          other.fullName !== repo.fullName &&
          !directRefs.some((d) => d.targetFullName.toLowerCase() === other.fullName.toLowerCase()) &&
          !reverseRefs.some((r) => r.targetFullName.toLowerCase() === other.fullName.toLowerCase()) &&
          other.categories.some((c) => repo.categories.includes(c))
      )
      .slice(0, 6)
      .map((other) => ({
        targetFullName: other.fullName,
        type: other.primaryCategory === repo.primaryCategory ? ('similar' as const) : ('related_problem' as const),
        reason: `Shares ${other.categories.find((c) => repo.categories.includes(c)) ?? repo.primaryCategory} domain focus.`,
        repo: other,
      }));

    res.json({
      repository: hydrateRepositoryWithIntelligence(repo),
      rabbitHole: [...directRefs, ...reverseRefs, ...relatedByCategory].slice(0, 10),
    });
  } catch (err) {
    console.error('GET /api/repositories/by-name failed:', err);
    res.status(500).json({ error: 'Failed to load repository details.' });
  }
});

apiRouter.post('/repositories/analyze/:owner/:name', async (req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const target = `${req.params.owner}/${req.params.name}`;
    const force = Boolean(req.body?.force);
    const rows = (await db.select().from(repositories)) as unknown as RepositoryRecord[];
    const repo = rows.find((r) => r.fullName.toLowerCase() === target.toLowerCase());
    if (!repo) {
      return res.status(404).json({ error: 'Repository not found.' });
    }

    // Check cached README if available without forcing external GitHub fetch
    const cacheKey = `readme:${repo.owner.toLowerCase()}/${repo.name.toLowerCase()}`;
    const cachedReadmeRows = await db
      .select()
      .from(githubCache)
      .where(eq(githubCache.cacheKey, cacheKey))
      .limit(1);
    const readmeText =
      typeof (cachedReadmeRows[0]?.payload as any)?.content === 'string'
        ? (cachedReadmeRows[0].payload as any).content
        : '';

    const nextFingerprint = computeContentFingerprint(repo, readmeText);
    if (
      !force &&
      repo.intelligence &&
      repo.technologyGenome &&
      repo.analysisVersion === CURRENT_ANALYSIS_VERSION &&
      repo.contentFingerprint === nextFingerprint
    ) {
      return res.json({
        repository: repo,
        reanalyzed: false,
        reason: 'Content fingerprint unchanged; returning cached intelligence.',
      });
    }

    const intelligence = extractRepositoryIntelligence(repo, readmeText);
    const technologyGenome = buildTechnologyGenome(repo, intelligence);

    const [updated] = await db
      .update(repositories)
      .set({
        intelligence,
        technologyGenome,
        analysisVersion: CURRENT_ANALYSIS_VERSION,
        contentFingerprint: nextFingerprint,
      })
      .where(eq(repositories.id, repo.id!))
      .returning();

    res.json({
      repository: updated,
      reanalyzed: true,
    });
  } catch (err) {
    console.error('POST /api/repositories/analyze failed:', err);
    res.status(500).json({ error: 'Failed to analyze repository intelligence.' });
  }
});

apiRouter.post('/repositories/compare-genomes', async (req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const fullNames: string[] = Array.isArray(req.body?.repoFullNames)
      ? req.body.repoFullNames.map(String).slice(0, 4)
      : [];
    if (fullNames.length < 2) {
      return res.json({ insight: null, repositories: [] });
    }
    const rows = (await db
      .select()
      .from(repositories)
      .where(inArray(repositories.fullName, fullNames))) as unknown as RepositoryRecord[];
    const hydrated = rows.map(hydrateRepositoryWithIntelligence);
    const insight = compareRepositoryGenomes(hydrated);
    res.json({ insight, repositories: hydrated });
  } catch (err) {
    console.error('POST /api/repositories/compare-genomes failed:', err);
    res.status(500).json({ error: 'Failed to compare repository genomes.' });
  }
});

apiRouter.get('/radar/signals', async (_req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const allRows = (await db.select().from(repositories)) as unknown as RepositoryRecord[];
    const signals = buildOpenSourceRadarSignals(allRows);
    res.json({ signals, totalIndexed: allRows.length });
  } catch (err) {
    console.error('GET /api/radar/signals failed:', err);
    res.status(500).json({ error: 'Failed to compute Open Source Radar signals.' });
  }
});

apiRouter.get('/repositories/relationships/:owner/:name', async (req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const target = `${req.params.owner}/${req.params.name}`;
    const dimension = String(req.query.dimension ?? 'all') as RelationshipDimension;
    const allRows = (await db.select().from(repositories)) as unknown as RepositoryRecord[];
    const repo = allRows.find((r) => r.fullName.toLowerCase() === target.toLowerCase());
    if (!repo) {
      return res.status(404).json({ error: 'Repository not found.' });
    }
    const relationships = computeRepoRelationships(repo, allRows, dimension);
    res.json({ repository: hydrateRepositoryWithIntelligence(repo), relationships });
  } catch (err) {
    console.error('GET /api/repositories/relationships failed:', err);
    res.status(500).json({ error: 'Failed to compute repository relationships.' });
  }
});

// --- GitHub REST API Proxy Routes ---
apiRouter.get('/github/status', (_req, res) => {
  res.json(getGitHubStatus());
});

apiRouter.get('/github/search', async (req, res) => {
  try {
    const q = String(req.query.q ?? '').trim();
    const page = Math.max(1, Number(req.query.page ?? 1));
    if (!q) return res.json({ items: [], totalCount: 0 });
    const data = await searchGitHubLive(q, page);
    res.json(data);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'GitHub search unavailable.' });
  }
});

apiRouter.post('/github/sync', async (req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const fullName = String(req.body?.fullName ?? '').trim();
    const forceRefresh = Boolean(req.body?.forceRefresh);
    const categoryHint = String(req.body?.categoryHint ?? 'Experimental Projects').trim();
    if (!fullName) {
      return res.status(400).json({ error: 'fullName (owner/repo) is required.' });
    }
    const result = await syncRepositoryFromGitHub(fullName, forceRefresh, categoryHint);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to sync repository from GitHub.' });
  }
});

apiRouter.get('/github/readme/:owner/:name', async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === 'true';
    const data = await fetchReadmeFromGitHub(`${req.params.owner}/${req.params.name}`, forceRefresh);
    res.json(data);
  } catch (err: any) {
    res.status(404).json({ error: err?.message || 'README unavailable from GitHub.' });
  }
});

apiRouter.get('/github/contents/:owner/:name', async (req, res) => {
  try {
    const subPath = String(req.query.path ?? '');
    const forceRefresh = req.query.refresh === 'true';
    const data = await fetchContentsFromGitHub(`${req.params.owner}/${req.params.name}`, subPath, forceRefresh);
    res.json(data);
  } catch (err: any) {
    res.status(404).json({ error: err?.message || 'Repository contents unavailable.' });
  }
});

apiRouter.get('/github/releases/:owner/:name', async (req, res) => {
  try {
    const data = await fetchReleasesFromGitHub(`${req.params.owner}/${req.params.name}`);
    res.json(data);
  } catch (err: any) {
    res.status(404).json({ error: err?.message || 'Releases unavailable.' });
  }
});

apiRouter.get('/github/contributors/:owner/:name', async (req, res) => {
  try {
    const data = await fetchContributorsFromGitHub(`${req.params.owner}/${req.params.name}`);
    res.json(data);
  } catch (err: any) {
    res.status(404).json({ error: err?.message || 'Contributors unavailable.' });
  }
});

// --- Intelligence & Remix Lab Routes ---
apiRouter.post('/ai/explain-repo', async (req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const fullName = String(req.body?.fullName ?? '').trim();
    const readmeSnippet = typeof req.body?.readmeSnippet === 'string' ? req.body.readmeSnippet : '';
    const useAi = req.body?.useAi !== false;

    const rows = (await db
      .select()
      .from(repositories)
      .where(eq(repositories.fullName, fullName))
      .limit(1)) as unknown as RepositoryRecord[];

    const repo = rows[0];
    if (!repo) return res.status(404).json({ error: 'Repository not found.' });

    if (!useAi) {
      return res.json({
        whatItDoes: repo.editorialSummary,
        problemSolved: repo.whyInteresting,
        howItWorks: `${repo.repoDna.architectureType}. Primary stack: ${repo.repoDna.techStack.join(', ')}.`,
        whoBenefits: `Teams working in ${repo.categories.join(', ')}.`,
        commercialApplications: repo.potentialApplications,
        source: 'deterministic',
      });
    }

    const result = await generateRepoIntelligenceWithGemini(repo, readmeSnippet);
    res.json(result);
  } catch (err) {
    console.error('POST /api/ai/explain-repo failed:', err);
    res.status(500).json({ error: 'Failed to analyze repository.' });
  }
});

apiRouter.post('/ai/compatibility', async (req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const fullNames: string[] = Array.isArray(req.body?.repoFullNames)
      ? req.body.repoFullNames.map(String).slice(0, 8)
      : [];
    if (fullNames.length < 2) {
      return res.json({ pairs: [] });
    }
    const rows = (await db
      .select()
      .from(repositories)
      .where(inArray(repositories.fullName, fullNames))) as unknown as RepositoryRecord[];

    const pairs = [];
    for (let i = 0; i < rows.length; i++) {
      for (let j = i + 1; j < rows.length; j++) {
        pairs.push(analyzePairCompatibility(rows[i], rows[j]));
      }
    }
    res.json({ pairs });
  } catch (err) {
    console.error('POST /api/ai/compatibility failed:', err);
    res.status(500).json({ error: 'Failed to analyze integration compatibility.' });
  }
});

apiRouter.post('/ai/remix', async (req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const fullNames: string[] = Array.isArray(req.body?.repoFullNames)
      ? req.body.repoFullNames.map(String).slice(0, 8)
      : [];
    const variation = normalizeRemixVariation(req.body?.variation);
    const customRequirements = String(req.body?.customRequirements ?? '').slice(0, 2000);
    const useAi = req.body?.useAi !== false;

    if (fullNames.length < 2) {
      return res.status(400).json({ error: 'Select at least two repositories to generate a Remix blueprint.' });
    }

    const rows = (await db
      .select()
      .from(repositories)
      .where(inArray(repositories.fullName, fullNames))) as unknown as RepositoryRecord[];

    if (rows.length < 2) {
      return res.status(400).json({ error: 'Could not locate at least two selected repositories in library.' });
    }

    const spec = useAi
      ? await generateRemixWithGemini(rows, variation, customRequirements)
      : buildDeterministicRemixSpec(rows, variation, customRequirements);

    res.json({ specification: spec });
  } catch (err) {
    console.error('POST /api/ai/remix failed:', err);
    res.status(500).json({ error: 'Failed to synthesize Remix specification.' });
  }
});

apiRouter.post('/ai/opportunity-radar', async (req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const input = req.body?.input || {};
    const useAi = req.body?.useAi !== false;
    const allRows = (await db.select().from(repositories)) as unknown as RepositoryRecord[];

    const normalizedInput = {
      problem: String(input.problem ?? '').slice(0, 1000),
      domain: String(input.domain ?? input.industry ?? '').slice(0, 200),
      preferredTech: String(input.preferredTech ?? '').slice(0, 200),
      constraints: String(input.constraints ?? input.hardware ?? '').slice(0, 300),
      deploymentTarget: (input.deploymentTarget || 'local_first') as
        | 'local_first'
        | 'self_hosted'
        | 'cloud'
        | 'any',
    };

    if (!useAi) {
      const opportunities = await analyzeProjectOpportunity(normalizedInput, allRows.slice(0, 80));
      return res.json({
        opportunities: opportunities.map((o) => ({ ...o, generatedBy: 'deterministic' })),
      });
    }

    const opportunities = await analyzeProjectOpportunity(normalizedInput, allRows);
    res.json({ opportunities });
  } catch (err) {
    console.error('POST /api/ai/opportunity-radar failed:', err);
    res.status(500).json({ error: 'Failed to analyze project opportunities.' });
  }
});

apiRouter.post('/ai/feasibility', async (req, res) => {
  try {
    await ensureRepositoriesSeeded();
    const fullNames: string[] = Array.isArray(req.body?.repoFullNames)
      ? req.body.repoFullNames.map(String).slice(0, 8)
      : [];
    const goal = String(req.body?.goal ?? '').slice(0, 1500);
    const constraints = String(req.body?.constraints ?? '').slice(0, 1500);
    const existingOverrides = Array.isArray(req.body?.manualOverrides) ? req.body.manualOverrides : [];

    if (fullNames.length < 2) {
      return res.status(400).json({ error: 'Select at least two repositories to run a feasibility assessment.' });
    }

    const rows = (await db
      .select()
      .from(repositories)
      .where(inArray(repositories.fullName, fullNames))) as unknown as RepositoryRecord[];

    const assessment = assessProjectFeasibility(rows, goal, constraints, existingOverrides);
    res.json({ feasibility: assessment });
  } catch (err) {
    console.error('POST /api/ai/feasibility failed:', err);
    res.status(500).json({ error: 'Failed to evaluate project feasibility.' });
  }
});

// --- Public Read-Only Shared Research Routes (Strict opt-in token + isPublic check) ---
apiRouter.get('/shared/collection/:token', async (req, res) => {
  try {
    const token = String(req.params.token ?? '').trim();
    if (!token) return res.status(400).json({ error: 'Share token required.' });
    const cols = await db
      .select()
      .from(collections)
      .where(and(eq(collections.shareToken, token), eq(collections.isPublic, true)))
      .limit(1);
    const col = cols[0];
    if (!col) return res.status(404).json({ error: 'Shared research workspace not found or not public.' });
    const items = await db
      .select()
      .from(collectionItems)
      .where(eq(collectionItems.collectionId, col.id));
    const comments = await db
      .select()
      .from(workspaceComments)
      .where(and(eq(workspaceComments.targetType, 'collection'), eq(workspaceComments.targetId, col.id)))
      .orderBy(desc(workspaceComments.createdAt));

    res.json({
      collection: col,
      items: items.map((i) => ({ ...i, researchStatus: normalizeResearchStatus(i.researchStatus) })),
      comments,
    });
  } catch (err) {
    console.error('GET /api/shared/collection failed:', err);
    res.status(500).json({ error: 'Failed to load shared research workspace.' });
  }
});

apiRouter.get('/shared/remix/:token', async (req, res) => {
  try {
    const token = String(req.params.token ?? '').trim();
    if (!token) return res.status(400).json({ error: 'Share token required.' });
    const rows = await db
      .select()
      .from(remixes)
      .where(and(eq(remixes.shareToken, token), eq(remixes.isPublic, true)))
      .limit(1);
    const remix = rows[0];
    if (!remix) return res.status(404).json({ error: 'Shared Remix blueprint not found or not public.' });
    const comments = await db
      .select()
      .from(workspaceComments)
      .where(and(eq(workspaceComments.targetType, 'remix'), eq(workspaceComments.targetId, remix.id)))
      .orderBy(desc(workspaceComments.createdAt));

    res.json({
      remix: { ...remix, variation: normalizeRemixVariation(remix.variation) },
      comments,
    });
  } catch (err) {
    console.error('GET /api/shared/remix failed:', err);
    res.status(500).json({ error: 'Failed to load shared Remix blueprint.' });
  }
});

// --- Authenticated User Workspace Routes ---
apiRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.dbUser });
});

apiRouter.patch('/me/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const prefs = req.body?.preferences ?? {};
    const [updated] = await db
      .update(users)
      .set({
        preferences: prefs,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.dbUser!.id))
      .returning();
    res.json({ user: updated });
  } catch (err) {
    console.error('PATCH /api/me/preferences failed:', err);
    res.status(500).json({ error: 'Failed to save preferences.' });
  }
});

apiRouter.get('/collections', requireAuth, async (req: AuthRequest, res) => {
  try {
    const cols = await db
      .select()
      .from(collections)
      .where(eq(collections.userId, req.dbUser!.id))
      .orderBy(desc(collections.updatedAt));
    const items = await db
      .select()
      .from(collectionItems)
      .where(eq(collectionItems.userId, req.dbUser!.id))
      .orderBy(desc(collectionItems.updatedAt));
    res.json({
      collections: cols,
      items: items.map((item) => ({
        ...item,
        researchStatus: normalizeResearchStatus(item.researchStatus),
      })),
    });
  } catch (err) {
    console.error('GET /api/collections failed:', err);
    res.status(500).json({ error: 'Failed to load collections.' });
  }
});

apiRouter.post('/collections', requireAuth, async (req: AuthRequest, res) => {
  try {
    const name = String(req.body?.name ?? '').trim().slice(0, 120);
    const description = String(req.body?.description ?? '').trim().slice(0, 500);
    if (!name) return res.status(400).json({ error: 'Collection name is required.' });
    const [created] = await db
      .insert(collections)
      .values({ userId: req.dbUser!.id, name, description: description || null })
      .returning();
    res.status(201).json({ collection: created });
  } catch (err) {
    console.error('POST /api/collections failed:', err);
    res.status(500).json({ error: 'Failed to create collection.' });
  }
});

apiRouter.patch('/collections/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const existingRows = await db
      .select()
      .from(collections)
      .where(and(eq(collections.id, id), eq(collections.userId, req.dbUser!.id)))
      .limit(1);
    if (!existingRows[0]) return res.status(404).json({ error: 'Collection not found.' });
    const existing = existingRows[0];

    const name = req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 120) : undefined;
    const description = req.body?.description !== undefined ? String(req.body.description).slice(0, 500) : undefined;
    const findingsMarkdown =
      req.body?.findingsMarkdown !== undefined ? String(req.body.findingsMarkdown).slice(0, 50000) : undefined;
    const questions = Array.isArray(req.body?.questions) ? req.body.questions : undefined;
    const decisions = Array.isArray(req.body?.decisions) ? req.body.decisions : undefined;
    const savedSearches = Array.isArray(req.body?.savedSearches) ? req.body.savedSearches : undefined;
    const isPublic = req.body?.isPublic !== undefined ? Boolean(req.body.isPublic) : undefined;
    const shareToken =
      isPublic === true
        ? existing.shareToken || crypto.randomBytes(12).toString('hex')
        : isPublic === false
        ? existing.shareToken
        : undefined;

    const [updated] = await db
      .update(collections)
      .set({
        ...(name ? { name } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(findingsMarkdown !== undefined ? { findingsMarkdown } : {}),
        ...(questions !== undefined ? { questions } : {}),
        ...(decisions !== undefined ? { decisions } : {}),
        ...(savedSearches !== undefined ? { savedSearches } : {}),
        ...(isPublic !== undefined ? { isPublic } : {}),
        ...(shareToken !== undefined ? { shareToken } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(collections.id, id), eq(collections.userId, req.dbUser!.id)))
      .returning();
    res.json({ collection: updated });
  } catch (err) {
    console.error('PATCH /api/collections failed:', err);
    res.status(500).json({ error: 'Failed to update collection.' });
  }
});

apiRouter.delete('/collections/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const deleted = await db
      .delete(collections)
      .where(and(eq(collections.id, id), eq(collections.userId, req.dbUser!.id)))
      .returning();
    if (!deleted[0]) return res.status(404).json({ error: 'Collection not found.' });
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/collections failed:', err);
    res.status(500).json({ error: 'Failed to delete collection.' });
  }
});

apiRouter.post('/collections/:id/items', requireAuth, async (req: AuthRequest, res) => {
  try {
    const collectionId = Number(req.params.id);
    const repoFullName = String(req.body?.repoFullName ?? '').trim();
    if (!repoFullName) return res.status(400).json({ error: 'repoFullName is required.' });

    // Verify ownership of collection
    const col = await db
      .select()
      .from(collections)
      .where(and(eq(collections.id, collectionId), eq(collections.userId, req.dbUser!.id)))
      .limit(1);
    if (!col[0]) return res.status(404).json({ error: 'Collection not found.' });

    const existing = await db
      .select()
      .from(collectionItems)
      .where(
        and(
          eq(collectionItems.collectionId, collectionId),
          eq(collectionItems.userId, req.dbUser!.id),
          eq(collectionItems.repoFullName, repoFullName)
        )
      )
      .limit(1);

    const status = req.body?.researchStatus
      ? normalizeResearchStatus(req.body.researchStatus)
      : undefined;

    if (existing[0]) {
      const [updated] = await db
        .update(collectionItems)
        .set({
          researchStatus: status ?? normalizeResearchStatus(existing[0].researchStatus),
          isFavorite: req.body?.isFavorite ?? existing[0].isFavorite,
          tags: Array.isArray(req.body?.tags) ? req.body.tags : existing[0].tags,
          readingProgress: req.body?.readingProgress ?? existing[0].readingProgress,
          notes: req.body?.notes ?? existing[0].notes,
          updatedAt: new Date(),
        })
        .where(eq(collectionItems.id, existing[0].id))
        .returning();
      return res.json({ item: updated });
    }

    const [created] = await db
      .insert(collectionItems)
      .values({
        collectionId,
        userId: req.dbUser!.id,
        repoFullName,
        researchStatus: status || 'Discover',
        isFavorite: Boolean(req.body?.isFavorite),
        tags: Array.isArray(req.body?.tags) ? req.body.tags : [],
        readingProgress: Number(req.body?.readingProgress ?? 0),
        notes: String(req.body?.notes ?? ''),
      })
      .returning();

    await db.insert(activityLogs).values({
      userId: req.dbUser!.id,
      actionType: 'saved',
      repoFullName,
      detail: `Saved to collection "${col[0].name}"`,
    });

    res.status(201).json({ item: created });
  } catch (err) {
    console.error('POST /api/collections/:id/items failed:', err);
    res.status(500).json({ error: 'Failed to save repository to collection.' });
  }
});

apiRouter.patch('/collection-items/:itemId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const itemId = Number(req.params.itemId);
    const existing = await db
      .select()
      .from(collectionItems)
      .where(and(eq(collectionItems.id, itemId), eq(collectionItems.userId, req.dbUser!.id)))
      .limit(1);
    if (!existing[0]) return res.status(404).json({ error: 'Item not found.' });

    const [updated] = await db
      .update(collectionItems)
      .set({
        researchStatus: req.body?.researchStatus
          ? normalizeResearchStatus(req.body.researchStatus)
          : normalizeResearchStatus(existing[0].researchStatus),
        isFavorite: req.body?.isFavorite ?? existing[0].isFavorite,
        tags: Array.isArray(req.body?.tags) ? req.body.tags : existing[0].tags,
        readingProgress: req.body?.readingProgress ?? existing[0].readingProgress,
        notes: req.body?.notes ?? existing[0].notes,
        updatedAt: new Date(),
      })
      .where(eq(collectionItems.id, itemId))
      .returning();
    res.json({ item: updated });
  } catch (err) {
    console.error('PATCH /api/collection-items failed:', err);
    res.status(500).json({ error: 'Failed to update saved item.' });
  }
});

apiRouter.delete('/collection-items/:itemId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const itemId = Number(req.params.itemId);
    const deleted = await db
      .delete(collectionItems)
      .where(and(eq(collectionItems.id, itemId), eq(collectionItems.userId, req.dbUser!.id)))
      .returning();
    if (!deleted[0]) return res.status(404).json({ error: 'Item not found.' });
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/collection-items failed:', err);
    res.status(500).json({ error: 'Failed to remove item.' });
  }
});

apiRouter.get('/notes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const repo = String(req.query.repo ?? '').trim();
    const rows = repo
      ? await db
          .select()
          .from(researchNotes)
          .where(and(eq(researchNotes.userId, req.dbUser!.id), eq(researchNotes.repoFullName, repo)))
      : await db
          .select()
          .from(researchNotes)
          .where(eq(researchNotes.userId, req.dbUser!.id))
          .orderBy(desc(researchNotes.updatedAt));
    res.json({ notes: rows });
  } catch (err) {
    console.error('GET /api/notes failed:', err);
    res.status(500).json({ error: 'Failed to load research notes.' });
  }
});

apiRouter.post('/notes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const repoFullName = String(req.body?.repoFullName ?? '').trim();
    if (!repoFullName) return res.status(400).json({ error: 'repoFullName is required.' });

    const existing = await db
      .select()
      .from(researchNotes)
      .where(and(eq(researchNotes.userId, req.dbUser!.id), eq(researchNotes.repoFullName, repoFullName)))
      .limit(1);

    if (existing[0]) {
      const [updated] = await db
        .update(researchNotes)
        .set({
          title: req.body?.title ?? existing[0].title,
          content: req.body?.content ?? existing[0].content,
          highlights: Array.isArray(req.body?.highlights) ? req.body.highlights : existing[0].highlights,
          extractedInstall: req.body?.extractedInstall ?? existing[0].extractedInstall,
          codeReferences: Array.isArray(req.body?.codeReferences)
            ? req.body.codeReferences
            : existing[0].codeReferences,
          updatedAt: new Date(),
        })
        .where(eq(researchNotes.id, existing[0].id))
        .returning();
      return res.json({ note: updated });
    }

    const [created] = await db
      .insert(researchNotes)
      .values({
        userId: req.dbUser!.id,
        repoFullName,
        title: String(req.body?.title ?? `${repoFullName} Research Notebook`),
        content: String(req.body?.content ?? ''),
        highlights: Array.isArray(req.body?.highlights) ? req.body.highlights : [],
        extractedInstall: String(req.body?.extractedInstall ?? ''),
        codeReferences: Array.isArray(req.body?.codeReferences) ? req.body.codeReferences : [],
      })
      .returning();

    await db.insert(activityLogs).values({
      userId: req.dbUser!.id,
      actionType: 'note',
      repoFullName,
      detail: 'Created research notebook',
    });

    res.status(201).json({ note: created });
  } catch (err) {
    console.error('POST /api/notes failed:', err);
    res.status(500).json({ error: 'Failed to save research note.' });
  }
});

apiRouter.get('/comparisons', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(comparisons)
      .where(eq(comparisons.userId, req.dbUser!.id))
      .orderBy(desc(comparisons.createdAt));
    res.json({ comparisons: rows });
  } catch (err) {
    console.error('GET /api/comparisons failed:', err);
    res.status(500).json({ error: 'Failed to load comparisons.' });
  }
});

apiRouter.post('/comparisons', requireAuth, async (req: AuthRequest, res) => {
  try {
    const title = String(req.body?.title ?? '').trim().slice(0, 140) || 'Repository Comparison';
    const repoFullNames = Array.isArray(req.body?.repoFullNames)
      ? req.body.repoFullNames.map(String).slice(0, 4)
      : [];
    const notes = String(req.body?.notes ?? '');
    if (repoFullNames.length < 2) {
      return res.status(400).json({ error: 'Compare at least 2 repositories.' });
    }
    const [created] = await db
      .insert(comparisons)
      .values({ userId: req.dbUser!.id, title, repoFullNames, notes })
      .returning();
    await db.insert(activityLogs).values({
      userId: req.dbUser!.id,
      actionType: 'compare',
      repoFullName: repoFullNames[0] ?? null,
      detail: `Compared ${repoFullNames.join(' vs ')}`,
    });
    res.status(201).json({ comparison: created });
  } catch (err) {
    console.error('POST /api/comparisons failed:', err);
    res.status(500).json({ error: 'Failed to save comparison.' });
  }
});

apiRouter.delete('/comparisons/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const deleted = await db
      .delete(comparisons)
      .where(and(eq(comparisons.id, id), eq(comparisons.userId, req.dbUser!.id)))
      .returning();
    if (!deleted[0]) return res.status(404).json({ error: 'Comparison not found.' });
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/comparisons failed:', err);
    res.status(500).json({ error: 'Failed to delete comparison.' });
  }
});

apiRouter.get('/remixes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(remixes)
      .where(eq(remixes.userId, req.dbUser!.id))
      .orderBy(desc(remixes.updatedAt));
    res.json({
      remixes: rows.map((r) => ({
        ...r,
        variation: normalizeRemixVariation(r.variation),
      })),
    });
  } catch (err) {
    console.error('GET /api/remixes failed:', err);
    res.status(500).json({ error: 'Failed to load Remix Lab workspaces.' });
  }
});

apiRouter.post('/remixes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = req.body?.id ? Number(req.body.id) : null;
    const title = String(req.body?.title ?? '').trim().slice(0, 140) || 'Untitled Remix Blueprint';
    const variation = normalizeRemixVariation(req.body?.variation);
    const customRequirements = String(req.body?.customRequirements ?? '');
    const notes = String(req.body?.notes ?? '');
    const nodes = Array.isArray(req.body?.nodes) ? req.body.nodes : [];
    const edges = Array.isArray(req.body?.edges) ? req.body.edges : [];
    const groups = Array.isArray(req.body?.groups) ? req.body.groups : [];
    const specification = req.body?.specification ?? null;
    const feasibility = req.body?.feasibility ?? null;
    const isPublic = req.body?.isPublic !== undefined ? Boolean(req.body.isPublic) : undefined;

    if (id) {
      const existingRows = await db
        .select()
        .from(remixes)
        .where(and(eq(remixes.id, id), eq(remixes.userId, req.dbUser!.id)))
        .limit(1);
      if (!existingRows[0]) return res.status(404).json({ error: 'Remix workspace not found.' });
      const nextIsPublic = isPublic !== undefined ? isPublic : existingRows[0].isPublic;
      const nextToken =
        nextIsPublic && !existingRows[0].shareToken
          ? crypto.randomBytes(12).toString('hex')
          : existingRows[0].shareToken;

      const [updated] = await db
        .update(remixes)
        .set({
          title,
          variation,
          customRequirements,
          notes,
          nodes,
          edges,
          groups,
          specification,
          feasibility,
          isPublic: nextIsPublic,
          shareToken: nextToken,
          updatedAt: new Date(),
        })
        .where(and(eq(remixes.id, id), eq(remixes.userId, req.dbUser!.id)))
        .returning();
      return res.json({ remix: updated });
    }

    const shareToken = isPublic ? crypto.randomBytes(12).toString('hex') : null;
    const [created] = await db
      .insert(remixes)
      .values({
        userId: req.dbUser!.id,
        title,
        variation,
        customRequirements,
        notes,
        nodes,
        edges,
        groups,
        specification,
        feasibility,
        isPublic: Boolean(isPublic),
        shareToken,
      })
      .returning();

    await db.insert(activityLogs).values({
      userId: req.dbUser!.id,
      actionType: 'remix',
      repoFullName: nodes[0]?.data?.fullName ?? null,
      detail: `Saved Remix Lab blueprint "${title}"`,
    });

    res.status(201).json({ remix: created });
  } catch (err) {
    console.error('POST /api/remixes failed:', err);
    res.status(500).json({ error: 'Failed to save Remix Lab workspace.' });
  }
});

apiRouter.delete('/remixes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const deleted = await db
      .delete(remixes)
      .where(and(eq(remixes.id, id), eq(remixes.userId, req.dbUser!.id)))
      .returning();
    if (!deleted[0]) return res.status(404).json({ error: 'Remix not found.' });
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/remixes failed:', err);
    res.status(500).json({ error: 'Failed to delete Remix.' });
  }
});

apiRouter.get('/activity', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(activityLogs)
      .where(eq(activityLogs.userId, req.dbUser!.id))
      .orderBy(desc(activityLogs.createdAt))
      .limit(100);
    res.json({ activity: rows });
  } catch (err) {
    console.error('GET /api/activity failed:', err);
    res.status(500).json({ error: 'Failed to load activity history.' });
  }
});

apiRouter.post('/activity', requireAuth, async (req: AuthRequest, res) => {
  try {
    const actionType = String(req.body?.actionType ?? 'viewed').slice(0, 40);
    const repoFullName = req.body?.repoFullName ? String(req.body.repoFullName).slice(0, 140) : null;
    const detail = req.body?.detail ? String(req.body.detail).slice(0, 300) : null;
    const [created] = await db
      .insert(activityLogs)
      .values({ userId: req.dbUser!.id, actionType, repoFullName, detail })
      .returning();
    res.status(201).json({ log: created });
  } catch (err) {
    console.error('POST /api/activity failed:', err);
    res.status(500).json({ error: 'Failed to log activity.' });
  }
});

// --- Radar Followed Repositories & Change Signals ---
apiRouter.get('/radar/following', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(followedRepos)
      .where(eq(followedRepos.userId, req.dbUser!.id))
      .orderBy(desc(followedRepos.createdAt));
    res.json({ followed: rows });
  } catch (err) {
    console.error('GET /api/radar/following failed:', err);
    res.status(500).json({ error: 'Failed to load followed repositories.' });
  }
});

apiRouter.post('/radar/follow', requireAuth, async (req: AuthRequest, res) => {
  try {
    const repoFullName = String(req.body?.repoFullName ?? '').trim();
    if (!repoFullName) return res.status(400).json({ error: 'repoFullName is required.' });

    const existing = await db
      .select()
      .from(followedRepos)
      .where(and(eq(followedRepos.userId, req.dbUser!.id), eq(followedRepos.repoFullName, repoFullName)))
      .limit(1);
    if (existing[0]) {
      return res.json({ followed: existing[0] });
    }

    const repoRows = await db
      .select()
      .from(repositories)
      .where(eq(repositories.fullName, repoFullName))
      .limit(1);
    const repo = repoRows[0];

    const [created] = await db
      .insert(followedRepos)
      .values({
        userId: req.dbUser!.id,
        repoFullName,
        lastSeenUpdatedAt: repo?.lastUpdatedAt ?? null,
        lastSeenStars: repo?.stars ?? 0,
        signals: [],
      })
      .returning();

    res.status(201).json({ followed: created });
  } catch (err) {
    console.error('POST /api/radar/follow failed:', err);
    res.status(500).json({ error: 'Failed to follow repository.' });
  }
});

apiRouter.delete('/radar/follow/:owner/:name', requireAuth, async (req: AuthRequest, res) => {
  try {
    const repoFullName = `${req.params.owner}/${req.params.name}`;
    await db
      .delete(followedRepos)
      .where(and(eq(followedRepos.userId, req.dbUser!.id), eq(followedRepos.repoFullName, repoFullName)));
    res.json({ unfollowed: true });
  } catch (err) {
    console.error('DELETE /api/radar/follow failed:', err);
    res.status(500).json({ error: 'Failed to unfollow repository.' });
  }
});

apiRouter.post('/radar/check-updates', requireAuth, async (req: AuthRequest, res) => {
  try {
    const followedList = await db
      .select()
      .from(followedRepos)
      .where(eq(followedRepos.userId, req.dbUser!.id));

    const updatedRecords = [];
    for (const item of followedList.slice(0, 6)) {
      try {
        const synced = await syncRepositoryFromGitHub(item.repoFullName, true);
        const latestRepo = synced.repository;
        const newSignals = [...(item.signals ?? [])];
        const nowIso = new Date().toISOString();

        if (latestRepo.lastUpdatedAt && latestRepo.lastUpdatedAt !== item.lastSeenUpdatedAt) {
          newSignals.unshift({
            detectedAt: nowIso,
            kind: 'updated',
            message: `Repository push updated to ${latestRepo.lastUpdatedAt.slice(0, 10)}.`,
          });
        }
        if (latestRepo.archived) {
          newSignals.unshift({
            detectedAt: nowIso,
            kind: 'archived',
            message: 'Repository is marked archived on GitHub.',
          });
        }
        if (latestRepo.stars !== item.lastSeenStars) {
          const delta = latestRepo.stars - item.lastSeenStars;
          newSignals.unshift({
            detectedAt: nowIso,
            kind: 'synced',
            message: `Stars ${delta >= 0 ? `+${delta}` : delta} (now ${latestRepo.stars.toLocaleString()}).`,
          });
        }

        const [saved] = await db
          .update(followedRepos)
          .set({
            lastSeenUpdatedAt: latestRepo.lastUpdatedAt,
            lastSeenStars: latestRepo.stars,
            lastCheckedAt: new Date(),
            signals: newSignals.slice(0, 12),
          })
          .where(eq(followedRepos.id, item.id))
          .returning();
        updatedRecords.push(saved);
      } catch {
        updatedRecords.push(item);
      }
    }

    res.json({ followed: updatedRecords });
  } catch (err) {
    console.error('POST /api/radar/check-updates failed:', err);
    res.status(500).json({ error: 'Failed to check followed repository updates.' });
  }
});

// --- Workspace Comments / Research Annotations ---
apiRouter.get('/comments/:targetType/:targetId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const targetType = req.params.targetType === 'remix' ? 'remix' : 'collection';
    const targetId = Number(req.params.targetId);
    if (Number.isNaN(targetId)) return res.status(400).json({ error: 'Invalid targetId.' });

    if (targetType === 'collection') {
      const cols = await db.select().from(collections).where(eq(collections.id, targetId)).limit(1);
      if (!cols[0] || (cols[0].userId !== req.dbUser!.id && !cols[0].isPublic)) {
        return res.status(403).json({ error: 'Access denied.' });
      }
    } else {
      const rems = await db.select().from(remixes).where(eq(remixes.id, targetId)).limit(1);
      if (!rems[0] || (rems[0].userId !== req.dbUser!.id && !rems[0].isPublic)) {
        return res.status(403).json({ error: 'Access denied.' });
      }
    }

    const rows = await db
      .select()
      .from(workspaceComments)
      .where(and(eq(workspaceComments.targetType, targetType), eq(workspaceComments.targetId, targetId)))
      .orderBy(desc(workspaceComments.createdAt));
    res.json({ comments: rows });
  } catch (err) {
    console.error('GET /api/comments failed:', err);
    res.status(500).json({ error: 'Failed to load comments.' });
  }
});

apiRouter.post('/comments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const targetType = req.body?.targetType === 'remix' ? 'remix' : 'collection';
    const targetId = Number(req.body?.targetId);
    const content = String(req.body?.content ?? '').trim().slice(0, 2000);
    if (!content || Number.isNaN(targetId)) {
      return res.status(400).json({ error: 'targetId and content are required.' });
    }

    if (targetType === 'collection') {
      const cols = await db.select().from(collections).where(eq(collections.id, targetId)).limit(1);
      if (!cols[0] || (cols[0].userId !== req.dbUser!.id && !cols[0].isPublic)) {
        return res.status(403).json({ error: 'Cannot annotate private workspace.' });
      }
    } else {
      const rems = await db.select().from(remixes).where(eq(remixes.id, targetId)).limit(1);
      if (!rems[0] || (rems[0].userId !== req.dbUser!.id && !rems[0].isPublic)) {
        return res.status(403).json({ error: 'Cannot annotate private blueprint.' });
      }
    }

    const [created] = await db
      .insert(workspaceComments)
      .values({
        userId: req.dbUser!.id,
        targetType,
        targetId,
        authorName: req.dbUser!.displayName || req.dbUser!.email,
        content,
      })
      .returning();
    res.status(201).json({ comment: created });
  } catch (err) {
    console.error('POST /api/comments failed:', err);
    res.status(500).json({ error: 'Failed to save annotation.' });
  }
});
