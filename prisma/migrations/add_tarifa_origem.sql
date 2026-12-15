-- Fase 3 (Anfitrião Manage): origem da tarifa por noite (MANUAL | SUGESTAO). Só ACRESCENTA. Idempotente.
ALTER TABLE "AgendaNightRate" ADD COLUMN IF NOT EXISTS "origem" text NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "AgendaNightRate" ADD COLUMN IF NOT EXISTS "updatedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
