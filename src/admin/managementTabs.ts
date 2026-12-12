// Tabs the owner asked to take out of the Management dashboard on 12 Dec 2026:
// team notes, the developer health check, and the unused AI hub. Their code and
// data stay in the repo and in Firestore - only the navigation entry and the
// route are closed, so a rollback is a one-line change.
export const HIDDEN_MANAGEMENT_TABS = ['collaboration', 'software_health', 'ai_agent_hub'] as const;

export type HiddenManagementTab = (typeof HIDDEN_MANAGEMENT_TABS)[number];

export function isManagementTabHidden(tab: string): boolean {
  return (HIDDEN_MANAGEMENT_TABS as readonly string[]).includes(tab);
}
