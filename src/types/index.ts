export interface Story {
  id: string
  title: string
  subtitle: string
  slug: string
  content: string
  excerpt: string
  category: string
  tags: string
  coverImage: string
  published: boolean
  isLocked: boolean
  featured: boolean
  wordCount: number
  readingTime: number
  likeCount?: number
  createdAt: string
  updatedAt: string
}

export interface StoryLike {
  id: string
  storyId: string
  readerId: string
  createdAt: string
}

export interface StoryAppreciation {
  id: string
  story_id: string
  user_id: string | null
  reader_id: string
  appreciation_score: number
  created_at: string
  updated_at: string
}

export interface StoryAppreciationTotals {
  story_id: string
  total_appreciation: number
  submission_count: number
  updated_at: string
}

export interface StoryAppreciationState {
  totalAppreciation: number
  submissionCount: number
  alreadySubmitted: boolean
  userScore: number | null
}

export type FeedbackStatus = "unread" | "read" | "archived"

export interface StoryFeedback {
  id: string
  storyId: string | null
  storyTitle: string | null
  storySlug: string | null
  name: string
  message: string
  status: FeedbackStatus
  createdAt: string
  readAt?: string | null
}

export interface FeedbackCounts {
  total: number
  unread: number
  read: number
  archived: number
}

export interface EditorMetrics {
  words: number
  characters: number
  paragraphs: number
  readingTime: number
}

export type WritingMode = "normal" | "focus" | "typewriter" | "zen" | "fullscreen"

