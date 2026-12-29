BEGIN;
LOCK TABLE "Pipeline","PipelineStage","Deal","DealHistory","Task" IN ACCESS EXCLUSIVE MODE;
ALTER TABLE "Pipeline" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "Task" NO FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS(SELECT FROM "Pipeline") OR EXISTS(SELECT FROM "Task") THEN
    RAISE EXCEPTION 'Preserve sales and task data first';
  END IF;
END $$;
DROP TABLE "Task","DealHistory","Deal","PipelineStage","Pipeline";
DROP TYPE "DealState";
COMMIT;
