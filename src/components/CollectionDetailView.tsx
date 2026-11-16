"use client"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import { ArrowLeft, Moon, Feather } from "lucide-react"
import { Navbar } from "@/components/Navbar"
import { Footer } from "@/components/Footer"
import { StoryCard } from "@/components/StoryCard"
import { ReadingProgress } from "@/components/ReadingProgress"
import { FloatingWriteButton } from "@/components/FloatingWriteButton"
import { supabase } from "@/lib/supabase-client"
import {
  COLLECTIONS,
  COLLECTION_DESCRIPTIONS,
  COLLECTION_ACCENTS,
  parseStoryTags,
  type CollectionType,
} from "@/lib/constants"
import { useAmbientStore } from "@/lib/store"
import type { Story } from "@/types"

interface GroupedMonth {
  month: number
  label: string
  stories: Story[]
}

interface GroupedYear {
  year: number
  months: GroupedMonth[]
}

function toDate(s: Story): Date | null {
  const d = new Date(s.createdAt)
  return Number.isNaN(d.getTime()) ? null : d
}

function groupByDate(stories: Story[]): { years: GroupedYear[]; undated: Story[] } {
  const dated: Array<{ story: Story; date: Date }> = []
  const undated: Story[] = []
  for (const s of stories) {
    const d = toDate(s)
    if (d) dated.push({ story: s, date: d })
    else undated.push(s)
  }
  dated.sort((a, b) => b.date.getTime() - a.date.getTime())

  const yearMap = new Map<number, GroupedYear>()
  const monthMap = new Map<number, GroupedMonth>()

  for (const { story, date } of dated) {
    const year = date.getFullYear()
    const month = date.getMonth()
    const monthKey = year * 12 + month
    let groupYear = yearMap.get(year)
    if (!groupYear) {
      groupYear = { year, months: [] }
      yearMap.set(year, groupYear)
    }
    let groupMonth = monthMap.get(monthKey)
    if (!groupMonth) {
      groupMonth = {
        month,
        label: date.toLocaleDateString("en-US", { month: "long" }),
        stories: [],
      }
      monthMap.set(monthKey, groupMonth)
      groupYear.months.push(groupMonth)
    }
    groupMonth.stories.push(story)
  }

  const years = Array.from(yearMap.values()).sort((a, b) => b.year - a.year)
  for (const y of years) y.months.sort((a, b) => b.month - a.month)

  return { years, undated }
}

