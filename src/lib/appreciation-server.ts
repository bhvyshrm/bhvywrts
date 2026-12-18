import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { jwtVerify } from "jose"
import { getSupabaseAdmin } from "@/lib/supabase"
import { getTokenFromRequest, verifyToken } from "@/lib/auth"
import { checkRateLimit } from "@/lib/rate-limit"
import { getOrCreateReaderId, applyReaderCookie } from "@/lib/reader-id"
import { validateAppreciationScore } from "@/lib/appreciation"
import type { StoryAppreciationState } from "@/types"

interface StoryLookup {
  id: string
  slug: string
  published: boolean
  isLocked: boolean
}

export interface AppreciationRepo {
  findStoryBySlug(slug: string): Promise<StoryLookup | null>
  getTotals(storyId: string): Promise<{ totalAppreciation: number; submissionCount: number }>
  findExistingSubmission(
    storyId: string,
    userId: string | null,
    readerId: string
  ): Promise<{ score: number } | null>
  submitAtomic(input: {
    storyId: string
    userId: string | null
    readerId: string
    fingerprintHash: string | null
    score: number
  }): Promise<{
    status: "created" | "duplicate" | "rate_limited"
    userScore: number | null
    totalAppreciation: number
    submissionCount: number
  }>
}

export interface AppreciationDeps {
  repo?: AppreciationRepo
  checkRateLimitFn?: typeof checkRateLimit
  getOrCreateReaderIdFn?: typeof getOrCreateReaderId
}

interface QueryResult<T> {
  data: T | null
  error: { message: string } | null
}

interface UntypedSelectBuilder<T> {
  eq(column: string, value: string): UntypedSelectBuilder<T>
  single(): Promise<QueryResult<T>>
  maybeSingle(): Promise<QueryResult<T>>
}

interface UntypedSupabaseClient {
  from(table: string): {
    select<T = Record<string, unknown>>(columns: string): UntypedSelectBuilder<T>
  }
  rpc(
    fn: string,
    args: Record<string, unknown>
  ): Promise<QueryResult<Array<Record<string, unknown>> | Record<string, unknown>>>
}

function getFingerprintSecret(): string {
  return process.env.JWT_SECRET || process.env.STORY_ACCESS_SECRET || "bhavy-appreciation-fp-salt"
}

export function getClientIp(req: NextRequest): string {
  return (
    req.headers.get("cf-connecting-ip")?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    ""
  )
}

export function computeFingerprintHash(req: NextRequest): string | null {
  const ip = getClientIp(req)
  const ua = req.headers.get("user-agent")?.trim() || ""
  if (!ip) return null

  return crypto
    .createHmac("sha256", getFingerprintSecret())
    .update(`${ip}|${ua}`)
    .digest("hex")
    .slice(0, 32)
}

async function hasStoryAccess(req: NextRequest, slug: string): Promise<boolean> {
  const token = req.cookies.get("bhavy-story-access")?.value
  const secret = process.env.STORY_ACCESS_SECRET
  if (!token || !secret) return false

  try {
    const key = new TextEncoder().encode(secret)
    const { payload } = await jwtVerify(token, key)
    return payload.type === "story-access" && payload.slug === slug
  } catch {
    return false
  }
}

async function getAuthenticatedUserId(req: NextRequest): Promise<{
  isAdmin: boolean
  userId: string | null
}> {
  const token = getTokenFromRequest(req)
  if (!token) return { isAdmin: false, userId: null }

  const payload = await verifyToken(token)
  if (!payload || !payload.username) {
    return { isAdmin: false, userId: null }
  }

  return {
    isAdmin: payload.role === "admin",
    userId: `admin:${payload.username}`,
  }
}

