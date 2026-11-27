import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { githubCache, repositories } from '../db/schema.ts';
import type { LicenseVerificationStatus, RepoDnaData, RepositoryRecord } from '../types/repoverse.ts';
import { classifyLicenseCategory } from '../utils/licenseUtils.ts';
import {
  CURRENT_ANALYSIS_VERSION,
  buildTechnologyGenome,
  computeContentFingerprint,
  extractRepositoryIntelligence,
} from './intelligenceService.ts';

interface RateLimitState {
  remaining: number | null;
  limit: number | null;
  resetAt: string | null;
  lastSyncAt: string | null;
}

const rateLimitState: RateLimitState = {
  remaining: null,
  limit: null,
  resetAt: null,
  lastSyncAt: null,
};

const memoryCache = new Map<string, { payload: any; expiresAt: number; fetchedAt: string }>();

function getGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RepoVerse-Discovery-Lab/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim().length > 0) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
  }
  return headers;
}

function updateRateLimitHeaders(res: Response) {
  const rem = res.headers.get('x-ratelimit-remaining');
  const lim = res.headers.get('x-ratelimit-limit');
  const rst = res.headers.get('x-ratelimit-reset');
  if (rem !== null) rateLimitState.remaining = Number(rem);
  if (lim !== null) rateLimitState.limit = Number(lim);
  if (rst !== null) rateLimitState.resetAt = new Date(Number(rst) * 1000).toISOString();
  rateLimitState.lastSyncAt = new Date().toISOString();
}

export function getGitHubStatus() {
  return {
    ...rateLimitState,
    authenticated: Boolean(process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim().length > 0),
  };
}

function validateRepoFullName(fullName: string): { owner: string; repo: string } {
  const cleaned = fullName.trim().replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/');
  if (parts.length !== 2) {
    throw new Error('Invalid GitHub repository format. Expected owner/name.');
  }
  const [owner, repo] = parts;
  const safePattern = /^[A-Za-z0-9_.-]+$/;
  if (!safePattern.test(owner) || !safePattern.test(repo)) {
    throw new Error('Repository owner or name contains invalid characters.');
  }
  return { owner, repo };
}

async function getCachedPayload<T>(cacheKey: string): Promise<{ payload: T; fetchedAt: string } | null> {
  const mem = memoryCache.get(cacheKey);
  if (mem && mem.expiresAt > Date.now()) {
    return { payload: mem.payload as T, fetchedAt: mem.fetchedAt };
  }

  try {
    const rows = await db
      .select()
      .from(githubCache)
      .where(eq(githubCache.cacheKey, cacheKey))
      .limit(1);
    const row = rows[0];
    if (row && new Date(row.expiresAt).getTime() > Date.now()) {
      const fetchedAt = new Date(row.fetchedAt).toISOString();
      memoryCache.set(cacheKey, {
        payload: row.payload,
        expiresAt: new Date(row.expiresAt).getTime(),
        fetchedAt,
      });
      return { payload: row.payload as T, fetchedAt };
    }
  } catch (err) {
    console.error('Cache read error:', err);
  }
  return null;
}

async function setCachedPayload(cacheKey: string, payload: any, ttlMs: number, etag?: string | null) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);
  memoryCache.set(cacheKey, {
    payload,
    expiresAt: expiresAt.getTime(),
    fetchedAt: now.toISOString(),
  });

  try {
    await db
      .insert(githubCache)
      .values({
        cacheKey,
        payload,
        etag: etag ?? null,
        fetchedAt: now,
        expiresAt,
      })
      .onConflictDoUpdate({
        target: githubCache.cacheKey,
        set: {
          payload,
          etag: etag ?? null,
          fetchedAt: now,
          expiresAt,
        },
      });
  } catch (err) {
    console.error('Cache write error:', err);
  }
}

