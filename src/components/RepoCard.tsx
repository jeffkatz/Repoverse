import React from 'react';
import { Bookmark, BookOpen, ExternalLink, FolderKanban, GitCompare } from 'lucide-react';
import type { RepositoryRecord } from '../types/repoverse.ts';
import { useWorkspace } from '../contexts/WorkspaceContext.tsx';
import { formatCompactNumber, formatShortDate, sanitizeExternalUrl } from '../utils/exportUtils.ts';
import { classifyLicenseCategory } from '../utils/licenseUtils.ts';

interface RepoCardProps {
  repo: RepositoryRecord;
  compact?: boolean;
}

export function RepoCard({ repo, compact = false }: RepoCardProps) {
  const {
    openRepository,
    toggleCompareRepo,
    compareRepoNames,
    addToRemixLab,
    openInReadingWorkspace,
    setSaveModalRepo,
  } = useWorkspace();

  const isCompared = compareRepoNames.includes(repo.fullName);
  const safeUrl = sanitizeExternalUrl(repo.repoUrl);
  const licenseInfo = classifyLicenseCategory(repo.spdxId, repo.licenseName, repo.licenseStatus);

  const licenseLabel =
    licenseInfo.category === 'No licence detected' || licenseInfo.category === 'Unknown'
      ? licenseInfo.category
      : `${repo.spdxId || repo.licenseName || licenseInfo.category} · ${licenseInfo.category}`;

  return (
    <article className="rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-5 flex flex-col justify-between gap-4 hover:border-[#B45309]/60 dark:hover:border-[#F59E0B]/60 transition-colors duration-150">
      <div className="space-y-2.5">
        {/* Title Row */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => openRepository(repo.fullName)}
              className="text-left group cursor-pointer"
            >
              <span className="text-xs font-mono text-[#78716C] dark:text-[#A8A29E] block truncate">
                {repo.owner} /
              </span>
              <h3 className="font-editorial text-lg font-semibold text-[#1C1917] dark:text-[#F5F2EB] group-hover:text-[#B45309] dark:group-hover:text-[#F59E0B] transition-colors truncate">
                {repo.name}
              </h3>
            </button>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {repo.archived && (
              <span className="text-[11px] font-mono text-[#B45309] dark:text-[#F59E0B]">
                Archived
              </span>
            )}
            {safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${repo.fullName} on GitHub`}
                className="p-1.5 rounded-md text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EB] hover:bg-[#F2EFE9] dark:hover:bg-[#24211E]"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        </div>

        {/* Zero-Pill Unboxed Metadata Line */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#57534E] dark:text-[#A8A29E]">
          <span className="font-medium text-[#1C1917] dark:text-[#F5F2EB]">{repo.primaryCategory}</span>
          {repo.primaryLanguage && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{repo.primaryLanguage}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{formatCompactNumber(repo.stars)} stars</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{formatCompactNumber(repo.forks)} forks</span>
          <span aria-hidden="true">·</span>
          <span
            className={
              licenseInfo.requiresLegalReview
                ? 'text-[#B45309] dark:text-[#F59E0B]'
                : ''
            }
          >
            {licenseLabel}
          </span>
          {repo.lastUpdatedAt && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Updated {formatShortDate(repo.lastUpdatedAt)}</span>
            </>
          )}
        </div>

        {/* Short Human-Readable Explanation */}
        <p className="text-sm text-[#1C1917]/90 dark:text-[#F5F2EB]/90 leading-relaxed line-clamp-2">
          {repo.editorialSummary || repo.description}
        </p>

        {!compact && (
          <div className="pt-1 space-y-1.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
            <p className="line-clamp-2">
              <strong className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">Why it matters: </strong>
              {repo.whyInteresting}
            </p>
            {repo.potentialApplications.length > 0 && (
              <p className="truncate">
                <strong className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">Applications: </strong>
                {repo.potentialApplications.slice(0, 2).join(' · ')}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className="pt-3 border-t border-[#E5E0D8] dark:border-[#2E2A26] flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => openRepository(repo.fullName)}
          className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#F2EFE9] dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB] hover:bg-[#E5E0D8] dark:hover:bg-[#2E2A26] whitespace-nowrap shrink-0"
        >
          Inspect Repo
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openInReadingWorkspace(repo.fullName)}
            title="Open in Reading Workspace"
            aria-label={`Read ${repo.fullName}`}
            className="p-1.5 rounded-md text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EB] hover:bg-[#F2EFE9] dark:hover:bg-[#24211E]"
          >
            <BookOpen className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => toggleCompareRepo(repo.fullName)}
            title={isCompared ? 'Remove from comparison' : 'Add to comparison'}
            aria-label={`Compare ${repo.fullName}`}
            className={`p-1.5 rounded-md transition-colors ${
              isCompared
                ? 'text-[#B45309] dark:text-[#F59E0B] bg-[#F2EFE9] dark:bg-[#24211E]'
                : 'text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EB] hover:bg-[#F2EFE9] dark:hover:bg-[#24211E]'
            }`}
          >
            <GitCompare className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => addToRemixLab(repo.fullName)}
            title="Add to Remix Lab"
            aria-label={`Add ${repo.fullName} to Remix Lab`}
            className="p-1.5 rounded-md text-[#57534E] dark:text-[#A8A29E] hover:text-[#B45309] dark:hover:text-[#F59E0B] hover:bg-[#F2EFE9] dark:hover:bg-[#24211E]"
          >
            <FolderKanban className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSaveModalRepo(repo.fullName)}
            title="Save to collection"
            aria-label={`Save ${repo.fullName} to collection`}
            className="p-1.5 rounded-md text-[#57534E] dark:text-[#A8A29E] hover:text-[#15803D] dark:hover:text-[#34D399] hover:bg-[#F2EFE9] dark:hover:bg-[#24211E]"
          >
            <Bookmark className="w-4 h-4" />
          </button>
        </div>
      </div>
    </article>
  );
}
