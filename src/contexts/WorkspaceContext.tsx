import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext.tsx';
import type {
  ActivityRecord,
  CollectionItemRecord,
  CollectionRecord,
  ComparisonRecord,
  FollowedRepoRecord,
  RemixRecord,
  RepositoryRecord,
  ResearchNoteRecord,
  ResearchStatus,
  SavedSearchEntry,
  SearchFilterState,
} from '../types/repoverse.ts';

export type NavSection =
  | 'discover'
  | 'categories'
  | 'search'
  | 'collections'
  | 'remix'
  | 'compare'
  | 'radar'
  | 'reading'
  | 'library'
  | 'settings';

export const DEFAULT_SEARCH_FILTERS: SearchFilterState = {
  mode: 'library',
  language: '',
  license: '',
  maturity: '',
  selfHostable: '',
  commercialFriendly: '',
  archived: 'false',
  minStars: '',
  sort: 'relevance',
  page: 1,
  nlEnabled: true,
};

interface ToastMessage {
  id: string;
  text: string;
  tone?: 'neutral' | 'success' | 'warning';
}

interface WorkspaceContextValue {
  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  selectedRepoFullName: string | null;
  openRepository: (fullName: string) => void;
  closeRepository: () => void;

  // Preserved search & discovery state across back navigation
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  submitGlobalSearch: (q: string) => void;
  applySavedSearch: (entry: SavedSearchEntry) => void;
  categoryFilter: string;
  setCategoryFilter: (cat: string) => void;
  capabilityFilter: string;
  setCapabilityFilter: (cap: string) => void;
  searchFilters: SearchFilterState;
  setSearchFilters: React.Dispatch<React.SetStateAction<SearchFilterState>>;
  resetSearchState: () => void;

  // Shared workspaces
  compareRepoNames: string[];
  toggleCompareRepo: (fullName: string) => void;
  setCompareRepoNames: (names: string[]) => void;

  remixSeedRepoNames: string[];
  addToRemixLab: (fullName: string) => void;
  loadReposIntoRemixLab: (fullNames: string[], customGoal?: string) => void;
  remixInitialGoal: string;

  readingPrimaryRepo: string | null;
  readingSecondaryRepo: string | null;
  openInReadingWorkspace: (fullName: string, secondary?: boolean) => void;
  setReadingSecondaryRepo: (fullName: string | null) => void;

  // Persisted workspace data
  collections: CollectionRecord[];
  collectionItems: CollectionItemRecord[];
  notes: ResearchNoteRecord[];
  savedComparisons: ComparisonRecord[];
  savedRemixes: RemixRecord[];
  followedRepos: FollowedRepoRecord[];
  activity: ActivityRecord[];
  viewedRepoNames: string[];
  rouletteExclusions: string[];
  addRouletteExclusion: (fullName: string) => void;
  clearRouletteExclusions: () => void;

  refreshWorkspaceData: () => Promise<void>;
  saveRepoToCollection: (repoFullName: string, collectionId?: number, status?: ResearchStatus) => Promise<void>;
  createCollection: (name: string, description?: string) => Promise<CollectionRecord | null>;
  updateCollectionDetails: (
    collectionId: number,
    patch: Partial<
      Pick<
        CollectionRecord,
        'name' | 'description' | 'findingsMarkdown' | 'questions' | 'decisions' | 'savedSearches' | 'isPublic'
      >
    >
  ) => Promise<CollectionRecord | null>;
  updateCollectionItem: (itemId: number, patch: Partial<CollectionItemRecord>) => Promise<void>;
  deleteCollectionItem: (itemId: number) => Promise<void>;
  deleteCollection: (collectionId: number) => Promise<void>;
  upsertResearchNote: (payload: Partial<ResearchNoteRecord> & { repoFullName: string }) => Promise<ResearchNoteRecord | null>;
  saveComparisonToDb: (title: string, repoFullNames: string[], notes?: string) => Promise<void>;
  deleteComparisonFromDb: (id: number) => Promise<void>;
  saveRemixToDb: (payload: Partial<RemixRecord>) => Promise<RemixRecord | null>;
  deleteRemixFromDb: (id: number) => Promise<void>;
  followRepo: (repoFullName: string) => Promise<void>;
  unfollowRepo: (repoFullName: string) => Promise<void>;
  checkFollowedUpdates: () => Promise<void>;
  logUserActivity: (actionType: string, repoFullName?: string, detail?: string) => Promise<void>;