async function githubFetchJson<T>(githubPath: string): Promise<{ data: T; etag: string | null }> {
  const url = new URL(`https://api.github.com${githubPath}`);
  if (url.hostname !== 'api.github.com') {
    throw new Error('Blocked outbound request host.');
  }
  const res = await fetch(url.toString(), { headers: getGitHubHeaders() });
  updateRateLimitHeaders(res);

  if (res.status === 403 || res.status === 429) {
    const resetMsg = rateLimitState.resetAt
      ? ` Resets at ${new Date(rateLimitState.resetAt).toLocaleTimeString()}.`
      : '';
    throw new Error(`GitHub API rate limit reached.${resetMsg}`);
  }
  if (res.status === 404) {
    throw new Error('Repository or resource not found on GitHub.');
  }
  if (!res.ok) {
    throw new Error(`GitHub API returned status ${res.status}.`);
  }
  const data = (await res.json()) as T;
  return { data, etag: res.headers.get('etag') };
}

function classifyLicense(licenseObj: any): {
  licenseName: string | null;
  spdxId: string | null;
  licenseStatus: LicenseVerificationStatus;
  commercialFriendly: boolean;
} {
  if (!licenseObj) {
    return {
      licenseName: null,
      spdxId: null,
      licenseStatus: 'none',
      commercialFriendly: false,
    };
  }
  const spdx = licenseObj.spdx_id && licenseObj.spdx_id !== 'NOASSERTION' ? String(licenseObj.spdx_id) : null;
  const name = licenseObj.name ? String(licenseObj.name) : null;

  if (!spdx && name) {
    const assessed = classifyLicenseCategory(null, name, 'custom');
    return {
      licenseName: name,
      spdxId: null,
      licenseStatus: 'custom',
      commercialFriendly: assessed.commercialFriendly,
    };
  }
  if (spdx) {
    const assessed = classifyLicenseCategory(spdx, name, 'verified');
    return {
      licenseName: name ?? spdx,
      spdxId: spdx,
      licenseStatus: 'verified',
      commercialFriendly: assessed.commercialFriendly,
    };
  }
  return {
    licenseName: null,
    spdxId: null,
    licenseStatus: 'unknown',
    commercialFriendly: false,
  };
}

