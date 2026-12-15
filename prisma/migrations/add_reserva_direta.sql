-- Fase 8 (Anfitrião Manage): reserva direta (pré-reserva com bloqueio por X horas) e extras por imóvel. Só ACRESCENTA. Idempotente.
BEGIN;
ALTER TABLE "ImovelWhatsapp" ADD COLUMN IF NOT EXISTS "reservaDiretaAtiva" boolean NOT NULL DEFAULT false;
ALTER TABLE "ImovelWhatsapp" ADD COLUMN IF NOT EXISTS "preReservaHoras" integer NOT NULL DEFAULT 24;
ALTER TABLE "ImovelWhatsapp" ADD COLUMN IF NOT EXISTS "pixTipo" text; -- cpf | cnpj | email | phone | random
ALTER TABLE "ImovelWhatsapp" ADD COLUMN IF NOT EXISTS "pixChave" text;
ALTER TABLE "ImovelWhatsapp" ADD COLUMN IF NOT EXISTS "pixTitular" text;
ALTER TABLE "ImovelWhatsapp" ADD COLUMN IF NOT EXISTS "pixCidade" text;

CREATE TABLE IF NOT EXISTS "ExtraImovel" (
  "id" text PRIMARY KEY,
  "propertyId" text NOT NULL REFERENCES "Property"(id) ON DELETE CASCADE,
  "tipo" text NOT NULL,
  "nome" text NOT NULL,
  "descricao" text,
  "precoCentavos" integer NOT NULL,
  "ativo" boolean NOT NULL DEFAULT true,
  "partnerId" text REFERENCES "Partner"(id) ON DELETE SET NULL,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "ExtraImovel_propertyId_idx" ON "ExtraImovel" ("propertyId");

CREATE TABLE IF NOT EXISTS "PreReserva" (
  "id" text PRIMARY KEY,
  "propertyId" text NOT NULL REFERENCES "Property"(id) ON DELETE CASCADE,
  "entrada" date NOT NULL,
  "saida" date NOT NULL,
  "hospedeNome" text,
  "hospedeTelefone" text NOT NULL,
  "hospedes" integer,
  "totalCentavos" integer NOT NULL,
  "status" text NOT NULL DEFAULT 'PENDENTE',
  "expiraEm" timestamp(3) NOT NULL,
  "conversaRef" text,
  "bookingId" text REFERENCES "Booking"(id) ON DELETE SET NULL,
  "decididoEm" timestamp(3),
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "PreReserva_propertyId_entrada_idx" ON "PreReserva" ("propertyId", "entrada");

CREATE TABLE IF NOT EXISTS "PedidoExtra" (
  "id" text PRIMARY KEY,
  "extraId" text NOT NULL REFERENCES "ExtraImovel"(id) ON DELETE CASCADE,
  "propertyId" text NOT NULL REFERENCES "Property"(id) ON DELETE CASCADE,
  "bookingId" text REFERENCES "Booking"(id) ON DELETE SET NULL,
  "hospedeNome" text,
  "hospedeTelefone" text NOT NULL,
  "precoCentavos" integer NOT NULL,
  "observacao" text,
  "status" text NOT NULL DEFAULT 'PENDENTE',
  "decididoEm" timestamp(3),
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "PedidoExtra_propertyId_status_idx" ON "PedidoExtra" ("propertyId", "status");

ALTER TABLE "ExtraImovel" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PreReserva" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PedidoExtra" ENABLE ROW LEVEL SECURITY;
COMMIT;
