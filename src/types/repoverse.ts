export type LicenseVerificationStatus =
  | 'verified'
  | 'detected_unreviewed'
  | 'none'
  | 'custom'
  | 'unknown';

export type LicenseCategory =
  | 'Permissive'
  | 'Weak copyleft'
  | 'Copyleft'
  | 'Custom'
  | 'No licence detected'
  | 'Unknown';

export type MaturityLevel = 'experimental' | 'emerging' | 'established' | 'mature';

export type DiscoveryMode =
  | 'trending'
  | 'hidden-gems'
  | 'recently-updated'
  | 'experimental'
  | 'developer-essentials'
  | 'creative-tech'
  | 'ai-agents'
  | 'infrastructure'
  | 'weird-useful'
  | 'random';

export type ResearchStatus =
  | 'Discover'
  | 'Investigate'
  | 'Evaluate'
  | 'Experiment'
  | 'Decide'
  | 'Build';

export type ConnectionType =
  | 'similar'
  | 'alternative'
  | 'related_problem'
  | 'used_alongside'
  | 'integrates_with'
  | 'benefits_from';

export type RelationshipDimension =
  | 'all'
  | 'shared_language'
  | 'similar_functionality'
  | 'shared_dependencies'
  | 'related_categories'
  | 'similar_architecture'
  | 'complementary_capabilities'
  | 'existing_integrations';

export type RelationshipProvenance = 'observed' | 'inferred';

export type CompatibilityClassification =
  | 'Verified integration'
  | 'Documented API or SDK'
  | 'Adapter required'
  | 'Custom implementation required'
  | 'Hypothetical relationship'
  | 'Incompatible or unsupported';

export type RemixVariation =
  | 'minimum_viable'
  | 'lowest_cost'
  | 'local_first'
  | 'self_hosted'
  | 'enterprise_oriented'
  | 'experimental';

export type EvidenceConfidence = 'verified' | 'inferred' | 'ai_generated' | 'unknown';

export interface CapabilityTagWithEvidence {
  tag: string;
  label: string;
  confidence: EvidenceConfidence;
  evidence: string;
  sourceRef: string;
}

export interface RepositoryIntelligence {
  analysisVersion: number;
  analyzedAt: string;
  contentFingerprint: string;
  functionalPurpose: string;
  primaryCapabilities: CapabilityTagWithEvidence[];
  technicalArchitecture: string;
  frameworksAndLibraries: string[];
  dependencyEcosystem: string[];
  supportedPlatforms: string[];
  integrationInterfaces: string[];
  deploymentOptions: string[];
  maintenanceSignals: string[];
  documentationQuality: {
    status: 'verified' | 'partial' | 'minimal' | 'unknown';
    signals: string[];
  };
  evidenceLedger: Array<{
    field: string;
    sourceType: EvidenceConfidence;
    reference: string;
    capturedAt: string;
  }>;
}

export interface TechnologyGenome {
  whatItDoes: string;
  problemSolved: string;
  architecturalRole: string;
  coreCapabilities: string[];
  dependencies: string[];
  interfaces: string[];
  deploymentCharacteristics: string[];
  ecosystemRelationships: string[];
  maturitySignal: string;
  derivedFrom: 'github_and_manifest' | 'curated_seed' | 'ai_assisted';
}

export interface GenomeComparisonInsight {
  sharedCapabilities: string[];
  differentApproaches: string[];
  complementaryFunctionality: string[];
  overlappingDependencies: string[];
  integrationOpportunities: string[];
  technicalIncompatibilities: string[];
}

export type FeasibilityVerdict =
  | 'Confirmed compatibility'
  | 'Plausible compatibility'
  | 'Requires investigation'
  | 'Known incompatibility';

export interface FeasibilityOverride {
  id: string;
  dimension: string;
  verdict: FeasibilityVerdict;
  note: string;
  updatedAt: string;
}