export async function syncRepositoryFromGitHub(
  fullName: string,
  forceRefresh = false,
  categoryHint = 'Experimental Projects'
): Promise<{ repository: RepositoryRecord; synced: boolean; cached: boolean; warning?: string }> {
  const { owner, repo } = validateRepoFullName(fullName);
  const canonical = `${owner}/${repo}`;
  const cacheKey = `repo:${canonical.toLowerCase()}`;

  if (!forceRefresh) {
    const cached = await getCachedPayload<any>(cacheKey);
    if (cached) {
      const existing = await db
        .select()
        .from(repositories)
        .where(eq(repositories.fullName, canonical))
        .limit(1);
      if (existing[0]) {
        return { repository: existing[0] as unknown as RepositoryRecord, synced: false, cached: true };
      }
    }
  }

  try {
    const { data: ghRepo, etag } = await githubFetchJson<any>(`/repos/${owner}/${repo}`);
    let langs: Record<string, number> = {};
    try {
      const langRes = await githubFetchJson<Record<string, number>>(`/repos/${owner}/${repo}/languages`);
      langs = langRes.data;
    } catch {
      // Optional secondary call
    }

    await setCachedPayload(cacheKey, { ghRepo, langs }, 1000 * 60 * 60 * 6, etag);

    const licenseInfo = classifyLicense(ghRepo.license);
    const topics: string[] = Array.isArray(ghRepo.topics) ? ghRepo.topics.slice(0, 12) : [];
    const existingRows = await db
      .select()
      .from(repositories)
      .where(eq(repositories.fullName, ghRepo.full_name))
      .limit(1);

    const existing = existingRows[0];
    const now = new Date();

    if (existing) {
      const updatedDna: RepoDnaData = {
        ...existing.repoDna,
        languages: Object.keys(langs).length > 0 ? Object.keys(langs) : existing.repoDna.languages,
        licenseSummary: licenseInfo.spdxId
          ? `${licenseInfo.licenseName} (${licenseInfo.spdxId})`
          : licenseInfo.licenseName || 'No SPDX license detected — inspect repository',
        maintenanceSignals: [
          `Last GitHub push: ${ghRepo.pushed_at ? ghRepo.pushed_at.slice(0, 10) : 'Unknown'}`,
          `Open issues: ${ghRepo.open_issues_count ?? 0}`,
          ghRepo.archived ? 'Archived by owner' : 'Active repository',
        ],
        evidenceSources: Array.from(
          new Set([
            ...(existing.repoDna.evidenceSources ?? []),
            `Live GitHub API v3 sync (${now.toISOString().slice(0, 16)}Z)`,
          ])
        ),
      };

      const candidateRecord: RepositoryRecord = {
        ...(existing as unknown as RepositoryRecord),
        githubId: ghRepo.id,
        owner: ghRepo.owner?.login ?? owner,
        name: ghRepo.name ?? repo,
        fullName: ghRepo.full_name,
        repoUrl: ghRepo.html_url,
        homepageUrl: ghRepo.homepage || existing.homepageUrl,
        description: ghRepo.description || existing.description,
        primaryLanguage: ghRepo.language || existing.primaryLanguage,
        languages: Object.keys(langs).length > 0 ? langs : existing.languages,
        topics: topics.length > 0 ? topics : existing.topics,
        licenseName: licenseInfo.licenseName ?? existing.licenseName,
        spdxId: licenseInfo.spdxId ?? existing.spdxId,
        licenseStatus: licenseInfo.licenseStatus,
        stars: ghRepo.stargazers_count ?? existing.stars,
        forks: ghRepo.forks_count ?? existing.forks,
        openIssues: ghRepo.open_issues_count ?? existing.openIssues,
        defaultBranch: ghRepo.default_branch ?? existing.defaultBranch,
        archived: Boolean(ghRepo.archived),
        commercialFriendly: licenseInfo.commercialFriendly,
        repoCreatedAt: ghRepo.created_at ?? existing.repoCreatedAt,
        lastUpdatedAt: ghRepo.pushed_at ?? ghRepo.updated_at ?? existing.lastUpdatedAt,
        repoDna: updatedDna,
        dataSource: 'github_live',
        verifiedAt: now.toISOString(),
      };

      const nextFingerprint = computeContentFingerprint(candidateRecord);
      const shouldReanalyze =
        forceRefresh ||
        existing.contentFingerprint !== nextFingerprint ||
        existing.analysisVersion !== CURRENT_ANALYSIS_VERSION ||
        !existing.intelligence;

      const nextIntelligence = shouldReanalyze
        ? extractRepositoryIntelligence(candidateRecord)
        : existing.intelligence;
      const nextGenome = shouldReanalyze
        ? buildTechnologyGenome(candidateRecord, nextIntelligence)
        : existing.technologyGenome;

      const [updated] = await db
        .update(repositories)
        .set({
          githubId: ghRepo.id,
          owner: ghRepo.owner?.login ?? owner,
          name: ghRepo.name ?? repo,
          fullName: ghRepo.full_name,
          repoUrl: ghRepo.html_url,
          homepageUrl: ghRepo.homepage || existing.homepageUrl,
          description: ghRepo.description || existing.description,
          primaryLanguage: ghRepo.language || existing.primaryLanguage,
          languages: Object.keys(langs).length > 0 ? langs : existing.languages,
          topics: topics.length > 0 ? topics : existing.topics,
          licenseName: licenseInfo.licenseName ?? existing.licenseName,
          spdxId: licenseInfo.spdxId ?? existing.spdxId,
          licenseStatus: licenseInfo.licenseStatus,
          commercialFriendly: licenseInfo.commercialFriendly,
          stars: ghRepo.stargazers_count ?? existing.stars,
          forks: ghRepo.forks_count ?? existing.forks,
          openIssues: ghRepo.open_issues_count ?? existing.openIssues,
          defaultBranch: ghRepo.default_branch ?? existing.defaultBranch,
          archived: Boolean(ghRepo.archived),
          repoCreatedAt: ghRepo.created_at ?? existing.repoCreatedAt,
          lastUpdatedAt: ghRepo.pushed_at ?? ghRepo.updated_at ?? existing.lastUpdatedAt,
          repoDna: updatedDna,
          intelligence: nextIntelligence,
          technologyGenome: nextGenome,
          analysisVersion: CURRENT_ANALYSIS_VERSION,
          contentFingerprint: nextFingerprint,
          dataSource: 'github_live',
          verifiedAt: now,
        })
        .where(eq(repositories.id, existing.id))
        .returning();

      return { repository: updated as unknown as RepositoryRecord, synced: true, cached: false };
    }

    // Insert brand-new discovered GitHub repository into library
    const newDna: RepoDnaData = {
      mainPurpose: ghRepo.description || 'Public GitHub repository imported via live GitHub search.',
      techStack: Object.keys(langs).length > 0 ? Object.keys(langs).slice(0, 5) : [ghRepo.language || 'Unknown'],
      architectureType: 'Unknown (open README or repository tree to analyze)',
      languages: Object.keys(langs).length > 0 ? Object.keys(langs) : [ghRepo.language || 'Unknown'],
      primaryDependencies: ['Unknown (inspect manifest files in File Explorer)'],
      deploymentModel: 'Unknown',
      dataStorageRequirements: 'Unknown',
      externalIntegrations: ['Unknown'],
      licenseSummary: licenseInfo.spdxId
        ? `${licenseInfo.licenseName} (${licenseInfo.spdxId})`
        : licenseInfo.licenseName || 'Unknown — inspect repository files',
      maturityIndicators: [
        ghRepo.stargazers_count > 10000 ? 'High community adoption' : 'Emerging or niche adoption',
        ghRepo.archived ? 'Archived (read-only)' : 'Not archived',
      ],
      maintenanceSignals: [
        `Last GitHub push: ${ghRepo.pushed_at ? ghRepo.pushed_at.slice(0, 10) : 'Unknown'}`,
        `Open issues: ${ghRepo.open_issues_count ?? 0}`,
      ],
      extensionPoints: ['Unknown'],
      evidenceSources: [`https://github.com/${ghRepo.full_name}`, `Live GitHub API v3 (${now.toISOString()})`],
    };

    const [inserted] = await db
      .insert(repositories)
      .values({
        githubId: ghRepo.id,
        owner: ghRepo.owner?.login ?? owner,
        name: ghRepo.name ?? repo,
        fullName: ghRepo.full_name,
        repoUrl: ghRepo.html_url,
        homepageUrl: ghRepo.homepage || null,
        description: ghRepo.description || 'No description provided on GitHub.',
        primaryCategory: categoryHint,
        categories: [categoryHint],
        topics,
        capabilities: topics.slice(0, 5),
        primaryLanguage: ghRepo.language || null,
        languages: langs,
        licenseName: licenseInfo.licenseName,
        spdxId: licenseInfo.spdxId,
        licenseStatus: licenseInfo.licenseStatus,
        stars: ghRepo.stargazers_count ?? 0,
        forks: ghRepo.forks_count ?? 0,
        openIssues: ghRepo.open_issues_count ?? 0,
        defaultBranch: ghRepo.default_branch ?? 'main',
        archived: Boolean(ghRepo.archived),
        readmeAvailable: true,
        selfHostable: topics.some((t) => t.includes('self-hosted') || t.includes('docker')),
        commercialFriendly: licenseInfo.commercialFriendly,
        maturity: ghRepo.stargazers_count > 15000 ? 'mature' : ghRepo.stargazers_count > 3000 ? 'established' : 'emerging',
        discoveryModes: ['recently-updated'],
        featured: false,
        editorialSummary: ghRepo.description || 'Imported directly from GitHub REST API.',
        whyInteresting: 'Live-imported repository from GitHub; run Repo DNA analysis or inspect README for technical assessment.',
        potentialApplications: ['Inspect README and File Tree to establish concrete use cases'],
        limitations: ['Imported live from GitHub without prior manual editorial review.'],
        repoDna: newDna,
        connections: [],
        repoCreatedAt: ghRepo.created_at ?? null,
        lastUpdatedAt: ghRepo.pushed_at ?? ghRepo.updated_at ?? null,
        dataSource: 'github_live',
        verifiedAt: now,
      })
      .onConflictDoUpdate({
        target: repositories.fullName,
        set: {
          stars: ghRepo.stargazers_count ?? 0,
          forks: ghRepo.forks_count ?? 0,
          openIssues: ghRepo.open_issues_count ?? 0,
          lastUpdatedAt: ghRepo.pushed_at ?? ghRepo.updated_at ?? null,
          dataSource: 'github_live',
          verifiedAt: now,
        },
      })
      .returning();

    return { repository: inserted as unknown as RepositoryRecord, synced: true, cached: false };
  } catch (err: any) {
    const existingRows = await db
      .select()
      .from(repositories)
      .where(eq(repositories.fullName, canonical))
      .limit(1);
    if (existingRows[0]) {
      return {
        repository: existingRows[0] as unknown as RepositoryRecord,
        synced: false,
        cached: true,
        warning: err?.message || 'GitHub sync unavailable; showing cached index.',
      };
    }
    throw err;
  }
}