  saveModalRepo: string | null;
  setSaveModalRepo: (fullName: string | null) => void;

  catalogRepos: RepositoryRecord[];
  refreshCatalog: () => Promise<void>;

  toasts: ToastMessage[];
  notify: (text: string, tone?: 'neutral' | 'success' | 'warning') => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user, authFetch, signInWithGoogle } = useAuth();

  const [activeNav, setActiveNavState] = useState<NavSection>('discover');
  const [selectedRepoFullName, setSelectedRepoFullName] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [capabilityFilter, setCapabilityFilter] = useState('');
  const [searchFilters, setSearchFilters] = useState<SearchFilterState>(DEFAULT_SEARCH_FILTERS);

  const [compareRepoNames, setCompareRepoNames] = useState<string[]>([
    'ollama/ollama',
    'vllm-project/vllm',
  ]);
  const [remixSeedRepoNames, setRemixSeedRepoNames] = useState<string[]>([
    'docling-project/docling',
    'duckdb/duckdb',
    'ollama/ollama',
  ]);
  const [remixInitialGoal, setRemixInitialGoal] = useState('');

  const [readingPrimaryRepo, setReadingPrimaryRepo] = useState<string | null>('ollama/ollama');
  const [readingSecondaryRepo, setReadingSecondaryRepo] = useState<string | null>(null);

  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [collectionItems, setCollectionItems] = useState<CollectionItemRecord[]>([]);
  const [notes, setNotes] = useState<ResearchNoteRecord[]>([]);
  const [savedComparisons, setSavedComparisons] = useState<ComparisonRecord[]>([]);
  const [savedRemixes, setSavedRemixes] = useState<RemixRecord[]>([]);
  const [followedRepos, setFollowedRepos] = useState<FollowedRepoRecord[]>([]);
  const [activity, setActivity] = useState<ActivityRecord[]>([]);
  const [viewedRepoNames, setViewedRepoNames] = useState<string[]>([]);
  const [rouletteExclusions, setRouletteExclusions] = useState<string[]>([]);

  const [saveModalRepo, setSaveModalRepo] = useState<string | null>(null);
  const [catalogRepos, setCatalogRepos] = useState<RepositoryRecord[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((text: string, tone: 'neutral' | 'success' | 'warning' = 'neutral') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/repositories?limit=500&sort=stars');
      if (res.ok) {
        const data = await res.json();
        setCatalogRepos(data.items ?? []);
      }
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    refreshCatalog();
  }, [refreshCatalog]);

  const refreshWorkspaceData = useCallback(async () => {
    if (!user) {
      setCollections([]);
      setCollectionItems([]);
      setNotes([]);
      setSavedComparisons([]);
      setSavedRemixes([]);
      setFollowedRepos([]);
      setActivity([]);
      return;
    }
    try {
      const [colRes, noteRes, compRes, remixRes, actRes, followRes] = await Promise.all([
        authFetch('/api/collections'),
        authFetch('/api/notes'),
        authFetch('/api/comparisons'),
        authFetch('/api/remixes'),
        authFetch('/api/activity'),
        authFetch('/api/radar/following'),
      ]);
      if (colRes.ok) {
        const d = await colRes.json();
        setCollections(d.collections ?? []);
        setCollectionItems(d.items ?? []);
      }
      if (noteRes.ok) {
        const d = await noteRes.json();
        setNotes(d.notes ?? []);
      }
      if (compRes.ok) {
        const d = await compRes.json();
        setSavedComparisons(d.comparisons ?? []);
      }
      if (remixRes.ok) {
        const d = await remixRes.json();
        setSavedRemixes(d.remixes ?? []);
      }
      if (actRes.ok) {
        const d = await actRes.json();
        setActivity(d.activity ?? []);
      }
      if (followRes.ok) {
        const d = await followRes.json();
        setFollowedRepos(d.followed ?? []);
      }
    } catch {
      // ignore
    }
  }, [user, authFetch]);

  useEffect(() => {
    refreshWorkspaceData();
  }, [refreshWorkspaceData]);

  const setActiveNav = (nav: NavSection) => {
    setSelectedRepoFullName(null);
    setActiveNavState(nav);
  };

  const logUserActivity = useCallback(
    async (actionType: string, repoFullName?: string, detail?: string) => {
      if (repoFullName) {
        setViewedRepoNames((prev) => (prev.includes(repoFullName) ? prev : [repoFullName, ...prev]));
      }
      if (!user) return;
      try {
        const res = await authFetch('/api/activity', {
          method: 'POST',
          body: JSON.stringify({ actionType, repoFullName, detail }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.log) setActivity((prev) => [data.log, ...prev.slice(0, 99)]);
        }
      } catch {
        // non-blocking
      }
    },
    [user, authFetch]
  );

  const openRepository = (fullName: string) => {
    setSelectedRepoFullName(fullName);
    logUserActivity('viewed', fullName, `Inspected ${fullName}`);
  };

  const closeRepository = () => {
    setSelectedRepoFullName(null);
  };

  const submitGlobalSearch = (q: string) => {
    setSearchQuery(q);
    setSearchFilters((prev) => ({ ...prev, page: 1 }));
    setSelectedRepoFullName(null);
    setActiveNavState('search');
  };

  const applySavedSearch = (entry: SavedSearchEntry) => {
    setSearchQuery(entry.query || '');
    setSearchFilters({ ...DEFAULT_SEARCH_FILTERS, ...(entry.filters || {}), page: 1 });
    setSelectedRepoFullName(null);
    setActiveNavState('search');
  };

  const resetSearchState = () => {
    setSearchQuery('');
    setCategoryFilter('');
    setCapabilityFilter('');
    setSearchFilters(DEFAULT_SEARCH_FILTERS);
  };

  const toggleCompareRepo = (fullName: string) => {
    setCompareRepoNames((prev) => {
      if (prev.includes(fullName)) {
        notify(`Removed ${fullName} from comparison.`);
        return prev.filter((x) => x !== fullName);
      }
      if (prev.length >= 4) {
        notify('Comparison workspace holds up to 4 repositories.', 'warning');
        return prev;
      }
      notify(`Added ${fullName} to Comparison Workspace.`, 'success');
      return [...prev, fullName];
    });
  };

  const addToRemixLab = (fullName: string) => {
    setRemixSeedRepoNames((prev) => {
      if (prev.includes(fullName)) {
        notify(`${fullName} is already in Remix Lab.`);
        return prev;
      }
      notify(`Added ${fullName} to Remix Lab.`, 'success');
      return [...prev, fullName];
    });
  };

  const loadReposIntoRemixLab = (fullNames: string[], customGoal = '') => {
    setRemixSeedRepoNames(fullNames);
    setRemixInitialGoal(customGoal);
    setSelectedRepoFullName(null);
    setActiveNavState('remix');
  };

  const openInReadingWorkspace = (fullName: string, secondary = false) => {
    if (secondary) {
      setReadingSecondaryRepo(fullName);
    } else {
      setReadingPrimaryRepo(fullName);
    }
    setSelectedRepoFullName(null);
    setActiveNavState('reading');
  };

  const requireSignedIn = async (): Promise<boolean> => {
    if (user) return true;
    notify('Sign in with Google to persist collections, notes, and blueprints.', 'warning');
    await signInWithGoogle();
    return Boolean(user);
  };

  const createCollection = async (name: string, description = ''): Promise<CollectionRecord | null> => {
    if (!(await requireSignedIn())) return null;
    const res = await authFetch('/api/collections', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    });
    if (!res.ok) {
      notify('Could not create collection.', 'warning');
      return null;
    }
    const data = await res.json();
    setCollections((prev) => [data.collection, ...prev]);
    notify(`Created collection "${name}".`, 'success');
    return data.collection;
  };

  const updateCollectionDetails = async (
    collectionId: number,
    patch: Partial<
      Pick<
        CollectionRecord,
        'name' | 'description' | 'findingsMarkdown' | 'questions' | 'decisions' | 'savedSearches' | 'isPublic'
      >
    >
  ): Promise<CollectionRecord | null> => {
    if (!(await requireSignedIn())) return null;
    const res = await authFetch(`/api/collections/${collectionId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      notify('Could not update workspace.', 'warning');
      return null;
    }
    const data = await res.json();
    setCollections((prev) => prev.map((c) => (c.id === collectionId ? data.collection : c)));
    return data.collection;
  };

  const saveRepoToCollection = async (
    repoFullName: string,
    collectionId?: number,
    status: ResearchStatus = 'Discover'
  ) => {
    if (!(await requireSignedIn())) return;
    let targetId = collectionId;
    if (!targetId) {
      if (collections.length === 0) {
        const created = await createCollection('Saved Discoveries', 'Personal open-source research library.');
        targetId = created?.id;
      } else {
        targetId = collections[0].id;
      }
    }
    if (!targetId) return;

    const res = await authFetch(`/api/collections/${targetId}/items`, {
      method: 'POST',
      body: JSON.stringify({ repoFullName, researchStatus: status }),
    });
    if (res.ok) {
      const data = await res.json();
      setCollectionItems((prev) => {
        const idx = prev.findIndex((i) => i.id === data.item.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = data.item;
          return next;
        }
        return [data.item, ...prev];
      });
      notify(`Saved ${repoFullName} to collection.`, 'success');
    } else {
      notify('Failed to save repository.', 'warning');
    }
  };

  const updateCollectionItem = async (itemId: number, patch: Partial<CollectionItemRecord>) => {
    if (!user) return;
    const res = await authFetch(`/api/collection-items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      setCollectionItems((prev) => prev.map((i) => (i.id === itemId ? data.item : i)));
    }
  };

  const deleteCollectionItem = async (itemId: number) => {
    if (!user) return;
    const res = await authFetch(`/api/collection-items/${itemId}`, { method: 'DELETE' });
    if (res.ok) {
      setCollectionItems((prev) => prev.filter((i) => i.id !== itemId));
      notify('Removed repository from collection.');
    }
  };

  const deleteCollection = async (collectionId: number) => {
    if (!user) return;
    const res = await authFetch(`/api/collections/${collectionId}`, { method: 'DELETE' });
    if (res.ok) {
      setCollections((prev) => prev.filter((c) => c.id !== collectionId));
      setCollectionItems((prev) => prev.filter((i) => i.collectionId !== collectionId));
      notify('Deleted collection.');
    }
  };

  const upsertResearchNote = async (
    payload: Partial<ResearchNoteRecord> & { repoFullName: string }
  ): Promise<ResearchNoteRecord | null> => {
    if (!(await requireSignedIn())) return null;
    const res = await authFetch('/api/notes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      notify('Failed to save research note.', 'warning');
      return null;
    }
    const data = await res.json();
    setNotes((prev) => {
      const idx = prev.findIndex((n) => n.id === data.note.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = data.note;
        return next;
      }
      return [data.note, ...prev];
    });
    notify(`Saved notebook for ${payload.repoFullName}.`, 'success');
    return data.note;
  };

  const saveComparisonToDb = async (title: string, repoFullNames: string[], notesText = '') => {
    if (!(await requireSignedIn())) return;
    const res = await authFetch('/api/comparisons', {
      method: 'POST',
      body: JSON.stringify({ title, repoFullNames, notes: notesText }),
    });
    if (res.ok) {
      const data = await res.json();
      setSavedComparisons((prev) => [data.comparison, ...prev]);
      notify('Saved comparison snapshot.', 'success');
    }
  };

  const deleteComparisonFromDb = async (id: number) => {
    if (!user) return;
    const res = await authFetch(`/api/comparisons/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setSavedComparisons((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const saveRemixToDb = async (payload: Partial<RemixRecord>): Promise<RemixRecord | null> => {
    if (!(await requireSignedIn())) return null;
    const res = await authFetch('/api/remixes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      notify('Failed to save Remix Lab blueprint.', 'warning');
      return null;
    }
    const data = await res.json();
    setSavedRemixes((prev) => {
      const idx = prev.findIndex((r) => r.id === data.remix.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = data.remix;
        return next;
      }
      return [data.remix, ...prev];
    });
    notify(`Saved blueprint "${data.remix.title}".`, 'success');
    return data.remix;
  };

  const deleteRemixFromDb = async (id: number) => {
    if (!user) return;
    const res = await authFetch(`/api/remixes/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setSavedRemixes((prev) => prev.filter((r) => r.id !== id));
      notify('Deleted Remix blueprint.');
    }
  };

  const followRepo = async (repoFullName: string) => {
    if (!(await requireSignedIn())) return;
    const res = await authFetch('/api/radar/follow', {
      method: 'POST',
      body: JSON.stringify({ repoFullName }),
    });
    if (res.ok) {
      const data = await res.json();
      setFollowedRepos((prev) => {
        if (prev.some((f) => f.repoFullName === repoFullName)) return prev;
        return [data.followed, ...prev];
      });
      notify(`Following ${repoFullName} on Open Source Radar.`, 'success');
    } else {
      notify('Could not follow repository.', 'warning');
    }
  };

  const unfollowRepo = async (repoFullName: string) => {
    if (!user) return;
    const [owner, name] = repoFullName.split('/');
    if (!owner || !name) return;
    const res = await authFetch(`/api/radar/follow/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setFollowedRepos((prev) => prev.filter((f) => f.repoFullName !== repoFullName));
      notify(`Unfollowed ${repoFullName}.`);
    }
  };

  const checkFollowedUpdates = async () => {
    if (!(await requireSignedIn())) return;
    const res = await authFetch('/api/radar/check-updates', { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      setFollowedRepos(data.followed ?? []);
      notify('Checked GitHub for followed repository updates.', 'success');
    } else {
      notify('Could not check repository updates right now.', 'warning');
    }
  };

  const addRouletteExclusion = (fullName: string) => {
    setRouletteExclusions((prev) => (prev.includes(fullName) ? prev : [...prev, fullName]));
    logUserActivity('roulette_skip', fullName, 'Viewed in Discovery Roulette');
  };

  const clearRouletteExclusions = () => {
    setRouletteExclusions([]);
    notify('Reset random discovery history.');
  };

  return (
    <WorkspaceContext.Provider
      value={{
        activeNav,
        setActiveNav,
        selectedRepoFullName,
        openRepository,
        closeRepository,
        searchQuery,
        setSearchQuery,
        submitGlobalSearch,
        applySavedSearch,
        categoryFilter,
        setCategoryFilter,
        capabilityFilter,
        setCapabilityFilter,
        searchFilters,
        setSearchFilters,
        resetSearchState,
        compareRepoNames,
        toggleCompareRepo,
        setCompareRepoNames,
        remixSeedRepoNames,
        addToRemixLab,
        loadReposIntoRemixLab,
        remixInitialGoal,
        readingPrimaryRepo,
        readingSecondaryRepo,
        openInReadingWorkspace,
        setReadingSecondaryRepo,
        collections,
        collectionItems,
        notes,
        savedComparisons,
        savedRemixes,
        followedRepos,
        activity,
        viewedRepoNames,
        rouletteExclusions,
        addRouletteExclusion,
        clearRouletteExclusions,
        refreshWorkspaceData,
        saveRepoToCollection,
        createCollection,
        updateCollectionDetails,
        updateCollectionItem,
        deleteCollectionItem,
        deleteCollection,
        upsertResearchNote,
        saveComparisonToDb,
        deleteComparisonFromDb,
        saveRemixToDb,
        deleteRemixFromDb,
        followRepo,
        unfollowRepo,
        checkFollowedUpdates,
        logUserActivity,
        saveModalRepo,
        setSaveModalRepo,
        catalogRepos,
        refreshCatalog,
        toasts,
        notify,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
