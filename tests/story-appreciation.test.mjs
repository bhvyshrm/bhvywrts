import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { createRequire } from "node:module"
import ts from "typescript"
import { SignJWT } from "jose"
import {
  APPRECIATION_MAX,
  APPRECIATION_MIN,
  APPRECIATION_STEP,
  deriveAccentFromAmbientPalette,
  formatAppreciationExact,
  formatAppreciationValue,
  validateAppreciationScore,
} from "../src/lib/appreciation.ts"

const ROOT = process.cwd()
const require = createRequire(import.meta.url)

function loadAppreciationServer() {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-for-appreciation"
  process.env.STORY_ACCESS_SECRET =
    process.env.STORY_ACCESS_SECRET || "test-story-access-secret-for-appreciation"
  process.env.NEXT_PUBLIC_SUPABASE_URL =
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://example.supabase.co"
  process.env.SUPABASE_SERVICE_ROLE_KEY =
    process.env.SUPABASE_SERVICE_ROLE_KEY || "test-service-role-key"

  const cache = new Map()

  function compileTsModule(filePath) {
    if (cache.has(filePath)) return cache.get(filePath).exports

    const source = fs.readFileSync(filePath, "utf-8")
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    })

    const mod = { exports: {} }
    cache.set(filePath, mod)

    const customRequire = (specifier) => {
      if (specifier.startsWith("@/")) {
        const resolved = path.join(ROOT, "src", `${specifier.slice(2)}.ts`)
        if (fs.existsSync(resolved)) {
          return compileTsModule(resolved)
        }
      }
      if (specifier.startsWith("./") || specifier.startsWith("../")) {
        const resolved = path.resolve(path.dirname(filePath), `${specifier}.ts`)
        if (fs.existsSync(resolved)) {
          return compileTsModule(resolved)
        }
      }
      return require(specifier)
    }

    const wrapper = new vm.Script(
      `(function(exports, require, module, __filename, __dirname) {\n${outputText}\n})`
    )
    const fn = wrapper.runInThisContext()
    fn(mod.exports, customRequire, mod, filePath, path.dirname(filePath))
    return mod.exports
  }

  return compileTsModule(path.join(ROOT, "src/lib/appreciation-server.ts"))
}

function createStatefulMockRepo(stories) {
  const storyBySlug = new Map(stories.map((s) => [s.slug, s]))
  const rows = [] // { storyId, userId, readerId, fingerprintHash, score }

  return {
    rows,
    async findStoryBySlug(slug) {
      return storyBySlug.get(slug) || null
    },
    async getTotals(storyId) {
      const matching = rows.filter((r) => r.storyId === storyId)
      const totalAppreciation = matching.reduce((sum, r) => sum + r.score, 0)
      return { totalAppreciation, submissionCount: matching.length }
    },
    async findExistingSubmission(storyId, userId, readerId) {
      if (userId) {
        const byUser = rows.find((r) => r.storyId === storyId && r.userId === userId)
        if (byUser) return { score: byUser.score }
      }
      const byReader = rows.find((r) => r.storyId === storyId && r.readerId === readerId)
      return byReader ? { score: byReader.score } : null
    },
    async submitAtomic({ storyId, userId, readerId, fingerprintHash, score }) {
      const matching = rows.filter((r) => r.storyId === storyId)
      const currentTotal = matching.reduce((sum, r) => sum + r.score, 0)

      if (userId) {
        const existingUser = matching.find((r) => r.userId === userId)
        if (existingUser) {
          return {
            status: "duplicate",
            userScore: existingUser.score,
            totalAppreciation: currentTotal,
            submissionCount: matching.length,
          }
        }
      }

      const existingReader = matching.find((r) => r.readerId === readerId)
      if (existingReader) {
        return {
          status: "duplicate",
          userScore: existingReader.score,
          totalAppreciation: currentTotal,
          submissionCount: matching.length,
        }
      }

      if (fingerprintHash) {
        const fpCount = matching.filter((r) => r.fingerprintHash === fingerprintHash).length
        if (fpCount >= 5) {
          return {
            status: "rate_limited",
            userScore: null,
            totalAppreciation: currentTotal,
            submissionCount: matching.length,
          }
        }
      }

      rows.push({ storyId, userId, readerId, fingerprintHash, score })
      const updated = rows.filter((r) => r.storyId === storyId)
      return {
        status: "created",
        userScore: score,
        totalAppreciation: updated.reduce((sum, r) => sum + r.score, 0),
        submissionCount: updated.length,
      }
    },
  }
}

