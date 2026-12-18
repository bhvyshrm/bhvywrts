import { createClient } from "@supabase/supabase-js"

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

let _adminClient: ReturnType<typeof createClient> | null = null

export function getSupabaseAdmin() {
  if (!_adminClient) {
    _adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  }
  return _adminClient
}

export function sb() {
  return getSupabaseAdmin().from("Story") as any
}

export function visitDb() {
  return getSupabaseAdmin().from("Visit") as any
}

export function likeDb() {
  return getSupabaseAdmin().from("StoryLike") as any
}

export function feedbackDb() {
  return getSupabaseAdmin().from("StoryFeedback") as any
}

export function appreciationDb() {
  return getSupabaseAdmin().from("story_appreciation") as any
}

export function appreciationTotalsDb() {
  return getSupabaseAdmin().from("story_appreciation_totals") as any
}


