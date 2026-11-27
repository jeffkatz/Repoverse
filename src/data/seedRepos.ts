import { SEED_REPOS_PART_1 } from './seedReposPart1.ts';
import { SEED_REPOS_PART_2 } from './seedReposPart2.ts';
import { SEED_REPOS_PART_3 } from './seedReposPart3.ts';
import type { RepositoryRecord } from '../types/repoverse.ts';

const combined = [...SEED_REPOS_PART_1, ...SEED_REPOS_PART_2, ...SEED_REPOS_PART_3];

// Deduplicate by lowercase fullName just in case
const seen = new Set<string>();
export const SEED_REPOSITORIES: RepositoryRecord[] = combined.filter((repo) => {
  const key = repo.fullName.toLowerCase();
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});