function createSupabaseAppreciationRepo(): AppreciationRepo {
  const admin = getSupabaseAdmin() as unknown as UntypedSupabaseClient

  return {
    async findStoryBySlug(slug: string) {
      const { data, error } = await admin
        .from("Story")
        .select<{ id: string; slug: string; published: boolean; isLocked: boolean }>(
          "id, slug, published, isLocked"
        )
        .eq("slug", slug)
        .single()

      if (error || !data) return null
      return {
        id: String(data.id),
        slug: String(data.slug),
        published: Boolean(data.published),
        isLocked: Boolean(data.isLocked),
      }
    },

    async getTotals(storyId: string) {
      const { data, error } = await admin
        .from("story_appreciation_totals")
        .select<{ total_appreciation: number | string; submission_count: number | string }>(
          "total_appreciation, submission_count"
        )
        .eq("story_id", storyId)
        .maybeSingle()

      if (error) {
        throw new Error(`Failed to fetch appreciation totals: ${error.message}`)
      }

      return {
        totalAppreciation: Number(data?.total_appreciation ?? 0),
        submissionCount: Number(data?.submission_count ?? 0),
      }
    },

    async findExistingSubmission(storyId: string, userId: string | null, readerId: string) {
      if (userId) {
        const { data: byUser, error: userErr } = await admin
          .from("story_appreciation")
          .select<{ appreciation_score: number }>("appreciation_score")
          .eq("story_id", storyId)
          .eq("user_id", userId)
          .maybeSingle()

        if (userErr) {
          throw new Error(`Failed to check user appreciation: ${userErr.message}`)
        }
        if (byUser) {
          return { score: Number(byUser.appreciation_score) }
        }
      }

      const { data: byReader, error: readerErr } = await admin
        .from("story_appreciation")
        .select<{ appreciation_score: number }>("appreciation_score")
        .eq("story_id", storyId)
        .eq("reader_id", readerId)
        .maybeSingle()

      if (readerErr) {
        throw new Error(`Failed to check reader appreciation: ${readerErr.message}`)
      }

      return byReader ? { score: Number(byReader.appreciation_score) } : null
    },

    async submitAtomic(input) {
      const { data, error } = await admin.rpc("submit_story_appreciation", {
        p_story_id: input.storyId,
        p_user_id: input.userId,
        p_reader_id: input.readerId,
        p_fingerprint_hash: input.fingerprintHash,
        p_score: input.score,
      })

      if (error) {
        throw new Error(`Appreciation RPC failed: ${error.message}`)
      }

      const row = Array.isArray(data) ? data[0] : data
      if (!row || typeof row.status !== "string") {
        throw new Error("Appreciation RPC returned empty response")
      }

      return {
        status: row.status as "created" | "duplicate" | "rate_limited",
        userScore:
          row.user_score !== null && row.user_score !== undefined
            ? Number(row.user_score)
            : null,
        totalAppreciation: Number(row.total_appreciation ?? 0),
        submissionCount: Number(row.submission_count ?? 0),
      }
    },
  }
}

function jsonWithNoStore(
  body: unknown,
  init?: ResponseInit,
  newReaderCookie?: string
): NextResponse {
  const res = NextResponse.json(body, {
    ...init,
    headers: {
      "Cache-Control": "no-store, private",
      ...(init?.headers || {}),
    },
  })

  if (newReaderCookie) {
    applyReaderCookie(res, newReaderCookie)
  }

  return res
}

export async function handleGetAppreciation(
  req: NextRequest,
  slug: string,
  deps: AppreciationDeps = {}
): Promise<NextResponse> {
  const repo = deps.repo ?? createSupabaseAppreciationRepo()
  const getReader = deps.getOrCreateReaderIdFn ?? getOrCreateReaderId

  try {
    const story = await repo.findStoryBySlug(slug)
    if (!story) {
      return jsonWithNoStore({ error: "Story not found." }, { status: 404 })
    }

    const auth = await getAuthenticatedUserId(req)
    if (!story.published && !auth.isAdmin) {
      return jsonWithNoStore({ error: "Story not found." }, { status: 404 })
    }

    if (story.isLocked && !auth.isAdmin && !(await hasStoryAccess(req, slug))) {
      return jsonWithNoStore({ error: "Story is locked." }, { status: 423 })
    }

    const session = await getReader(req)

    const [totals, existing] = await Promise.all([
      repo.getTotals(story.id),
      repo.findExistingSubmission(story.id, auth.userId, session.readerId),
    ])

    const payload: StoryAppreciationState = {
      totalAppreciation: totals.totalAppreciation,
      submissionCount: totals.submissionCount,
      alreadySubmitted: existing !== null,
      userScore: existing ? existing.score : null,
    }

    return jsonWithNoStore(payload, { status: 200 }, session.newCookieValue)
  } catch (err) {
    console.error("Story appreciation GET error:", err)
    return jsonWithNoStore(
      { error: "Unable to load appreciation totals right now." },
      { status: 503 }
    )
  }
}