function makeRequest(url, { method = "GET", body, cookies = {}, headers = {} } = {}) {
  const { NextRequest } = require("next/server")
  const cookieHeader = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ")

  const reqHeaders = new Headers(headers)
  if (cookieHeader) reqHeaders.set("cookie", cookieHeader)
  if (body !== undefined && !reqHeaders.has("content-type")) {
    reqHeaders.set("content-type", "application/json")
  }

  return new NextRequest(url, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  })
}

test("Appreciation formatting & bounds validation", () => {
  assert.equal(APPRECIATION_MIN, 0)
  assert.equal(APPRECIATION_MAX, 1_000_000)
  assert.equal(APPRECIATION_STEP, 1_000)

  assert.equal(formatAppreciationValue(0), "0")
  assert.equal(formatAppreciationValue(500), "500")
  assert.equal(formatAppreciationValue(1_000), "1K")
  assert.equal(formatAppreciationValue(25_000), "25K")
  assert.equal(formatAppreciationValue(150_000), "150K")
  assert.equal(formatAppreciationValue(245_000), "245K")
  assert.equal(formatAppreciationValue(1_000_000), "1M")
  assert.equal(formatAppreciationValue(1_250_000), "1.25M")
  assert.equal(formatAppreciationExact(150_000), "150,000")

  assert.deepEqual(validateAppreciationScore(0), { valid: true, score: 0 })
  assert.deepEqual(validateAppreciationScore(1_000_000), { valid: true, score: 1_000_000 })
  assert.deepEqual(validateAppreciationScore(25_000), { valid: true, score: 25_000 })

  assert.equal(validateAppreciationScore(-1).valid, false)
  assert.equal(validateAppreciationScore(1_000_001).valid, false)
  assert.equal(validateAppreciationScore(12.5).valid, false)
  assert.equal(validateAppreciationScore(NaN).valid, false)
  assert.equal(validateAppreciationScore("25000").valid, false)
  assert.equal(validateAppreciationScore(null).valid, false)
})

test("Ambient accent derivation produces restrained AMOLED-compatible tones", () => {
  const fallback = deriveAccentFromAmbientPalette(null, null)
  assert.equal(fallback.hex, "#d4d4d8")

  const warm = deriveAccentFromAmbientPalette({
    primary: "95, 58, 30",
    secondary: "40, 24, 15",
    tertiary: "25, 16, 10",
    primaryHex: "#5f3a1e",
    secondaryHex: "#28180f",
    isFallback: false,
  })
  assert.match(warm.hex, /^#[0-9a-f]{6}$/)
  assert.notEqual(warm.hex, "#d4d4d8")
})

test("Migration 005: schema, constraints, indexes, RLS, and atomic RPC integrity", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/005_create_story_appreciation_tables.sql"),
    "utf-8"
  )

  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS story_appreciation"))
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS story_appreciation_totals"))
  assert.ok(sql.includes("appreciation_score >= 0 AND appreciation_score <= 1000000"))
  assert.ok(sql.includes("unique_story_appreciation_reader UNIQUE (story_id, reader_id)"))
  assert.ok(sql.includes("idx_story_appreciation_story_user_unique"))
  assert.ok(sql.includes("ALTER TABLE story_appreciation ENABLE ROW LEVEL SECURITY"))
  assert.ok(sql.includes("ALTER TABLE story_appreciation_totals ENABLE ROW LEVEL SECURITY"))
  assert.ok(sql.includes("CREATE OR REPLACE FUNCTION submit_story_appreciation"))
  assert.ok(sql.includes("FOR UPDATE"))
  assert.ok(sql.includes("COALESCE(SUM(sa.appreciation_score), 0)"))
  assert.ok(sql.includes("REVOKE ALL ON FUNCTION submit_story_appreciation"))
  assert.ok(sql.includes("TO service_role"))
})