export async function fetchReadmeFromGitHub(fullName: string, forceRefresh = false) {
  const { owner, repo } = validateRepoFullName(fullName);
  const cacheKey = `readme:${owner.toLowerCase()}/${repo.toLowerCase()}`;

  if (!forceRefresh) {
    const cached = await getCachedPayload<{ content: string; path: string; htmlUrl: string }>(cacheKey);
    if (cached) {
      return { ...cached.payload, fetchedAt: cached.fetchedAt, cached: true };
    }
  }

  const { data, etag } = await githubFetchJson<any>(`/repos/${owner}/${repo}/readme`);
  const decoded = data.content ? Buffer.from(data.content, 'base64').toString('utf8') : '';
  const payload = {
    content: decoded,
    path: data.path || 'README.md',
    htmlUrl: data.html_url || `https://github.com/${owner}/${repo}`,
  };
  await setCachedPayload(cacheKey, payload, 1000 * 60 * 60 * 12, etag);
  return { ...payload, fetchedAt: new Date().toISOString(), cached: false };
}

export async function fetchContentsFromGitHub(fullName: string, subPath = '', forceRefresh = false) {
  const { owner, repo } = validateRepoFullName(fullName);
  const cleanPath = subPath
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');

  const cacheKey = `contents:${owner.toLowerCase()}/${repo.toLowerCase()}:${cleanPath}`;
  if (!forceRefresh) {
    const cached = await getCachedPayload<any>(cacheKey);
    if (cached) {
      return { ...cached.payload, fetchedAt: cached.fetchedAt, cached: true };
    }
  }

  const apiPath = cleanPath
    ? `/repos/${owner}/${repo}/contents/${cleanPath.split('/').map(encodeURIComponent).join('/')}`
    : `/repos/${owner}/${repo}/contents`;

  const { data, etag } = await githubFetchJson<any>(apiPath);
  let payload: any;
  if (Array.isArray(data)) {
    const sorted = [...data].sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    payload = {
      type: 'dir',
      path: cleanPath,
      entries: sorted.map((item) => ({
        name: item.name,
        path: item.path,
        type: item.type,
        size: item.size,
        htmlUrl: item.html_url,
      })),
    };
  } else {
    const isText = (data.size ?? 0) <= 300000 && data.encoding === 'base64';
    const content = isText && data.content ? Buffer.from(data.content, 'base64').toString('utf8') : null;
    payload = {
      type: 'file',
      name: data.name,
      path: data.path,
      size: data.size,
      htmlUrl: data.html_url,
      content,
      truncated: !isText,
    };
  }

  await setCachedPayload(cacheKey, payload, 1000 * 60 * 60 * 12, etag);
  return { ...payload, fetchedAt: new Date().toISOString(), cached: false };
}

