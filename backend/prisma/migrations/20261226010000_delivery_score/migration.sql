-- A snapshot only covers the latest run. Keep the score on every historical ball.
BEGIN;
ALTER TABLE "Ball" ADD COLUMN "scoreAfter" JSONB;

WITH scores AS (
    SELECT "id", jsonb_build_object(
        'runs', sum("totalRuns") OVER innings,
        'wickets', sum("wickets") OVER innings,
        'legalBalls', count(*) FILTER (WHERE "legal") OVER innings
    ) AS score
    FROM "Ball"
    WINDOW innings AS (
        PARTITION BY "matchId", "runId", "innings" ORDER BY "sequence"
        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    )
)
UPDATE "Ball" AS ball SET "scoreAfter" = scores.score
FROM scores WHERE ball."id" = scores."id";

ALTER TABLE "Ball" ALTER COLUMN "scoreAfter" SET NOT NULL;
COMMIT;