export interface FeasibilityAssessment {
  overallVerdict: FeasibilityVerdict;
  summary: string;
  capabilityCoverage: Array<{
    capability: string;
    status: 'covered' | 'partial' | 'missing';
    providedBy: string[];
  }>;
  pairAssessments: Array<{
    source: string;
    target: string;
    verdict: FeasibilityVerdict;
    classification: CompatibilityClassification;
    rationale: string;
  }>;
  languageAndFrameworkNotes: string[];
  infrastructureRequirements: string[];
  deploymentConstraints: string[];
  licensingRisks: string[];
  securityImplications: string[];
  missingComponents: string[];
  unknownAssumptions: string[];
  manualOverrides: FeasibilityOverride[];
  evaluatedAt: string;
  evaluatedBy: 'deterministic' | 'gemini' | 'custom_endpoint';
}

export interface RepoDnaData {
  mainPurpose: string;
  techStack: string[];
  architectureType: string;
  languages: string[];
  primaryDependencies: string[];
  deploymentModel: string;
  dataStorageRequirements: string;
  externalIntegrations: string[];
  licenseSummary: string;
  maturityIndicators: string[];
  maintenanceSignals: string[];
  extensionPoints: string[];
  evidenceSources: string[];
}

export interface RepoConnectionRef {
  targetFullName: string;
  type: ConnectionType;
  reason: string;
}

export interface RepositoryRecord {
  id?: number;
  githubId: number;
  owner: string;
  name: string;
  fullName: string;
  repoUrl: string;
  homepageUrl?: string | null;
  description: string;
  primaryCategory: string;
  categories: string[];
  topics: string[];
  capabilities: string[];
  primaryLanguage: string | null;
  languages?: Record<string, number> | null;
  licenseName: string | null;
  spdxId: string | null;
  licenseStatus: LicenseVerificationStatus;
  stars: number;
  forks: number;
  openIssues: number;
  defaultBranch: string;
  archived: boolean;
  readmeAvailable: boolean;
  selfHostable: boolean;
  commercialFriendly: boolean;
  maturity: MaturityLevel;
  discoveryModes: DiscoveryMode[];
  featured: boolean;
  editorialSummary: string;
  whyInteresting: string;
  potentialApplications: string[];
  limitations: string[];
  repoDna: RepoDnaData;
  intelligence?: RepositoryIntelligence | null;
  technologyGenome?: TechnologyGenome | null;
  analysisVersion?: number;
  contentFingerprint?: string | null;
  connections: RepoConnectionRef[];
  repoCreatedAt: string | null;
  lastUpdatedAt: string | null;
  dataSource: string;
  verifiedAt?: string | null;
}

export interface WorkspaceQuestion {
  id: string;
  question: string;
  status: 'open' | 'answered';
  answer?: string;
  createdAt: string;
}

export interface WorkspaceDecision {
  id: string;
  title: string;
  decision: string;
  rationale: string;
  relatedRepos: string[];
  createdAt: string;
}

export interface SavedSearchEntry {
  id: string;
  label: string;
  query: string;
  filters: Partial<SearchFilterState>;
  createdAt: string;
}

export interface CollectionRecord {
  id: number;
  userId: number;
  name: string;
  description: string | null;
  isPublic?: boolean;
  shareToken?: string | null;
  findingsMarkdown?: string;
  questions?: WorkspaceQuestion[];
  decisions?: WorkspaceDecision[];
  savedSearches?: SavedSearchEntry[];
  createdAt: string;
  updatedAt: string;
  items?: CollectionItemRecord[];
}

export interface CollectionItemRecord {
  id: number;
  collectionId: number;
  userId: number;
  repoFullName: string;
  researchStatus: ResearchStatus;
  isFavorite: boolean;
  tags: string[];
  readingProgress: number;
  notes: string;
  addedAt: string;
  updatedAt: string;
}

export interface HighlightEntry {
  id: string;
  quote: string;
  annotation: string;
  section?: string;
  createdAt: string;
}

