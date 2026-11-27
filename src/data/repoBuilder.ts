import type {
  DiscoveryMode,
  LicenseVerificationStatus,
  MaturityLevel,
  RepoConnectionRef,
  RepoDnaData,
  RepositoryRecord,
} from '../types/repoverse.ts';
import { classifyLicenseCategory } from '../utils/licenseUtils.ts';

export interface CompactRepoInput {
  fullName: string;
  description: string;
  primaryCategory: string;
  categories?: string[];
  topics?: string[];
  capabilities: string[];
  primaryLanguage: string | null;
  licenseName: string | null;
  spdxId: string | null;
  licenseStatus?: LicenseVerificationStatus;
  stars: number;
  forks: number;
  openIssues?: number;
  defaultBranch?: string;
  archived?: boolean;
  selfHostable?: boolean;
  commercialFriendly?: boolean;
  maturity?: MaturityLevel;
  discoveryModes: DiscoveryMode[];
  featured?: boolean;
  editorialSummary: string;
  whyInteresting: string;
  potentialApplications?: string[];
  limitations?: string[];
  architectureType?: string;
  techStack?: string[];
  dependencies?: string[];
  deploymentModel?: string;
  storage?: string;
  integrations?: string[];
  extensionPoints?: string[];
  connections?: RepoConnectionRef[];
  homepageUrl?: string;
  repoCreatedAt?: string;
  lastUpdatedAt?: string;
}

function stableNumericId(fullName: string): number {
  let hash = 5381;
  for (let i = 0; i < fullName.length; i++) {
    hash = (hash * 33) ^ fullName.charCodeAt(i);
  }
  return Math.abs(hash >>> 0) + 1000000;
}

export function buildSeedRepo(input: CompactRepoInput): RepositoryRecord {
  const [owner, name] = input.fullName.split('/');
  const categories = Array.from(new Set([input.primaryCategory, ...(input.categories ?? [])]));
  const licenseStatus: LicenseVerificationStatus =
    input.licenseStatus ??
    (input.spdxId
      ? 'verified'
      : input.licenseName
      ? 'detected_unreviewed'
      : 'unknown');

  const licenseAssessment = classifyLicenseCategory(input.spdxId, input.licenseName, licenseStatus);
  const commercialFriendly =
    licenseAssessment.commercialFriendly && input.commercialFriendly !== false;

  const dna: RepoDnaData = {
    mainPurpose: input.editorialSummary,
    techStack: input.techStack && input.techStack.length > 0
      ? input.techStack
      : [input.primaryLanguage || 'Unknown', ...categories.slice(0, 2)],
    architectureType: input.architectureType || 'Unknown (inspect repository tree to confirm)',
    languages: input.primaryLanguage ? [input.primaryLanguage] : ['Unknown'],
    primaryDependencies: input.dependencies && input.dependencies.length > 0 ? input.dependencies : ['Unknown (load package manifest via GitHub API)'],
    deploymentModel: input.deploymentModel || (input.selfHostable ? 'Self-hosted container / binary' : 'Library / local runtime'),
    dataStorageRequirements: input.storage || 'Unknown',
    externalIntegrations: input.integrations && input.integrations.length > 0 ? input.integrations : ['REST / CLI / SDK'],
    licenseSummary: input.spdxId
      ? `${input.licenseName ?? input.spdxId} (${input.spdxId}) · ${licenseAssessment.category}`
      : input.licenseName || 'Unknown — inspect LICENSE file on GitHub',
    maturityIndicators: [
      `Maturity classification: ${input.maturity ?? 'established'}`,
      input.archived ? 'Repository archived (read-only)' : 'Active repository',
    ],
    maintenanceSignals: [
      `Baseline index snapshot (${input.lastUpdatedAt ?? '2026-10'}) — click Sync from GitHub for live commits`,
    ],
    extensionPoints: input.extensionPoints && input.extensionPoints.length > 0
      ? input.extensionPoints
      : ['Plugin / module API', 'CLI / HTTP interface'],
    evidenceSources: [
      `https://github.com/${input.fullName}`,
      'Curated technical index (sync live GitHub metadata for real-time stats)',
    ],
  };

  return {
    githubId: stableNumericId(input.fullName),
    owner,
    name,
    fullName: input.fullName,
    repoUrl: `https://github.com/${input.fullName}`,
    homepageUrl: input.homepageUrl ?? null,
    description: input.description,
    primaryCategory: input.primaryCategory,
    categories,
    topics: input.topics ?? input.capabilities,
    capabilities: input.capabilities,
    primaryLanguage: input.primaryLanguage,
    languages: input.primaryLanguage ? { [input.primaryLanguage]: 100 } : {},
    licenseName: input.licenseName,
    spdxId: input.spdxId,
    licenseStatus,
    stars: input.stars,
    forks: input.forks,
    openIssues: input.openIssues ?? Math.max(12, Math.round(input.forks * 0.08)),
    defaultBranch: input.defaultBranch ?? 'main',
    archived: input.archived ?? false,
    readmeAvailable: true,
    selfHostable: input.selfHostable ?? false,
    commercialFriendly,
    maturity: input.maturity ?? 'established',
    discoveryModes: input.discoveryModes,
    featured: input.featured ?? false,
    editorialSummary: input.editorialSummary,
    whyInteresting: input.whyInteresting,
    potentialApplications: input.potentialApplications ?? [],
    limitations: input.limitations ?? [
      'Verify exact dependency compatibility and latest release notes directly on GitHub before production use.',
    ],
    repoDna: dna,
    connections: input.connections ?? [],
    repoCreatedAt: input.repoCreatedAt ?? '2021-01-01T00:00:00Z',
    lastUpdatedAt: input.lastUpdatedAt ?? '2026-10-15T00:00:00Z',
    dataSource: 'curated_seed',
  };
}
