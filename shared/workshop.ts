import type { PackGameId, ContentKind } from './catalog.ts'

export type WorkshopSettings = { accepting: boolean; autoApprove: boolean }
export type PackStatus = 'pending' | 'published' | 'rejected' | 'hidden'
export const statusText: Record<PackStatus, string> = {
  pending: '待审核', published: '已发布', rejected: '已退回', hidden: '已下架',
}
export type ReviewAction = { action: 'approve' | 'reject' | 'hide'; revision: number; reason?: string }

export type PackSummary = {
  id: string; gameId: PackGameId; kind: ContentKind
  title: string; author: string; description: string; count: number
  revision: number; updatedAt: number; mine: boolean
  status?: PackStatus; reason?: string; publishedRevision?: number | null; manualOnly?: boolean
}
export type PackDetail = PackSummary & { words: string[] }
export type PackInput = Pick<PackDetail, 'gameId' | 'kind' | 'title' | 'author' | 'description' | 'words'>
export type PackList = { items: PackSummary[]; total: number }
export type PackChoice = Pick<PackSummary, 'id' | 'title' | 'author' | 'count'>
export const limits = { min: 8, max: 120, word: 16, title: 20, author: 10, description: 80 }
