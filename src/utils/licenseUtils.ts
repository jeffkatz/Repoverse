import type {
  CompatibilityClassification,
  LicenseCategory,
  LicenseVerificationStatus,
  RemixVariation,
  ResearchStatus,
} from '../types/repoverse.ts';

export interface LicenseAssessment {
  category: LicenseCategory;
  commercialFriendly: boolean;
  requiresLegalReview: boolean;
  summary: string;
}

export function classifyLicenseCategory(
  spdxId: string | null | undefined,
  licenseName: string | null | undefined,
  licenseStatus: LicenseVerificationStatus
): LicenseAssessment {
  if (licenseStatus === 'none') {
    return {
      category: 'No licence detected',
      commercialFriendly: false,
      requiresLegalReview: true,
      summary: 'No open-source licence detected; default copyright restrictions apply until confirmed.',
    };
  }
  if (licenseStatus === 'unknown' && !spdxId && !licenseName) {
    return {
      category: 'Unknown',
      commercialFriendly: false,
      requiresLegalReview: true,
      summary: 'Licence could not be verified automatically; inspect LICENSE file on GitHub.',
    };
  }

  const raw = `${spdxId ?? ''} ${licenseName ?? ''}`.trim().toUpperCase();

  if (/\b(AGPL|GPL-2\.0|GPL-3\.0|GPLV2|GPLV3|SSPL)\b/.test(raw) && !/\bLGPL\b/.test(raw)) {
    return {
      category: 'Copyleft',
      commercialFriendly: false,
      requiresLegalReview: true,
      summary: `Strong copyleft (${spdxId || licenseName}): derivative or networked distribution may require source disclosure.`,
    };
  }

  if (/\b(LGPL|MPL-2\.0|MPL|EPL|CDDL)\b/.test(raw)) {
    return {
      category: 'Weak copyleft',
      commercialFriendly: true,
      requiresLegalReview: true,
      summary: `Weak copyleft (${spdxId || licenseName}): modifications to covered files must remain open; dynamic/boundary integration is typically permissible.`,
    };
  }

  if (/\b(BSL|BUSL|ELASTIC|CUSTOM|PROPRIETARY|FAIR|COMMONS CLAUSE)\b/.test(raw) || licenseStatus === 'custom') {
    return {
      category: 'Custom',
      commercialFriendly: false,
      requiresLegalReview: true,
      summary: `Custom or source-available terms (${spdxId || licenseName || 'Custom'}): verify commercial, hosting, and SaaS restrictions.`,
    };
  }

  if (/\b(MIT|APACHE|BSD|ISC|UNLICENSE|CC0|ZLIB|WTFPL|0BSD|PYTHON-2\.0|RUBY)\b/.test(raw)) {
    return {
      category: 'Permissive',
      commercialFriendly: true,
      requiresLegalReview: false,
      summary: `Permissive (${spdxId || licenseName}): generally permits commercial integration provided copyright and licence notices are preserved.`,
    };
  }

  if (licenseStatus === 'detected_unreviewed') {
    return {
      category: 'Unknown',
      commercialFriendly: false,
      requiresLegalReview: true,
      summary: `${licenseName || spdxId || 'Detected licence'} (unreviewed): verify exact LICENSE file terms before bundling.`,
    };
  }

  return {
    category: 'Unknown',
    commercialFriendly: false,
    requiresLegalReview: true,
    summary: `${spdxId || licenseName || 'Unknown'}: inspect repository LICENSE text to confirm obligations.`,
  };
}

export const RESEARCH_LIFECYCLE_STATUSES: ResearchStatus[] = [
  'Discover',
  'Investigate',
  'Evaluate',
  'Experiment',
  'Decide',
  'Build',
];

export function normalizeResearchStatus(raw: string | null | undefined): ResearchStatus {
  switch (raw) {
    case 'Discover':
    case 'Discovered':
    case 'Rejected':
      return 'Discover';
    case 'Investigate':
    case 'Investigating':
    case 'To Investigate':
    case 'Currently Exploring':
      return 'Investigate';
    case 'Evaluate':
      return 'Evaluate';
    case 'Experiment':
    case 'Tested':
      return 'Experiment';
    case 'Decide':
    case 'Shortlisted':
    case 'Useful':
      return 'Decide';
    case 'Build':
    case 'Integrated':
      return 'Build';
    default:
      return 'Discover';
  }
}

export function normalizeRemixVariation(raw: string | null | undefined): RemixVariation {
  switch (raw) {
    case 'simplest':
    case 'minimum_viable':
      return 'minimum_viable';
    case 'lowest_cost':
      return 'lowest_cost';
    case 'local_first':
      return 'local_first';
    case 'self_hosted':
      return 'self_hosted';
    case 'most_powerful':
    case 'commercial':
    case 'enterprise_oriented':
      return 'enterprise_oriented';
    case 'experimental':
      return 'experimental';
    default:
      return 'minimum_viable';
  }
}

export const COMPATIBILITY_CLASSIFICATIONS: CompatibilityClassification[] = [
  'Verified integration',
  'Documented API or SDK',
  'Adapter required',
  'Custom implementation required',
  'Hypothetical relationship',
  'Incompatible or unsupported',
];

export function normalizeCompatibilityClassification(
  raw: string | null | undefined
): CompatibilityClassification {
  switch (raw) {
    case 'Verified integration':
    case 'Direct integration':
      return 'Verified integration';
    case 'Documented API or SDK':
    case 'Existing API or SDK':
      return 'Documented API or SDK';
    case 'Adapter required':
    case 'Shared database or data exchange':
      return 'Adapter required';
    case 'Custom implementation required':
    case 'Custom development required':
      return 'Custom implementation required';
    case 'Hypothetical relationship':
    case 'Theoretical or unverified integration':
      return 'Hypothetical relationship';
    case 'Incompatible or unsupported':
      return 'Incompatible or unsupported';
    default:
      return 'Hypothetical relationship';
  }
}
