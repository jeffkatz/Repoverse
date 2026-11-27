import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type {
  CodeReferenceEntry,
  FeasibilityAssessment,
  HighlightEntry,
  RemixSpecification,
  RepoConnectionRef,
  RepoDnaData,
  RepositoryIntelligence,
  SavedSearchEntry,
  TechnologyGenome,
  WorkspaceDecision,
  WorkspaceQuestion,
} from '../types/repoverse.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  photoUrl: text('photo_url'),
  preferences: jsonb('preferences').$type<{
    theme?: 'light' | 'dark' | 'system';
    aiProvider?: 'gemini' | 'custom' | 'offline';
    customEndpoint?: string;
    customModel?: string;
  }>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const repositories = pgTable('repositories', {
  id: serial('id').primaryKey(),
  githubId: bigint('github_id', { mode: 'number' }).notNull().unique(),
  owner: text('owner').notNull(),
  name: text('name').notNull(),
  fullName: text('full_name').notNull().unique(),
  repoUrl: text('repo_url').notNull().unique(),
  homepageUrl: text('homepage_url'),
  description: text('description').notNull(),
  primaryCategory: text('primary_category').notNull(),
  categories: jsonb('categories').$type<string[]>().notNull().default([]),
  topics: jsonb('topics').$type<string[]>().notNull().default([]),
  capabilities: jsonb('capabilities').$type<string[]>().notNull().default([]),
  primaryLanguage: text('primary_language'),
  languages: jsonb('languages').$type<Record<string, number>>().default({}),
  licenseName: text('license_name'),
  spdxId: text('spdx_id'),
  licenseStatus: text('license_status').notNull().default('unknown'),
  stars: integer('stars').notNull().default(0),
  forks: integer('forks').notNull().default(0),
  openIssues: integer('open_issues').notNull().default(0),
  defaultBranch: text('default_branch').notNull().default('main'),
  archived: boolean('archived').notNull().default(false),
  readmeAvailable: boolean('readme_available').notNull().default(true),
  selfHostable: boolean('self_hostable').notNull().default(false),
  commercialFriendly: boolean('commercial_friendly').notNull().default(true),
  maturity: text('maturity').notNull().default('established'),
  discoveryModes: jsonb('discovery_modes').$type<string[]>().notNull().default([]),
  featured: boolean('featured').notNull().default(false),
  editorialSummary: text('editorial_summary').notNull(),
  whyInteresting: text('why_interesting').notNull(),
  potentialApplications: jsonb('potential_applications').$type<string[]>().notNull().default([]),
  limitations: jsonb('limitations').$type<string[]>().notNull().default([]),
  repoDna: jsonb('repo_dna').$type<RepoDnaData>().notNull(),
  intelligence: jsonb('intelligence').$type<RepositoryIntelligence | null>(),
  technologyGenome: jsonb('technology_genome').$type<TechnologyGenome | null>(),
  analysisVersion: integer('analysis_version').notNull().default(1),
  contentFingerprint: text('content_fingerprint'),
  connections: jsonb('connections').$type<RepoConnectionRef[]>().notNull().default([]),
  repoCreatedAt: text('repo_created_at'),
  lastUpdatedAt: text('last_updated_at'),
  dataSource: text('data_source').notNull().default('curated_github'),
  verifiedAt: timestamp('verified_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const githubCache = pgTable('github_cache', {
  cacheKey: text('cache_key').primaryKey(),
  payload: jsonb('payload').notNull(),
  etag: text('etag'),
  fetchedAt: timestamp('fetched_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at').notNull(),
});

export const collections = pgTable('collections', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description'),
  isPublic: boolean('is_public').notNull().default(false),
  shareToken: text('share_token').unique(),
  findingsMarkdown: text('findings_markdown').notNull().default(''),
  questions: jsonb('questions').$type<WorkspaceQuestion[]>().notNull().default([]),
  decisions: jsonb('decisions').$type<WorkspaceDecision[]>().notNull().default([]),
  savedSearches: jsonb('saved_searches').$type<SavedSearchEntry[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const collectionItems = pgTable('collection_items', {
  id: serial('id').primaryKey(),
  collectionId: integer('collection_id')
    .references(() => collections.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  repoFullName: text('repo_full_name').notNull(),
  researchStatus: text('research_status').notNull().default('Discover'),
  isFavorite: boolean('is_favorite').notNull().default(false),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  readingProgress: integer('reading_progress').notNull().default(0),
  notes: text('notes').notNull().default(''),
  addedAt: timestamp('added_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const researchNotes = pgTable('research_notes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  repoFullName: text('repo_full_name').notNull(),
  title: text('title').notNull(),
  content: text('content').notNull().default(''),
  highlights: jsonb('highlights').$type<HighlightEntry[]>().notNull().default([]),
  extractedInstall: text('extracted_install').notNull().default(''),
  codeReferences: jsonb('code_references').$type<CodeReferenceEntry[]>().notNull().default([]),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const comparisons = pgTable('comparisons', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  repoFullNames: jsonb('repo_full_names').$type<string[]>().notNull().default([]),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const remixes = pgTable('remixes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  variation: text('variation').notNull().default('minimum_viable'),
  customRequirements: text('custom_requirements').notNull().default(''),
  notes: text('notes').notNull().default(''),
  nodes: jsonb('nodes').$type<any[]>().notNull().default([]),
  edges: jsonb('edges').$type<any[]>().notNull().default([]),
  groups: jsonb('groups').$type<any[]>().notNull().default([]),
  specification: jsonb('specification').$type<RemixSpecification | null>(),
  feasibility: jsonb('feasibility').$type<FeasibilityAssessment | null>(),
  isPublic: boolean('is_public').notNull().default(false),
  shareToken: text('share_token').unique(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const followedRepos = pgTable('followed_repos', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  repoFullName: text('repo_full_name').notNull(),
  lastSeenUpdatedAt: text('last_seen_updated_at'),
  lastSeenStars: integer('last_seen_stars').notNull().default(0),
  lastCheckedAt: timestamp('last_checked_at').defaultNow().notNull(),
  signals: jsonb('signals')
    .$type<Array<{ detectedAt: string; kind: 'updated' | 'release' | 'archived' | 'synced'; message: string }>>()
    .notNull()
    .default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspaceComments = pgTable('workspace_comments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  targetType: text('target_type').notNull(),
  targetId: integer('target_id').notNull(),
  authorName: text('author_name').notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  actionType: text('action_type').notNull(),
  repoFullName: text('repo_full_name'),
  detail: text('detail'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  collections: many(collections),
  collectionItems: many(collectionItems),
  researchNotes: many(researchNotes),
  comparisons: many(comparisons),
  remixes: many(remixes),
  followedRepos: many(followedRepos),
  workspaceComments: many(workspaceComments),
  activityLogs: many(activityLogs),
}));

export const collectionsRelations = relations(collections, ({ one, many }) => ({
  owner: one(users, {
    fields: [collections.userId],
    references: [users.id],
  }),
  items: many(collectionItems),
}));

export const collectionItemsRelations = relations(collectionItems, ({ one }) => ({
  collection: one(collections, {
    fields: [collectionItems.collectionId],
    references: [collections.id],
  }),
  user: one(users, {
    fields: [collectionItems.userId],
    references: [users.id],
  }),
}));
