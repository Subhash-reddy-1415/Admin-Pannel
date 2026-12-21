export type ItemType = 'photo' | 'bio' | 'fake_flag'
export interface ModerationItem {
  id: string
  type: ItemType
  submitted_at: string
  user: { id: string; name: string; age: number; city: string; tenant: { name: string } | null }
  photo?: { media_id: string; label: string }
  bio?: { text: string }
  signals?: string[]
}
export const TYPE_LABEL: Record<ItemType, string> = { photo: 'Photo', bio: 'Bio text', fake_flag: 'Fake-profile flag' }
