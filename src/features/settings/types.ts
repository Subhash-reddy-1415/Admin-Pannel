export interface NumField { key: string; label: string; hint: string; min: number; max: number; unit: string; value: number }
export interface FlagItem { key: string; label: string; description: string; critical: boolean; enabled: boolean }
export interface SettingsData {
  flags: { version: number; items: FlagItem[] }
  weights: { version: number; items: NumField[]; total: number }
  interest: { version: number; items: NumField[] }
  uploads: { version: number; items: NumField[]; photo_types: { options: string[]; value: string[] } }
}
export interface HistoryRow { id: string; at: string; actor: string; section: 'flags' | 'weights' | 'interest' | 'uploads'; reason: string; changes: { key: string; label: string; from: string; to: string }[] }
export const SECTION_LABEL: Record<HistoryRow['section'], string> = { flags: 'Feature flags', weights: 'Compatibility weights', interest: 'Interest limits', uploads: 'Upload limits' }