export async function fetchReleasesFromGitHub(fullName: string) {
  const { owner, repo } = validateRepoFullName(fullName);
  const cacheKey = `releases:${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cached = await getCachedPayload<any[]>(cacheKey);
  if (cached) {
    return { releases: cached.payload, fetchedAt: cached.fetchedAt, cached: true };
  }

  const { data, etag } = await githubFetchJson<any[]>(`/repos/${owner}/${repo}/releases?per_page=8`);
  const mapped = (Array.isArray(data) ? data : []).map((rel) => ({
    id: rel.id,
    tagName: rel.tag_name,
    name: rel.name || rel.tag_name,
    publishedAt: rel.published_at,
    prerelease: Boolean(rel.prerelease),
    htmlUrl: rel.html_url,
    body: typeof rel.body === 'string' ? rel.body.slice(0, 1200) : '',
  }));

  await setCachedPayload(cacheKey, mapped, 1000 * 60 * 60 * 6, etag);
  return { releases: mapped, fetchedAt: new Date().toISOString(), cached: false };
}

export async function fetchContributorsFromGitHub(fullName: string) {
  const { owner, repo } = validateRepoFullName(fullName);
  const cacheKey = `contributors:${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cached = await getCachedPayload<any[]>(cacheKey);
  if (cached) {
    return { contributors: cached.payload, fetchedAt: cached.fetchedAt, cached: true };
  }

  const { data, etag } = await githubFetchJson<any[]>(`/repos/${owner}/${repo}/contributors?per_page=10`);
  const mapped = (Array.isArray(data) ? data : []).map((c) => ({
    login: c.login,
    avatarUrl: c.avatar_url,
    htmlUrl: c.html_url,
    contributions: c.contributions,
  }));

  await setCachedPayload(cacheKey, mapped, 1000 * 60 * 60 * 6, etag);
  return { contributors: mapped, fetchedAt: new Date().toISOString(), cached: false };
}

export async function searchGitHubLive(query: string, page = 1) {
  const trimmed = query.trim();
  if (!trimmed) {
    return { items: [], totalCount: 0, cached: false };
  }
  const cacheKey = `search:${trimmed.toLowerCase()}:p${page}`;
  const cached = await getCachedPayload<{ items: any[]; totalCount: number }>(cacheKey);
  if (cached) {
    return { ...cached.payload, fetchedAt: cached.fetchedAt, cached: true };
  }

  const { data, etag } = await githubFetchJson<any>(
    `/search/repositories?q=${encodeURIComponent(trimmed)}&sort=stars&order=desc&per_page=12&page=${page}`
  );
  const items = (Array.isArray(data.items) ? data.items : []).map((item: any) => {
    const lic = classifyLicense(item.license);
    return {
      githubId: item.id,
      fullName: item.full_name,
      owner: item.owner?.login,
      name: item.name,
      repoUrl: item.html_url,
      description: item.description || 'No description provided.',
      primaryLanguage: item.language,
      stars: item.stargazers_count,
      forks: item.forks_count,
      openIssues: item.open_issues_count,
      licenseName: lic.licenseName,
      spdxId: lic.spdxId,
      licenseStatus: lic.licenseStatus,
      archived: Boolean(item.archived),
      lastUpdatedAt: item.pushed_at || item.updated_at,
      topics: Array.isArray(item.topics) ? item.topics.slice(0, 8) : [],
    };
  });

  const payload = { items, totalCount: data.total_count ?? items.length };
  await setCachedPayload(cacheKey, payload, 1000 * 60 * 30, etag);
  return { ...payload, fetchedAt: new Date().toISOString(), cached: false };
}
