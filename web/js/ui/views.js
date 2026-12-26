/**
 * Compatibility barrel for Yadin Web UI views and modals.
 *
 * Every view and modal now lives in its own focused, single-responsibility module
 * under web/js/ui/. Existing callers importing from views.js continue working unchanged.
 */

export {
  generateStrongPassword,
  buildAndroidTopInstallPill,
  renderLoginView,
} from './loginView.js';
export { renderHomeView } from './homeView.js';
export {
  buildLibraryFilterModal,
  renderLibraryView,
  renderLibraryRows,
  filterConcepts,
} from './libraryView.js';
export { renderProgressView } from './progressView.js';
export { renderSettingsView } from './settingsView.js';
export { buildWordDetailModal } from './wordDetailModal.js';
export { buildPersonalWordModal } from './personalWordModal.js';
export { buildCategoryManagerModal } from './categoryManagerModal.js';
export { buildBatchImportModal } from './batchImportModal.js';
export { buildLibraryAuditModal } from './libraryAuditModal.js';
export {
  buildPromotePersonalToGlobalModal,
  buildGlobalWordModal,
  buildDifficultyCalibrationModal,
} from './globalWordModals.js';
export { buildEditProfileModal } from './profileModal.js';