test("API Flow: submit score, shared total across sessions, duplicate prevention, bounds, auth, and DB failures", async () => {
  const { handleGetAppreciation, handlePostAppreciation } = loadAppreciationServer()
  const repo = createStatefulMockRepo([
    { id: "story-1", slug: "midnight-letters", published: true, isLocked: false },
    { id: "story-2", slug: "draft-story", published: false, isLocked: false },
    { id: "story-3", slug: "secret-story", published: true, isLocked: true },
  ])

  const noRateLimit = () => ({ allowed: true, remaining: 10 })

  // 1. Initial GET returns 0 total and not submitted
  const get1 = await handleGetAppreciation(
    makeRequest("http://localhost:3000/api/stories/midnight-letters/appreciation", {
      headers: { "x-forwarded-for": "10.0.0.1", "user-agent": "BrowserA" },
    }),
    "midnight-letters",
    { repo }
  )
  assert.equal(get1.status, 200)
  const get1Json = await get1.json()
  assert.deepEqual(get1Json, {
    totalAppreciation: 0,
    submissionCount: 0,
    alreadySubmitted: false,
    userScore: null,
  })
  const readerCookieA = get1.cookies.get("bhavy-reader-id")?.value
  assert.ok(readerCookieA, "Server must issue signed bhavy-reader-id cookie")

  // 2. Minimum and maximum validation rejections
  for (const invalidScore of [-1, 1_000_001, 123.45, "50000", null]) {
    const badRes = await handlePostAppreciation(
      makeRequest("http://localhost:3000/api/stories/midnight-letters/appreciation", {
        method: "POST",
        cookies: { "bhavy-reader-id": readerCookieA },
        body: { score: invalidScore },
      }),
      "midnight-letters",
      { repo, checkRateLimitFn: noRateLimit }
    )
    assert.equal(badRes.status, 400, `Score ${String(invalidScore)} must return 400`)
  }

  // 3. Valid anonymous submission (150,000)
  const postA = await handlePostAppreciation(
    makeRequest("http://localhost:3000/api/stories/midnight-letters/appreciation", {
      method: "POST",
      cookies: { "bhavy-reader-id": readerCookieA },
      headers: { "x-forwarded-for": "10.0.0.1", "user-agent": "BrowserA" },
      body: { score: 150_000 },
    }),
    "midnight-letters",
    { repo, checkRateLimitFn: noRateLimit }
  )
  assert.equal(postA.status, 201)
  const postAJson = await postA.json()
  assert.equal(postAJson.totalAppreciation, 150_000)
  assert.equal(postAJson.userScore, 150_000)
  assert.equal(postAJson.alreadySubmitted, true)

  // 4. Duplicate submission from same anonymous reader cookie is blocked (409) and does not alter total
  const dupA = await handlePostAppreciation(
    makeRequest("http://localhost:3000/api/stories/midnight-letters/appreciation", {
      method: "POST",
      cookies: { "bhavy-reader-id": readerCookieA },
      headers: { "x-forwarded-for": "10.0.0.1", "user-agent": "BrowserA" },
      body: { score: 900_000 },
    }),
    "midnight-letters",
    { repo, checkRateLimitFn: noRateLimit }
  )
  assert.equal(dupA.status, 409)
  const dupAJson = await dupA.json()
  assert.equal(dupAJson.totalAppreciation, 150_000)
  assert.equal(dupAJson.userScore, 150_000)

  // 5. Reading updated shared total from a different browser/session
  const getB = await handleGetAppreciation(
    makeRequest("http://localhost:3000/api/stories/midnight-letters/appreciation", {
      headers: { "x-forwarded-for": "10.0.0.2", "user-agent": "BrowserB" },
    }),
    "midnight-letters",
    { repo }
  )
  assert.equal(getB.status, 200)
  const getBJson = await getB.json()
  assert.equal(getBJson.totalAppreciation, 150_000)
  assert.equal(getBJson.submissionCount, 1)
  assert.equal(getBJson.alreadySubmitted, false)

  // 6. Second visitor submits minimum boundary score (0)
  const readerCookieB = getB.cookies.get("bhavy-reader-id")?.value
  const postB = await handlePostAppreciation(
    makeRequest("http://localhost:3000/api/stories/midnight-letters/appreciation", {
      method: "POST",
      cookies: { "bhavy-reader-id": readerCookieB },
      headers: { "x-forwarded-for": "10.0.0.2", "user-agent": "BrowserB" },
      body: { score: 0 },
    }),
    "midnight-letters",
    { repo, checkRateLimitFn: noRateLimit }
  )
  assert.equal(postB.status, 201)
  const postBJson = await postB.json()
  assert.equal(postBJson.totalAppreciation, 150_000)
  assert.equal(postBJson.submissionCount, 2)
  assert.equal(postBJson.userScore, 0)

  // 7. Authenticated user submits maximum boundary score (1,000,000)
  const authSecret = new TextEncoder().encode(process.env.JWT_SECRET)
  const adminToken = await new SignJWT({ role: "admin", username: "bhavya" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("1d")
    .sign(authSecret)

  const postAuth = await handlePostAppreciation(
    makeRequest("http://localhost:3000/api/stories/midnight-letters/appreciation", {
      method: "POST",
      cookies: { "bhavy-auth": adminToken },
      headers: { "x-forwarded-for": "10.0.0.3", "user-agent": "BrowserC" },
      body: { score: 1_000_000 },
    }),
    "midnight-letters",
    { repo, checkRateLimitFn: noRateLimit }
  )
  assert.equal(postAuth.status, 201)
  const postAuthJson = await postAuth.json()
  assert.equal(postAuthJson.totalAppreciation, 1_150_000)
  assert.equal(postAuthJson.submissionCount, 3)

  // 8. Same authenticated user in a brand-new browser/cookie cannot submit a second time
  const dupAuthOtherBrowser = await handlePostAppreciation(
    makeRequest("http://localhost:3000/api/stories/midnight-letters/appreciation", {
      method: "POST",
      cookies: { "bhavy-auth": adminToken },
      headers: { "x-forwarded-for": "10.0.0.99", "user-agent": "BrowserD" },
      body: { score: 50_000 },
    }),
    "midnight-letters",
    { repo, checkRateLimitFn: noRateLimit }
  )
  assert.equal(dupAuthOtherBrowser.status, 409)
  assert.equal((await dupAuthOtherBrowser.json()).totalAppreciation, 1_150_000)

  // 9. Draft and locked stories protect access
  const draftRes = await handleGetAppreciation(
    makeRequest("http://localhost:3000/api/stories/draft-story/appreciation"),
    "draft-story",
    { repo }
  )
  assert.equal(draftRes.status, 404)

  const lockedRes = await handlePostAppreciation(
    makeRequest("http://localhost:3000/api/stories/secret-story/appreciation", {
      method: "POST",
      body: { score: 10_000 },
    }),
    "secret-story",
    { repo, checkRateLimitFn: noRateLimit }
  )
  assert.equal(lockedRes.status, 423)

  // 10. Rate-limited response (429)
  const limitedRes = await handlePostAppreciation(
    makeRequest("http://localhost:3000/api/stories/midnight-letters/appreciation", {
      method: "POST",
      body: { score: 20_000 },
    }),
    "midnight-letters",
    { repo, checkRateLimitFn: () => ({ allowed: false, remaining: 0 }) }
  )
  assert.equal(limitedRes.status, 429)

  // 11. Database failure handling returns clean 503 without leaking credentials
  const failingRepo = {
    ...repo,
    async getTotals() {
      throw new Error("connection refused")
    },
    async submitAtomic() {
      throw new Error("relation does not exist")
    },
  }
  const failGet = await handleGetAppreciation(
    makeRequest("http://localhost:3000/api/stories/midnight-letters/appreciation"),
    "midnight-letters",
    { repo: failingRepo }
  )
  assert.equal(failGet.status, 503)
  const failPost = await handlePostAppreciation(
    makeRequest("http://localhost:3000/api/stories/midnight-letters/appreciation", {
      method: "POST",
      body: { score: 25_000 },
    }),
    "midnight-letters",
    { repo: failingRepo, checkRateLimitFn: noRateLimit }
  )
  assert.equal(failPost.status, 503)
})

test("UI Integration: StoryAppreciationMeter renders inside StoryDetailView with AMOLED styling", () => {
  const component = fs.readFileSync(
    path.join(ROOT, "src/components/StoryAppreciationMeter.tsx"),
    "utf-8"
  )
  const storyDetail = fs.readFileSync(
    path.join(ROOT, "src/components/StoryDetailView.tsx"),
    "utf-8"
  )

  assert.ok(component.includes("How much did you like this story?"))
  assert.ok(component.includes("Give appreciation"))
  assert.ok(component.includes("Readers have given this story"))
  assert.ok(component.includes("bg-[#0A0A0A]"))
  assert.ok(component.includes("deriveAccentFromAmbientPalette"))
  assert.ok(!component.includes("setInterval"), "Component must not poll with setInterval")
  assert.ok(!component.includes("SUPABASE_SERVICE_ROLE_KEY"), "Never reference service key in frontend")

  const proseIndex = storyDetail.indexOf("reading-prose")
  const meterIndex = storyDetail.indexOf("<StoryAppreciationMeter")
  const signatureIndex = storyDetail.indexOf("Thank you for reading this far.")
  assert.ok(proseIndex !== -1 && meterIndex !== -1 && signatureIndex !== -1)
  assert.ok(
    proseIndex < meterIndex && meterIndex < signatureIndex,
    "StoryAppreciationMeter must appear directly after story prose and before signature"
  )
})
