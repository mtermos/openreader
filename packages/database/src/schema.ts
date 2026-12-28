// Auth tables (user, session, account, verification) are managed by Better Auth
// and are NOT part of the Drizzle schema. Only app-specific tables are exported here.

export {
  documents,
  userFolders,
  computeLimitAdmissions,
  computeLimitBuckets,
  computeLimitEvents,
  documentAudioUsage,
  userPreferences,
  studyDays,
  userOnboarding,
  documentSettings,
  audiobookRequests,
  userDocumentProgress,
  userDocumentBookmarks,
  documentPreviews,
  adminProviders,
  adminSettings,
  scheduledTasks,
  documentBlobLeases,
  storageCleanups,
} from './schema_sqlite';
