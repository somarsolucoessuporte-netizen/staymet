-- Fase 2 (Anfitrião Manage): município IBGE no imóvel, datas especiais e multiplicadores sazonais.
-- Só ACRESCENTA. Idempotente.
BEGIN;
ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "ibgeCode" text;

DO $$ BEGIN
  CREATE TYPE "TipoDataEspecial" AS ENUM ('NACIONAL', 'ESTADUAL', 'MUNICIPAL', 'EVENTO_FIXO', 'EVENTO_IA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "DataEspecial" (
  "id" text PRIMARY KEY,
  "data" date NOT NULL,
  "nome" text NOT NULL,
  "tipo" "TipoDataEspecial" NOT NULL,
  "uf" text NOT NULL DEFAULT '',
  "codigoIbge" text NOT NULL DEFAULT '',
  "multiplicadorSugerido" numeric(6,2),
  "categoria" text NOT NULL DEFAULT 'FERIADO',
  "ano" integer NOT NULL,
  "fonte" text NOT NULL,
  "link" text,
  "status" text NOT NULL DEFAULT 'ATIVO',
  "recorrente" boolean NOT NULL DEFAULT false,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "DataEspecial_data_nome_uf_codigoIbge_key" ON "DataEspecial" ("data", "nome", "uf", "codigoIbge");
CREATE INDEX IF NOT EXISTS "DataEspecial_data_idx" ON "DataEspecial" ("data");
CREATE INDEX IF NOT EXISTS "DataEspecial_uf_codigoIbge_idx" ON "DataEspecial" ("uf", "codigoIbge");

CREATE TABLE IF NOT EXISTS "MultiplicadorSazonal" (
  "chave" text PRIMARY KEY,
  "rotulo" text NOT NULL,
  "percentual" numeric(6,2) NOT NULL,
  "updatedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "MultiplicadorSazonal" ("chave", "rotulo", "percentual") VALUES
  ('FERIADO', 'Feriado', 20),
  ('FERIADO_PROLONGADO', 'Feriado prolongado', 35),
  ('REVEILLON_CARNAVAL', 'Réveillon e Carnaval', 60),
  ('EVENTO_GRANDE', 'Evento grande', 50)
ON CONFLICT ("chave") DO NOTHING;

ALTER TABLE "DataEspecial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MultiplicadorSazonal" ENABLE ROW LEVEL SECURITY;
COMMIT;
