-- Migration 005: Add Story Appreciation Meter tables and atomic submission RPC
-- Additive migration for bhvy.: preserves all existing stories, likes, feedback, and data.

CREATE TABLE IF NOT EXISTS story_appreciation (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id TEXT NOT NULL REFERENCES "Story"(id) ON DELETE CASCADE,
  user_id TEXT,
  reader_id TEXT NOT NULL,
  fingerprint_hash TEXT,
  appreciation_score INTEGER NOT NULL CHECK (appreciation_score >= 0 AND appreciation_score <= 1000000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT unique_story_appreciation_reader UNIQUE (story_id, reader_id)
);

-- Prevent duplicate submissions from the same authenticated user on the same story
CREATE UNIQUE INDEX IF NOT EXISTS idx_story_appreciation_story_user_unique
  ON story_appreciation (story_id, user_id)
  WHERE user_id IS NOT NULL;

-- Lookup and rate-limit / aggregation indexes
CREATE INDEX IF NOT EXISTS idx_story_appreciation_story_id
  ON story_appreciation (story_id);

CREATE INDEX IF NOT EXISTS idx_story_appreciation_created_at
  ON story_appreciation (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_story_appreciation_fingerprint_window
  ON story_appreciation (story_id, fingerprint_hash, created_at DESC)
  WHERE fingerprint_hash IS NOT NULL;

-- Aggregated community totals table per story
CREATE TABLE IF NOT EXISTS story_appreciation_totals (
  story_id TEXT PRIMARY KEY REFERENCES "Story"(id) ON DELETE CASCADE,
  total_appreciation BIGINT NOT NULL DEFAULT 0 CHECK (total_appreciation >= 0),
  submission_count INTEGER NOT NULL DEFAULT 0 CHECK (submission_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Row Level Security
ALTER TABLE story_appreciation ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_appreciation_totals ENABLE ROW LEVEL SECURITY;

-- Individual appreciation records are accessible only via server-side service_role
CREATE POLICY "Service role full access on story_appreciation" ON story_appreciation
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Service role manages aggregate totals; public can read aggregate totals only
CREATE POLICY "Service role full access on story_appreciation_totals" ON story_appreciation_totals
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Public read story_appreciation_totals" ON story_appreciation_totals
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Atomic transactional RPC to submit appreciation without race conditions
CREATE OR REPLACE FUNCTION submit_story_appreciation(
  p_story_id TEXT,
  p_user_id TEXT,
  p_reader_id TEXT,
  p_fingerprint_hash TEXT,
  p_score INTEGER
)
RETURNS TABLE (
  status TEXT,
  user_score INTEGER,
  total_appreciation BIGINT,
  submission_count INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_score INTEGER;
  v_total BIGINT;
  v_count INTEGER;
  v_recent_fp_count INTEGER;
BEGIN
  IF p_score IS NULL OR p_score < 0 OR p_score > 1000000 THEN
    RAISE EXCEPTION 'Appreciation score must be between 0 and 1000000'
      USING ERRCODE = '22023';
  END IF;

  IF p_reader_id IS NULL OR length(trim(p_reader_id)) = 0 THEN
    RAISE EXCEPTION 'Reader identifier is required'
      USING ERRCODE = '22023';
  END IF;

  -- Ensure parent story exists
  IF NOT EXISTS (SELECT 1 FROM "Story" WHERE id = p_story_id) THEN
    RAISE EXCEPTION 'Story not found'
      USING ERRCODE = 'P0002';
  END IF;

  -- Ensure totals row exists and acquire row-level lock for this story
  INSERT INTO story_appreciation_totals (story_id, total_appreciation, submission_count, updated_at)
  VALUES (p_story_id, 0, 0, now())
  ON CONFLICT (story_id) DO NOTHING;

  SELECT sat.total_appreciation, sat.submission_count
  INTO v_total, v_count
  FROM story_appreciation_totals sat
  WHERE sat.story_id = p_story_id
  FOR UPDATE;

  -- Check duplicate for authenticated user across sessions/browsers
  IF p_user_id IS NOT NULL AND length(trim(p_user_id)) > 0 THEN
    SELECT sa.appreciation_score
    INTO v_existing_score
    FROM story_appreciation sa
    WHERE sa.story_id = p_story_id
      AND sa.user_id = p_user_id
    LIMIT 1;

    IF FOUND THEN
      RETURN QUERY SELECT 'duplicate'::TEXT, v_existing_score, v_total, v_count;
      RETURN;
    END IF;
  END IF;

  -- Check duplicate for reader cookie session
  SELECT sa.appreciation_score
  INTO v_existing_score
  FROM story_appreciation sa
  WHERE sa.story_id = p_story_id
    AND sa.reader_id = p_reader_id
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT 'duplicate'::TEXT, v_existing_score, v_total, v_count;
    RETURN;
  END IF;

  -- Server-side anonymous fingerprint abuse guard (prevents rapid cookie-clearing bursts)
  IF p_fingerprint_hash IS NOT NULL AND length(trim(p_fingerprint_hash)) > 0 THEN
    SELECT COUNT(*)::INTEGER
    INTO v_recent_fp_count
    FROM story_appreciation sa
    WHERE sa.story_id = p_story_id
      AND sa.fingerprint_hash = p_fingerprint_hash
      AND sa.created_at > now() - interval '1 hour';

    IF v_recent_fp_count >= 5 THEN
      RETURN QUERY SELECT 'rate_limited'::TEXT, NULL::INTEGER, v_total, v_count;
      RETURN;
    END IF;
  END IF;

  -- Insert individual reader appreciation
  INSERT INTO story_appreciation (
    story_id,
    user_id,
    reader_id,
    fingerprint_hash,
    appreciation_score,
    created_at,
    updated_at
  )
  VALUES (
    p_story_id,
    NULLIF(trim(COALESCE(p_user_id, '')), ''),
    p_reader_id,
    NULLIF(trim(COALESCE(p_fingerprint_hash, '')), ''),
    p_score,
    now(),
    now()
  );

  -- Recompute aggregate total directly from actual submitted appreciation scores
  SELECT COALESCE(SUM(sa.appreciation_score), 0)::BIGINT, COUNT(*)::INTEGER
  INTO v_total, v_count
  FROM story_appreciation sa
  WHERE sa.story_id = p_story_id;

  UPDATE story_appreciation_totals
  SET
    total_appreciation = v_total,
    submission_count = v_count,
    updated_at = now()
  WHERE story_id = p_story_id;

  RETURN QUERY SELECT 'created'::TEXT, p_score, v_total, v_count;
END;
$$;

-- Restrict RPC execution strictly to server-side service_role
REVOKE ALL ON FUNCTION submit_story_appreciation(TEXT, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION submit_story_appreciation(TEXT, TEXT, TEXT, TEXT, INTEGER) TO service_role;

COMMENT ON TABLE story_appreciation IS 'Individual reader appreciation scores (0 to 1,000,000) per story';
COMMENT ON TABLE story_appreciation_totals IS 'Aggregated community appreciation totals computed atomically from story_appreciation';
