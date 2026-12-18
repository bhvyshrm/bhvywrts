import type { NextRequest } from "next/server"
import {
  handleGetAppreciation,
  handlePostAppreciation,
} from "@/lib/appreciation-server"

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params
  return handleGetAppreciation(req, slug)
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params
  return handlePostAppreciation(req, slug)
}
