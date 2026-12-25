// Boss 25 Dec: Overview should open quickly after the PIN. While the PIN screen
// is still on show, download the dashboard chunks and the cached catalog, so the
// first screen after unlock is not waiting on a download. No data is faked and
// nothing is written.
import { fetchPublicCatalog } from '../firebase/publicCatalog';

let started = false;

export function warmAdminDashboard() {
  if (started) return;
  started = true;
  void import('../components/admin/AdminOverview').catch(() => {});
  void import('../components/admin/AdminInventory').catch(() => {});
  void fetchPublicCatalog().catch(() => {});
}