export function CollectionDetailView({ slug }: { slug: string }) {
  const collection = useMemo<CollectionType | null>(() => {
    const needle = decodeURIComponent(slug).toLowerCase()
    return COLLECTIONS.find((c) => c.toLowerCase() === needle) || null
  }, [slug])

  const [stories, setStories] = useState<Story[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      try {
        const { data } = await supabase
          .from("Story")
          .select("*")
          .eq("published", true)
          .order("createdAt", { ascending: false })
        if (data) {
          const filtered = data.filter((s) => {
            const tags = parseStoryTags(s.tags)
            return tags.collection === collection
          })
          setStories(filtered)
          if (filtered[0]?.coverImage) {
            useAmbientStore.getState().setBgImage(filtered[0].coverImage)
          }
        }
      } catch {}
      setLoading(false)
    }
    if (collection) load()
    else setLoading(false)
  }, [collection])

  const grouped = useMemo(() => groupByDate(stories), [stories])

  return (
    <div className="relative min-h-screen bg-[#000000]">
      <ReadingProgress />
      <Navbar />
      <main id="main-content" className="pt-32 md:pt-40">
        <div className="max-w-[1560px] 2xl:max-w-[1740px] mx-auto px-4 sm:px-6 md:px-8 lg:px-12 xl:px-16 pb-16">
          {!collection ? (
            <div className="text-center py-24 bg-[#0D0D0D] border border-white/10 rounded-[32px] p-8 max-w-lg mx-auto">
              <Moon className="w-10 h-10 text-[#777777] mx-auto mb-4 opacity-40" />
              <p className="text-lg font-[var(--font-instrument-serif)] text-[#B3B3B3]">
                This collection hasn&apos;t been opened yet.
              </p>
              <Link
                href="/collections"
                className="inline-flex items-center gap-1.5 text-xs text-white mt-5 px-4 py-2 rounded-full bg-[#171717] border border-white/10 hover:bg-[#222222] transition-all"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to collections
              </Link>
            </div>
          ) : (
            <>
              {/* Collection header */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                className="bg-[#0D0D0D] border border-white/10 rounded-[32px] md:rounded-[36px] p-8 md:p-12 text-center mb-14 max-w-3xl mx-auto relative overflow-hidden"
              >
                <Link
                  href="/collections"
                  className="inline-flex items-center gap-1.5 text-xs text-[#B3B3B3] hover:text-white transition-all mb-6 px-3.5 py-1.5 rounded-full bg-[#171717] border border-white/10"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  All collections
                </Link>
                <div className="flex items-center justify-center gap-2 mb-4">
                  <Moon
                    className="w-4 h-4 text-white"
                    aria-hidden="true"
                  />
                  <span className="text-[10px] uppercase tracking-[0.3em] text-[#777777] font-[var(--font-grotesk)]">
                    Collection
                  </span>
                </div>
                <h1 className="text-4xl md:text-6xl text-white font-[var(--font-instrument-serif)] tracking-tight">
                  {collection}
                </h1>
                <p className="text-sm md:text-base text-[#B3B3B3] mt-4 max-w-md mx-auto leading-relaxed">
                  {COLLECTION_DESCRIPTIONS[collection]}
                </p>
                <div className="inline-flex items-center gap-2 mt-5 px-3 py-1 rounded-full bg-[#0A0A0A] border border-white/10 text-xs text-[#777777] font-[var(--font-grotesk)]">
                  <span>
                    {stories.length} {stories.length === 1 ? "story" : "stories"}
                  </span>
                  <span>·</span>
                  <span>newest first</span>
                </div>
              </motion.div>

              {loading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="h-80 rounded-[28px] bg-[#0D0D0D] border border-white/10 animate-pulse" />
                  ))}
                </div>
              ) : stories.length === 0 ? (
                <div className="text-center py-24">
                  <Feather className="w-10 h-10 text-[#777777] mx-auto mb-4 opacity-40" />
                  <p className="text-lg font-[var(--font-instrument-serif)] text-[#B3B3B3]">
                    Nothing has been written here yet.
                  </p>
                  <p className="text-sm text-[#777777] mt-2">
                    This collection is still waiting for its first story.
                  </p>
                </div>
              ) : (
                <div className="space-y-14">
                  {grouped.years.map((yearGroup) => (
                    <section key={yearGroup.year}>
                      <div className="flex items-center gap-4 mb-7">
                        <h2 className="font-[var(--font-instrument-serif)] text-2xl md:text-3xl text-white">
                          {yearGroup.year}
                        </h2>
                        <span className="h-px flex-1 bg-white/10" />
                      </div>

                      <div className="space-y-10">
                        {yearGroup.months.map((monthGroup) => (
                          <div key={`${yearGroup.year}-${monthGroup.month}`}>
                            <div className="flex items-center gap-3 mb-5">
                              <h3 className="text-[11px] uppercase tracking-[0.25em] text-[#B3B3B3] font-[var(--font-grotesk)]">
                                {monthGroup.label}
                              </h3>
                              <span className="w-0.5 h-0.5 rounded-full bg-white/20" />
                              <span className="text-[11px] text-[#777777] font-[var(--font-grotesk)]">
                                {monthGroup.stories.length} {monthGroup.stories.length === 1 ? "story" : "stories"}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 md:gap-7 xl:gap-8">
                              {monthGroup.stories.map((story, i) => (
                                <StoryCard key={story.id} story={story} index={i} />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  ))}

                  {/* Stories without a valid date — placed safely at the end */}
                  {grouped.undated.length > 0 && (
                    <section>
                      <div className="flex items-center gap-4 mb-7">
                        <h2 className="font-[var(--font-instrument-serif)] text-2xl md:text-3xl text-white">
                          Undated
                        </h2>
                        <span className="h-px flex-1 bg-white/10" />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 md:gap-7 xl:gap-8">
                        {grouped.undated.map((story, i) => (
                          <StoryCard key={story.id} story={story} index={i} />
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </main>
      <Footer />
      <FloatingWriteButton />
    </div>
  )
}
