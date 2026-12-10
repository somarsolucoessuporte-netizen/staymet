BEGIN;
CREATE TABLE IF NOT EXISTS "AgendaRatePlan" (
  "propertyId" text PRIMARY KEY REFERENCES "Property"(id) ON DELETE CASCADE,
  "baseCents" integer NOT NULL CHECK ("baseCents" > 0),
  "adjustments" jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS "AgendaNightRate" (
  "propertyId" text NOT NULL REFERENCES "Property"(id) ON DELETE CASCADE,
  "night" date NOT NULL,
  "cents" integer NOT NULL CHECK ("cents" > 0),
  PRIMARY KEY ("propertyId", "night")
);
ALTER TABLE "AgendaRatePlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AgendaNightRate" ENABLE ROW LEVEL SECURITY;
COMMIT;
