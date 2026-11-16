"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import { Feather, BookOpen, Quote, Sparkles, ArrowRight } from "lucide-react"
import { Navbar } from "@/components/Navbar"
import { Footer } from "@/components/Footer"
import { FloatingWriteButton } from "@/components/FloatingWriteButton"
import { ReadingProgress } from "@/components/ReadingProgress"
import { supabase } from "@/lib/supabase-client"

const TIMELINE = [
  {
    year: "The Beginning",
    text: "First thought written down at 2 AM. A blank page and no reason to stop.",
  },
  {
    year: "The First Stories",
    text: "Short worlds built in the dark — dreamt, typed, saved, and quietly abandoned.",
  },
  {
    year: "Finding the Voice",
    text: "The writing stopped trying to be anything and finally became mine.",
  },
  {
    year: "bhvy.",
    text: "This journal — a place to leave pieces of myself without fear.",
  },
]

export function AboutView() {
  const [storyCount, setStoryCount] = useState(0)
  const [wordCount, setWordCount] = useState(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      try {
        const { data } = await supabase.from("Story").select("wordCount").eq("published", true)
        if (data) {
          setStoryCount(data.length)
          setWordCount(data.reduce((acc: number, s) => acc + (s.wordCount || 0), 0))
        }
      } catch {}
      setLoading(false)
    }
    load()
  }, [])

  return (
    <div className="relative min-h-screen bg-[#000000]">
      <ReadingProgress />
      <Navbar />

      <main id="main-content" className="relative z-10 pt-28 md:pt-36 pb-16">
        <div className="max-w-3xl mx-auto px-5 sm:px-6 md:px-8">
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
            className="text-center mb-14 md:mb-16"
          >
            <p className="text-[10px] uppercase tracking-[0.32em] text-[#B3B3B3] font-semibold mb-3">
              About
            </p>
            <h1 className="text-4xl md:text-5.5xl text-white font-[var(--font-instrument-serif)] tracking-tight drop-shadow-sm">
              A Letter
            </h1>
          </motion.div>

          {/* The letter card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            className="bg-[#0D0D0D] rounded-[24px] md:rounded-[32px] p-7 sm:p-10 md:p-12 border border-white/10"
          >
            <div className="font-[var(--font-source-serif)] text-[16px] md:text-[17.5px] leading-[1.85] text-[#B3B3B3] space-y-6">
              <p className="text-white text-2xl md:text-3xl font-[var(--font-instrument-serif)]">
                Dear Reader,
              </p>
              <p>
                bhvy. is where I leave pieces of myself. Every story here is a thought that
                wouldn&apos;t leave me alone, a feeling that needed somewhere to go, a night I couldn&apos;t
                sleep and chose instead to write.
              </p>
              <p>
                I don&apos;t write for an audience. I write because the page is the only place where I can be
                completely honest — where I can say the thing, then decide whether anyone ever reads it.
              </p>
              <p>
                Some of these are fiction. Some are truer than anything I&apos;ve ever said aloud. I&apos;ll let
                you guess which are which.
              </p>
              <p>
                Thank you for stepping into this quiet corner of the internet. Sit for a while. The moon
                is out.
              </p>
              <div className="pt-2">
                <p className="font-[var(--font-great-vibes)] text-3.5xl md:text-4.5xl text-white">
                  Bhavya
                </p>
              </div>
            </div>
          </motion.div>

          {/* Stats */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.7 }}
            className="grid grid-cols-2 gap-4 mt-8"
          >
            <div className="bg-[#0D0D0D] rounded-[22px] md:rounded-[26px] p-6 text-center border border-white/10">
              <Feather className="w-5 h-5 text-[#B3B3B3] mx-auto mb-2.5" />
              <p className="font-[var(--font-instrument-serif)] text-3xl md:text-4xl text-white">
                {loading ? "—" : storyCount}
              </p>
              <p className="text-xs text-[#777777] mt-1.5 font-[var(--font-grotesk)]">Stories written</p>
            </div>
            <div className="bg-[#0D0D0D] rounded-[22px] md:rounded-[26px] p-6 text-center border border-white/10">
              <BookOpen className="w-5 h-5 text-[#B3B3B3] mx-auto mb-2.5" />
              <p className="font-[var(--font-instrument-serif)] text-3xl md:text-4xl text-white">
                {loading ? "—" : wordCount.toLocaleString()}
              </p>
              <p className="text-xs text-[#777777] mt-1.5 font-[var(--font-grotesk)]">Words published</p>
            </div>
          </motion.div>

          {/* Timeline */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.8 }}
            className="mt-14"
          >
            <p className="text-[10px] uppercase tracking-[0.3em] text-[#B3B3B3] font-semibold mb-7">
              The Road So Far
            </p>
            <div className="space-y-7 relative before:absolute before:left-[7px] before:top-1 before:bottom-1 before:w-px before:bg-white/10">
              {TIMELINE.map((item, i) => (
                <motion.div
                  key={item.year}
                  initial={{ opacity: 0, x: 14 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{ duration: 0.5, delay: i * 0.05 }}
                  className="relative pl-8"
                >
                  <span className="absolute left-0 top-1.5 w-[15px] h-[15px] rounded-full border-2 border-[#000000] bg-white" />
                  <h3 className="font-[var(--font-instrument-serif)] text-xl text-white">{item.year}</h3>
                  <p className="text-xs sm:text-sm text-[#B3B3B3] mt-1 leading-relaxed">{item.text}</p>
                </motion.div>
              ))}
            </div>
          </motion.div>

          {/* Quote */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.8 }}
            className="mt-14 bg-[#0D0D0D] rounded-[24px] md:rounded-[28px] p-7 md:p-9 border border-white/10"
          >
            <Quote className="w-6 h-6 text-[#B3B3B3] mb-3 opacity-80" />
            <p className="font-[var(--font-instrument-serif)] italic text-xl md:text-2xl text-white leading-relaxed">
              &ldquo;A story is a room you build so someone else can rest in it.&rdquo;
            </p>
            <div className="mt-5 pt-5 border-t border-white/10">
              <p className="text-[10px] uppercase tracking-[0.25em] text-[#B3B3B3] mb-2 font-medium">
                Writing Philosophy
              </p>
              <p className="text-xs sm:text-sm text-[#B3B3B3] leading-relaxed">
                Write like no one is reading. Edit like everyone will. Keep the heart of it, always.
              </p>
            </div>
          </motion.div>

          {/* Bottom Call to action */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.8 }}
            className="mt-14 text-center"
          >
            <Sparkles className="w-5 h-5 text-[#B3B3B3] mx-auto mb-3" />
            <p className="font-[var(--font-instrument-serif)] italic text-lg text-[#B3B3B3]">
              If you made it this far, maybe read one.
            </p>
            <Link
              href="/stories"
              className="inline-flex items-center gap-2 rounded-full bg-white text-black text-xs sm:text-sm font-medium px-6 py-3 mt-5 hover:bg-neutral-200 transition-all shadow-sm active:scale-95"
            >
              <span>Browse the journal</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </motion.div>
        </div>
      </main>
      <Footer />
      <FloatingWriteButton />
    </div>
  )
}
