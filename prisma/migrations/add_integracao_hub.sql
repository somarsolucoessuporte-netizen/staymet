-- Fase 6 (Anfitrião Manage): integração com o Somar Hub (WhatsApp + agente). Só ACRESCENTA. Idempotente.
BEGIN;
CREATE TABLE IF NOT EXISTS "IntegracaoHub" (
  "id" text PRIMARY KEY,
  "nome" text NOT NULL,
  "tokenHash" text NOT NULL,
  "tokenPrefixo" text NOT NULL,
  "ativo" boolean NOT NULL DEFAULT true,
  "hubTenantId" text,
  "userId" text NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ultimoUsoEm" timestamp(3),
  "revogadoEm" timestamp(3)
);
CREATE UNIQUE INDEX IF NOT EXISTS "IntegracaoHub_tokenHash_key" ON "IntegracaoHub" ("tokenHash");
CREATE INDEX IF NOT EXISTS "IntegracaoHub_userId_idx" ON "IntegracaoHub" ("userId");

CREATE TABLE IF NOT EXISTS "ImovelWhatsapp" (
  "propertyId" text PRIMARY KEY REFERENCES "Property"(id) ON DELETE CASCADE,
  "agenteAtivo" boolean NOT NULL DEFAULT false,
  "numeroConectado" text,
  "statusConexao" text,
  "statusAtualizadoEm" timestamp(3),
  "updatedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "AlertaAtendimento" (
  "id" text PRIMARY KEY,
  "propertyId" text REFERENCES "Property"(id) ON DELETE CASCADE,
  "integracaoId" text REFERENCES "IntegracaoHub"(id) ON DELETE SET NULL,
  "tipo" text NOT NULL,
  "resumo" text NOT NULL,
  "hospedeNome" text,
  "hospedeTelefone" text,
  "conversaRef" text,
  "status" text NOT NULL DEFAULT 'ABERTO',
  "vistoEm" timestamp(3),
  "vistoPorId" text,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "AlertaAtendimento_propertyId_status_idx" ON "AlertaAtendimento" ("propertyId", "status");

ALTER TABLE "IntegracaoHub" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ImovelWhatsapp" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AlertaAtendimento" ENABLE ROW LEVEL SECURITY;
COMMIT;
