// Importer-Exporter Code (IEC) shown on business documents.
// The saved company record wins; this constant keeps the documents correct
// before the value is saved in the dashboard.
export const UDECS_IEC = 'AODPH1519N';
export const IEC_LABEL = 'IEC (Merchant Exporter)';
export function iecOf(company?: { iec?: string } | null): string {
  const saved = company && typeof company.iec === 'string' ? company.iec.trim() : '';
  return saved || UDECS_IEC;
}
