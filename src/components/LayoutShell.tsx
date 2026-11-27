import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Compass,
  FolderKanban,
  GitCompare,
  Layers,
  Library,
  Menu,
  Moon,
  Radar,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useTheme } from '../contexts/ThemeContext.tsx';
import { useWorkspace, type NavSection } from '../contexts/WorkspaceContext.tsx';
import { RESEARCH_LIFECYCLE_STATUSES } from '../utils/licenseUtils.ts';
import type { ResearchStatus } from '../types/repoverse.ts';

interface NavItem {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV: NavItem[] = [
  { id: 'discover', label: 'Discover', icon: Compass },
  { id: 'categories', label: 'Explore Categories', icon: Layers },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'collections', label: 'Collections', icon: Bookmark },
  { id: 'remix', label: 'Remix Lab', icon: FolderKanban },
];

const TOOL_NAV: NavItem[] = [
  { id: 'compare', label: 'Compare', icon: GitCompare },
  { id: 'radar', label: 'Opportunity Radar', icon: Radar },
  { id: 'reading', label: 'Reading Workspace', icon: BookOpen },
  { id: 'library', label: 'Repository Library', icon: Library },
];

export function LayoutShell({ children }: { children: React.ReactNode }) {
  const { user, signInWithGoogle, logout } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const {
    activeNav,
    setActiveNav,
    selectedRepoFullName,
    closeRepository,
    searchQuery,
    submitGlobalSearch,
    compareRepoNames,
    remixSeedRepoNames,
    collections,
    collectionItems,
    createCollection,
    saveRepoToCollection,
    saveModalRepo,
    setSaveModalRepo,
    toasts,
  } = useWorkspace();

  const [globalInput, setGlobalInput] = useState(searchQuery);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Save modal local state
  const [selectedCollectionId, setSelectedCollectionId] = useState<number | ''>('');
  const [newColName, setNewColName] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<ResearchStatus>('Discover');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setGlobalInput(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const handleGlobalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitGlobalSearch(globalInput);
    setMobileMenuOpen(false);
  };

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveModalRepo) return;
    setSaving(true);
    try {
      let targetColId = selectedCollectionId ? Number(selectedCollectionId) : collections[0]?.id;
      if (newColName.trim()) {
        const created = await createCollection(newColName.trim());
        if (created) targetColId = created.id;
      }
      await saveRepoToCollection(saveModalRepo, targetColId, selectedStatus);
      setNewColName('');
      setSaveModalRepo(null);
    } finally {
      setSaving(false);
    }
  };

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = activeNav === item.id && !selectedRepoFullName;
    let countLabel: string | null = null;
    if (item.id === 'compare' && compareRepoNames.length > 0) {
      countLabel = String(compareRepoNames.length);
    } else if (item.id === 'remix' && remixSeedRepoNames.length > 0) {
      countLabel = String(remixSeedRepoNames.length);
    } else if (item.id === 'collections' && collectionItems.length > 0) {
      countLabel = String(collectionItems.length);
    }

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          setActiveNav(item.id);
          setMobileMenuOpen(false);
        }}
        className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
          isActive
            ? 'bg-[#F2EFE9] dark:bg-[#1C1A18] text-[#B45309] dark:text-[#F59E0B] font-semibold'
            : 'text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EB] hover:bg-[#F2EFE9]/60 dark:hover:bg-[#1C1A18]/60 font-medium'
        }`}
      >
        <span className="flex items-center gap-2.5 truncate">
          <Icon className="w-4 h-4 shrink-0" />
          <span className="truncate">{item.label}</span>
        </span>
        {countLabel && (
          <span className="font-mono text-xs tabular-nums text-[#78716C] dark:text-[#A8A29E]">
            {countLabel}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4] dark:bg-[#121110] text-[#1C1917] dark:text-[#F5F2EB] transition-colors duration-150">
      {/* Three-Zone Top Header Bar */}
      <header className="sticky top-0 z-30 h-16 border-b border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-2 rounded-md border border-[#E5E0D8] dark:border-[#2E2A26] text-[#1C1917] dark:text-[#F5F2EB] hover:bg-[#F2EFE9] dark:hover:bg-[#1C1A18]"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="primary-navigation-drawer"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              closeRepository();
              setActiveNav('discover');
              setMobileMenuOpen(false);
            }}
            className="font-editorial text-lg sm:text-xl font-semibold tracking-tight text-[#1C1917] dark:text-[#F5F2EB] whitespace-nowrap shrink-0 cursor-pointer"
          >
            RepoVerse
          </button>
        </div>

        {/* Zone 2: Global Search Field */}
        <form onSubmit={handleGlobalSubmit} className="flex-1 max-w-xl hidden sm:flex items-center relative">
          <Search className="w-4 h-4 text-[#57534E] dark:text-[#A8A29E] absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={globalInput}
            onChange={(e) => setGlobalInput(e.target.value)}
            placeholder="Search repositories, capabilities, or natural language..."
            aria-label="Global repository search"
            className="w-full pl-9 pr-20 py-2 text-sm rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] text-[#1C1917] dark:text-[#F5F2EB] placeholder:text-[#78716C] focus:outline-none focus:border-[#B45309] dark:focus:border-[#F59E0B]"
          />
          <button
            type="submit"
            className="absolute right-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-[#F2EFE9] dark:bg-[#24211E] text-[#1C1917] dark:text-[#F5F2EB] hover:bg-[#E5E0D8] dark:hover:bg-[#2E2A26] whitespace-nowrap shrink-0"
          >
            Search
          </button>
        </form>

        {/* Zone 3: Theme & Account */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="p-2 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EB] transition-colors"
          >
            {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {user ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveNav('collections')}
                className="hidden md:inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] hover:border-[#B45309] whitespace-nowrap shrink-0"
              >
                <span className="max-w-[140px] truncate">{user.displayName || user.email}</span>
              </button>
              <button
                type="button"
                onClick={logout}
                className="px-2.5 sm:px-3 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] text-[#57534E] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#F5F2EB] whitespace-nowrap shrink-0"
              >
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={signInWithGoogle}
              className="px-3 sm:px-4 py-2 text-xs font-medium rounded-lg bg-[#1C1917] dark:bg-[#F5F2EB] text-[#FAF8F4] dark:text-[#121110] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              <span className="hidden sm:inline">Sign in with Google</span>
              <span className="sm:hidden">Sign in</span>
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 flex relative">
        {/* Mobile Off-Canvas Backdrop */}
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 top-16 z-30 bg-black/50 lg:hidden"
            aria-hidden="true"
          />
        )}

        {/* Left Navigation Sidebar / Off-Canvas Drawer */}
        <aside
          id="primary-navigation-drawer"
          aria-label="Workspace navigation"
          className={`${
            mobileMenuOpen
              ? 'fixed top-16 bottom-0 left-0 z-40 flex w-72 max-w-[85vw] shadow-xl'
              : 'hidden'
          } lg:static lg:top-auto lg:bottom-auto lg:z-auto lg:flex lg:w-60 lg:shadow-none flex-col justify-between shrink-0 border-r border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] p-4 overflow-y-auto overscroll-contain no-print`}
        >
          <div className="space-y-6">
            <div className="flex items-center justify-between lg:hidden pb-2 border-b border-[#E5E0D8] dark:border-[#2E2A26]">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#57534E] dark:text-[#A8A29E]">
                Navigation
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation drawer"
                className="p-1.5 rounded-md border border-[#E5E0D8] dark:border-[#2E2A26] text-[#57534E] dark:text-[#A8A29E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="sm:hidden">
              <form onSubmit={handleGlobalSubmit} className="flex gap-1.5">
                <input
                  type="search"
                  value={globalInput}
                  onChange={(e) => setGlobalInput(e.target.value)}
                  placeholder="Search repositories..."
                  className="flex-1 min-w-0 px-3 py-1.5 text-sm rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18]"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#B45309] text-white shrink-0"
                >
                  Go
                </button>
              </form>
            </div>

            <nav aria-label="Primary navigation" className="space-y-1">
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#78716C] dark:text-[#A8A29E]">
                Primary
              </p>
              {PRIMARY_NAV.map(renderNavButton)}
            </nav>

            <nav aria-label="Research tools" className="space-y-1">
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#78716C] dark:text-[#A8A29E]">
                Research Tools
              </p>
              {TOOL_NAV.map(renderNavButton)}
            </nav>
          </div>

          <div className="mt-8 pt-4 border-t border-[#E5E0D8] dark:border-[#2E2A26] space-y-3">
            {renderNavButton({ id: 'settings', label: 'Settings', icon: Settings })}
            <p className="px-3 text-[11px] text-[#78716C] dark:text-[#A8A29E] leading-relaxed">
              Explore. Understand. Combine. Build.
            </p>
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 px-3 sm:px-6 lg:px-10 py-5 sm:py-6 lg:py-8 overflow-x-hidden">
          <div className="max-w-[1200px] mx-auto">{children}</div>
        </main>
      </div>

      {/* Save to Collection Modal */}
      {saveModalRepo && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] p-6">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h3 id="save-modal-title" className="font-editorial text-lg font-semibold">
                  Save to Research Collection
                </h3>
                <p className="font-mono text-xs text-[#57534E] dark:text-[#A8A29E] mt-1">
                  {saveModalRepo}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSaveModalRepo(null)}
                className="p-1.5 rounded-md hover:bg-[#F2EFE9] dark:hover:bg-[#24211E]"
                aria-label="Close save dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!user && (
              <div className="mb-4 p-3 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110] text-xs text-[#57534E] dark:text-[#A8A29E]">
                Saving collections to PostgreSQL prompts Google sign-in so your research persists across sessions.
              </div>
            )}

            <form onSubmit={handleConfirmSave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E] mb-1.5">
                  Collection
                </label>
                <select
                  value={selectedCollectionId}
                  onChange={(e) => setSelectedCollectionId(e.target.value ? Number(e.target.value) : '')}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                >
                  {collections.length === 0 ? (
                    <option value="">Default: Saved Discoveries</option>
                  ) : (
                    collections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E] mb-1.5">
                  Or create new collection
                </label>
                <input
                  type="text"
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  placeholder="e.g., Local AI Research"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E] mb-1.5">
                  Research Status
                </label>
                <select
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value as ResearchStatus)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-[#FAF8F4] dark:bg-[#121110]"
                >
                  {RESEARCH_LIFECYCLE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSaveModalRepo(null)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-[#B45309] dark:bg-[#F59E0B] text-white dark:text-[#121110] hover:opacity-90 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Repository'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto z-50 space-y-2 sm:max-w-sm no-print">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="px-4 py-2.5 rounded-lg border border-[#E5E0D8] dark:border-[#2E2A26] bg-white dark:bg-[#1C1A18] text-xs font-medium"
            >
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