export async function handlePostAppreciation(
  req: NextRequest,
  slug: string,
  deps: AppreciationDeps = {}
): Promise<NextResponse> {
  const repo = deps.repo ?? createSupabaseAppreciationRepo()
  const rateLimit = deps.checkRateLimitFn ?? checkRateLimit
  const getReader = deps.getOrCreateReaderIdFn ?? getOrCreateReaderId

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return jsonWithNoStore({ error: "Invalid request payload." }, { status: 400 })
  }

  if (!body || typeof body !== "object") {
    return jsonWithNoStore({ error: "Invalid request payload." }, { status: 400 })
  }

  const scoreValidation = validateAppreciationScore(
    (body as Record<string, unknown>).score
  )
  if (!scoreValidation.valid) {
    return jsonWithNoStore({ error: scoreValidation.error }, { status: 400 })
  }

  try {
    const story = await repo.findStoryBySlug(slug)
    if (!story) {
      return jsonWithNoStore({ error: "Story not found." }, { status: 404 })
    }

    const auth = await getAuthenticatedUserId(req)
    if (!story.published && !auth.isAdmin) {
      return jsonWithNoStore({ error: "Story not found." }, { status: 404 })
    }

    if (story.isLocked && !auth.isAdmin && !(await hasStoryAccess(req, slug))) {
      return jsonWithNoStore({ error: "Story is locked." }, { status: 423 })
    }

    const session = await getReader(req)
    const ip = getClientIp(req) || "local"

    const ipRate = rateLimit(`appreciation:ip:${ip}`, 15, 10 * 60 * 1000)
    const readerRate = rateLimit(`appreciation:reader:${session.readerId}`, 10, 10 * 60 * 1000)
    if (!ipRate.allowed || !readerRate.allowed) {
      return jsonWithNoStore(
        { error: "You have submitted appreciation recently. Please try again in a few minutes." },
        { status: 429 },
        session.newCookieValue
      )
    }

    const fingerprintHash = computeFingerprintHash(req)
    const result = await repo.submitAtomic({
      storyId: story.id,
      userId: auth.userId,
      readerId: session.readerId,
      fingerprintHash,
      score: scoreValidation.score,
    })

    if (result.status === "rate_limited") {
      return jsonWithNoStore(
        {
          error: "Too many appreciation submissions from this connection for this story. Please try again later.",
          totalAppreciation: result.totalAppreciation,
          submissionCount: result.submissionCount,
        },
        { status: 429 },
        session.newCookieValue
      )
    }

    if (result.status === "duplicate") {
      return jsonWithNoStore(
        {
          error: "You have already submitted your appreciation for this story.",
          alreadySubmitted: true,
          userScore: result.userScore,
          totalAppreciation: result.totalAppreciation,
          submissionCount: result.submissionCount,
        },
        { status: 409 },
        session.newCookieValue
      )
    }

    return jsonWithNoStore(
      {
        success: true,
        alreadySubmitted: true,
        userScore: result.userScore ?? scoreValidation.score,
        totalAppreciation: result.totalAppreciation,
        submissionCount: result.submissionCount,
      },
      { status: 201 },
      session.newCookieValue
    )
  } catch (err) {
    console.error("Story appreciation POST error:", err)
    return jsonWithNoStore(
      { error: "Unable to save your appreciation right now. Please try again." },
      { status: 503 }
    )
  }
}