export interface CodeReferenceEntry {
  id: string;
  filePath: string;
  snippet: string;
  note: string;
}

export interface ResearchNoteRecord {
  id: number;
  userId: number;
  repoFullName: string;
  title: string;
  content: string;
  highlights: HighlightEntry[];
  extractedInstall: string;
  codeReferences: CodeReferenceEntry[];
  updatedAt: string;
}

export interface ComparisonRecord {
  id: number;
  userId: number;
  title: string;
  repoFullNames: string[];
  notes: string;
  createdAt: string;
}

export interface RemixSpecification {
  projectName: string;
  productConcept: string;
  problemBeingSolved: string;
  targetUsers: string;
  whyRepositoriesFit: string;
  roleOfEachRepository: Array<{ repoFullName: string; role: string }>;
  proposedSystemArchitecture: string;
  apiBoundaries?: string[];
  dataFlow: string;
  infrastructureRequirements?: string[];
  missingCapabilities?: string[];
  integrationRequirements: Array<{
    source: string;
    target: string;
    classification: CompatibilityClassification;
    reason: string;
  }>;
  suggestedImplementationStack: string[];
  potentialTechnicalConflicts: string[];
  licenseCompatibilityConsiderations: string[];
  securityConsiderations: string[];
  estimatedComplexity: string;
  mvpScope: string[];
  developmentPhases: Array<{ phase: string; deliverables: string[] }>;
  commercialOpportunities: string[];
  alternativeCombinations: string[];
  generatedBy: 'gemini' | 'custom_endpoint' | 'deterministic';
  evidenceNotes: string[];
}

export interface RemixRecord {
  id: number;
  userId: number;
  title: string;
  variation: RemixVariation;
  customRequirements: string;
  notes: string;
  nodes: any[];
  edges: any[];
  groups: any[];
  specification: RemixSpecification | null;
  feasibility?: FeasibilityAssessment | null;
  isPublic?: boolean;
  shareToken?: string | null;
  updatedAt: string;
}

export interface AiSettings {
  provider: 'gemini' | 'custom' | 'offline';
  customEndpoint?: string;
  customModel?: string;
}

export interface OpportunityRadarResult {
  title: string;
  problemSummary: string;
  repoFullNames: string[];
  existingCapabilities: string[];
  proposedIntegrations: string[];
  missingFunctionality: string[];
  hypothesesToValidate: string[];
  architectureSummary: string;
  estimatedComplexity: string;
  licenseWarnings: string[];
  generatedBy: 'gemini' | 'custom_endpoint' | 'deterministic';
}

export type RadarSignalCategory =
  | 'emerging'
  | 'under_the_radar'
  | 'rapidly_evolving'
  | 'established_infrastructure'
  | 'new_developer_tools'
  | 'experimental'
  | 'stagnation_signals';

export interface RadarSignalItem {
  repo: RepositoryRecord;
  category: RadarSignalCategory;
  categoryLabel: string;
  rationale: string;
  observedSignals: string[];
}

export interface FollowedRepoRecord {
  id: number;
  userId: number;
  repoFullName: string;
  lastSeenUpdatedAt: string | null;
  lastSeenStars: number;
  lastCheckedAt: string;
  signals: Array<{
    detectedAt: string;
    kind: 'updated' | 'release' | 'archived' | 'synced';
    message: string;
  }>;
  createdAt: string;
}

export interface WorkspaceCommentRecord {
  id: number;
  userId: number;
  targetType: 'collection' | 'remix';
  targetId: number;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface SearchFilterState {
  mode: 'library' | 'github';
  language: string;
  license: string;
  maturity: string;
  selfHostable: string;
  commercialFriendly: string;
  archived: string;
  minStars: string;
  sort: string;
  page: number;
  nlEnabled: boolean;
}

export interface ActivityRecord {
  id: number;
  actionType: string;
  repoFullName: string | null;
  detail: string | null;
  createdAt: string;
}
