-- Fase 9 (Anfitrião Manage): operação via WhatsApp. Só ACRESCENTA. Idempotente.
BEGIN;
-- aviso automático ao prestador de limpeza após o check-out (por imóvel, padrão desligado)
ALTER TABLE "ImovelWhatsapp" ADD COLUMN IF NOT EXISTS "avisoLimpezaAtivo" boolean NOT NULL DEFAULT false;
ALTER TABLE "ImovelWhatsapp" ADD COLUMN IF NOT EXISTS "prestadorLimpezaId" text REFERENCES "User"(id) ON DELETE SET NULL;

-- ficha do hóspede coletada no pré-check-in (campos preparados para a FNRH de pousadas)
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "horarioChegada" text;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "placaVeiculo" text;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "acompanhantes" jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "fichaAtualizadaEm" timestamp(3);

INSERT INTO "ModeloMensagem" ("id", "etapa", "idioma", "nomeMeta", "corpo", "variaveis") VALUES
('am_limp_pt', 'AVISO_LIMPEZA', 'pt_BR', 'am_aviso_limpeza', 'Olá, {{1}}! Hoje tem check-out na {{2}} até as {{3}}. A casa fica liberada para a limpeza. Próxima entrada: {{4}}. Se encontrar algum problema, mande foto por aqui.', '["prestador","imovel","checkout","proxima"]')
ON CONFLICT ("id") DO NOTHING;
COMMIT;
