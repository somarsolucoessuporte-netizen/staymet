-- Fase 4 (Anfitrião Manage): alertas de tarifa sazonal. Só ACRESCENTA. Idempotente.
CREATE TABLE IF NOT EXISTS "AlertaTarifa" (
  "id" text PRIMARY KEY,
  "propertyId" text NOT NULL REFERENCES "Property"(id) ON DELETE CASCADE,
  "dataEspecialId" text REFERENCES "DataEspecial"(id) ON DELETE SET NULL,
  "nome" text NOT NULL,
  "cidade" text NOT NULL,
  "noiteInicio" date NOT NULL,
  "noiteFim" date NOT NULL,
  "percentual" numeric(6,2) NOT NULL,
  "valorAtualCents" integer NOT NULL,
  "valorSugeridoCents" integer NOT NULL,
  "status" text NOT NULL DEFAULT 'ABERTO',
  "resolvidoEm" timestamp(3),
  "resolvidoPorId" text,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "AlertaTarifa_propertyId_nome_noiteInicio_key" ON "AlertaTarifa" ("propertyId", "nome", "noiteInicio");
CREATE INDEX IF NOT EXISTS "AlertaTarifa_propertyId_status_idx" ON "AlertaTarifa" ("propertyId", "status");
ALTER TABLE "AlertaTarifa" ENABLE ROW LEVEL SECURITY;
