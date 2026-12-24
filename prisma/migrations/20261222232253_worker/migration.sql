-- CreateIndex
CREATE INDEX "IdempotencyKey_expiresAt_idx" ON "IdempotencyKey"("expiresAt");

-- ---------------------------------------------------------------- outbox queues and fairness
-- Replaces the first version. New: a filter by topic, so that each queue claims only its own events,
-- and turns, so that a business with thousands of events cannot keep the others waiting.
DROP FUNCTION claim_outbox_events(integer, integer);

-- p_only: only these topics. p_except: every topic but these. NULL: no filter.
CREATE FUNCTION claim_outbox_events(
  p_limit integer, p_lease_seconds integer, p_only text[], p_except text[]
)
RETURNS TABLE ("eventId" uuid, "businessId" uuid)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH candidates AS (
    SELECT e."id", e."businessId", e."nextAttemptAt", e."nextAttemptAt" > now() AS busy
    FROM public."OutboxEvent" e
    WHERE (
        (e."status" IN ('pending', 'processing') AND e."nextAttemptAt" <= now())
        OR (e."status" = 'processing' AND e."nextAttemptAt" > now())
      )
      AND (p_only IS NULL OR e."topic" = ANY (p_only))
      AND (p_except IS NULL OR e."topic" <> ALL (p_except))
  ),
  -- Turn 1 is the first event of each business, turn 2 the second, and so on. Events in work take
  -- the first turns. Luck decides between businesses with the same turn: by age, the one with the
  -- longest line would always win.
  turns AS MATERIALIZED (
    SELECT c."id", c.busy,
      row_number() OVER (PARTITION BY c."businessId" ORDER BY c.busy DESC, c."nextAttemptAt", c."id")
        AS turn,
      first_value(random()) OVER (PARTITION BY c."businessId") AS luck
    FROM candidates c
  ),
  due AS MATERIALIZED (
    SELECT e."id"
    FROM turns t JOIN public."OutboxEvent" e ON e."id" = t."id"
    WHERE NOT t.busy
      -- Again, because another worker may have changed the row in the meantime.
      AND e."status" IN ('pending', 'processing') AND e."nextAttemptAt" <= now()
    ORDER BY t.turn, t.luck
    LIMIT least(greatest(p_limit, 1), 100)
    FOR UPDATE OF e SKIP LOCKED
  )
  UPDATE public."OutboxEvent" o
  SET "status" = 'processing',
      "attempts" = o."attempts" + 1,
      "nextAttemptAt" = now() + make_interval(secs => least(greatest(p_lease_seconds, 1), 3600)),
      "updatedAt" = now()
  FROM due
  WHERE o."id" = due."id"
  RETURNING o."id", o."businessId"
$$;

-- ---------------------------------------------------------------- dead letters
-- For the operator: which events are dead, only as ids, and how many there are in all.
CREATE FUNCTION dead_outbox_events(p_limit integer)
RETURNS TABLE ("eventId" uuid, "businessId" uuid, "total" bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT e."id", e."businessId", count(*) OVER ()
  FROM public."OutboxEvent" e
  WHERE e."status" = 'dead'
  ORDER BY e."nextAttemptAt", e."id"
  LIMIT least(greatest(p_limit, 1), 100)
$$;

-- ---------------------------------------------------------------- clean-up
-- One small batch each, over all businesses. They return only the number of removed rows. The time
-- limits are fixed here, so that a mistake in the application cannot remove newer rows.

-- A finished event also stops a second one with the same key, so it stays for 7 days.
CREATE FUNCTION delete_finished_outbox_events(p_limit integer) RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH gone AS (
    DELETE FROM public."OutboxEvent" o
    WHERE o."id" IN (
        SELECT e."id" FROM public."OutboxEvent" e
        WHERE e."status" = 'done' AND e."nextAttemptAt" < now() - interval '7 days'
        ORDER BY e."nextAttemptAt"
        LIMIT least(greatest(p_limit, 1), 1000)
      )
      AND o."status" = 'done'
    RETURNING 1
  )
  SELECT count(*)::integer FROM gone
$$;

-- One hour later than needed, so that a request that just found its key can still read it.
CREATE FUNCTION delete_expired_idempotency_keys(p_limit integer) RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH gone AS (
    DELETE FROM public."IdempotencyKey" o
    WHERE o."id" IN (
        SELECT k."id" FROM public."IdempotencyKey" k
        WHERE k."expiresAt" < now() - interval '1 hour'
        ORDER BY k."expiresAt"
        LIMIT least(greatest(p_limit, 1), 1000)
      )
      -- Again: a repeat may have taken the key over in the meantime.
      AND o."expiresAt" < now() - interval '1 hour'
    RETURNING 1
  )
  SELECT count(*)::integer FROM gone
$$;

GRANT DELETE ON "OutboxEvent" TO crm_definer;
GRANT SELECT ("id", "expiresAt"), DELETE ON "IdempotencyKey" TO crm_definer;

REVOKE ALL ON FUNCTION claim_outbox_events(integer, integer, text[], text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION dead_outbox_events(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION delete_finished_outbox_events(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION delete_expired_idempotency_keys(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_outbox_events(integer, integer, text[], text[]) TO crm_app;
GRANT EXECUTE ON FUNCTION dead_outbox_events(integer) TO crm_app;
GRANT EXECUTE ON FUNCTION delete_finished_outbox_events(integer) TO crm_app;
GRANT EXECUTE ON FUNCTION delete_expired_idempotency_keys(integer) TO crm_app;

GRANT CREATE ON SCHEMA public TO crm_definer;
ALTER FUNCTION claim_outbox_events(integer, integer, text[], text[]) OWNER TO crm_definer;
ALTER FUNCTION dead_outbox_events(integer) OWNER TO crm_definer;
ALTER FUNCTION delete_finished_outbox_events(integer) OWNER TO crm_definer;
ALTER FUNCTION delete_expired_idempotency_keys(integer) OWNER TO crm_definer;
REVOKE CREATE ON SCHEMA public FROM crm_definer;
