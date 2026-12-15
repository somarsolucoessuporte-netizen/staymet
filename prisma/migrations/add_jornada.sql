-- Fase 7 (Anfitrião Manage): jornada automática da reserva. Só ACRESCENTA. Idempotente.
-- Modelos em RASCUNHO: NÃO foram submetidos à Meta e nada é enviado sem modelo APROVADO no Hub.
BEGIN;
CREATE TABLE IF NOT EXISTS "JornadaEtapaConfig" (
  "propertyId" text NOT NULL REFERENCES "Property"(id) ON DELETE CASCADE,
  "etapa" text NOT NULL,
  "ativo" boolean NOT NULL DEFAULT false,
  "horario" text NOT NULL DEFAULT '10:00',
  "updatedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("propertyId", "etapa")
);

CREATE TABLE IF NOT EXISTS "ModeloMensagem" (
  "id" text PRIMARY KEY,
  "etapa" text NOT NULL,
  "idioma" text NOT NULL,
  "nomeMeta" text NOT NULL,
  "categoria" text NOT NULL DEFAULT 'UTILITY',
  "corpo" text NOT NULL,
  "variaveis" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "status" text NOT NULL DEFAULT 'RASCUNHO',
  "updatedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "ModeloMensagem_etapa_idioma_key" ON "ModeloMensagem" ("etapa", "idioma");

CREATE TABLE IF NOT EXISTS "JornadaEnvio" (
  "id" text PRIMARY KEY,
  "bookingId" text NOT NULL REFERENCES "Booking"(id) ON DELETE CASCADE,
  "etapa" text NOT NULL,
  "status" text NOT NULL,
  "canal" text NOT NULL DEFAULT 'WHATSAPP',
  "detalhe" text,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "JornadaEnvio_bookingId_etapa_key" ON "JornadaEnvio" ("bookingId", "etapa");

INSERT INTO "ModeloMensagem" ("id", "etapa", "idioma", "nomeMeta", "corpo", "variaveis") VALUES
('am_conf_pt', 'CONFIRMACAO', 'pt_BR', 'am_confirmacao', 'Olá, {{1}}! Sua reserva em {{2}} está confirmada: entrada em {{3}} a partir das {{4}} e saída em {{5}} até as {{6}}. Qualquer dúvida, é só responder esta mensagem.', '["nome","imovel","entrada","checkin","saida","checkout"]'),
('am_conf_en', 'CONFIRMACAO', 'en', 'am_confirmacao', 'Hello, {{1}}! Your stay at {{2}} is confirmed: check-in on {{3}} from {{4}} and check-out on {{5}} by {{6}}. If you have any questions, just reply to this message.', '["nome","imovel","entrada","checkin","saida","checkout"]'),
('am_conf_es', 'CONFIRMACAO', 'es', 'am_confirmacao', '¡Hola, {{1}}! Tu reserva en {{2}} está confirmada: entrada el {{3}} a partir de las {{4}} y salida el {{5}} hasta las {{6}}. Si tienes dudas, responde a este mensaje.', '["nome","imovel","entrada","checkin","saida","checkout"]'),
('am_pre_pt', 'PRE_CHECKIN', 'pt_BR', 'am_pre_checkin', 'Olá, {{1}}! Faltam 3 dias para sua chegada em {{2}}. Para deixarmos tudo pronto, responda por favor: horário previsto de chegada, número de pessoas, placa do carro (se houver) e nome completo e documento de cada hóspede.', '["nome","imovel"]'),
('am_pre_en', 'PRE_CHECKIN', 'en', 'am_pre_checkin', 'Hello, {{1}}! Your arrival at {{2}} is in 3 days. To get everything ready, please reply with: expected arrival time, number of guests, car plate (if any) and the full name and ID document of each guest.', '["nome","imovel"]'),
('am_pre_es', 'PRE_CHECKIN', 'es', 'am_pre_checkin', '¡Hola, {{1}}! Faltan 3 días para tu llegada a {{2}}. Para dejar todo listo, responde por favor: hora prevista de llegada, número de personas, matrícula del coche (si hay) y nombre completo y documento de cada huésped.', '["nome","imovel"]'),
('am_cheg_pt', 'CHEGADA', 'pt_BR', 'am_chegada', 'Bem-vindo(a), {{1}}! Hoje é o dia da sua chegada em {{2}}. Check-in a partir das {{3}}. Localização: {{4}}. Guia da casa com Wi-Fi, regras e dicas: {{5}}', '["nome","imovel","checkin","localizacao","guia"]'),
('am_cheg_en', 'CHEGADA', 'en', 'am_chegada', 'Welcome, {{1}}! Today is your arrival day at {{2}}. Check-in from {{3}}. Location: {{4}}. House guide with Wi-Fi, rules and tips: {{5}}', '["nome","imovel","checkin","localizacao","guia"]'),
('am_cheg_es', 'CHEGADA', 'es', 'am_chegada', '¡Bienvenido(a), {{1}}! Hoy es el día de tu llegada a {{2}}. Check-in a partir de las {{3}}. Ubicación: {{4}}. Guía de la casa con Wi-Fi, normas y consejos: {{5}}', '["nome","imovel","checkin","localizacao","guia"]'),
('am_meio_pt', 'MEIO_ESTADIA', 'pt_BR', 'am_meio_estadia', 'Olá, {{1}}! Está tudo certo na {{2}}? Se precisar de alguma coisa, é só responder esta mensagem.', '["nome","imovel"]'),
('am_meio_en', 'MEIO_ESTADIA', 'en', 'am_meio_estadia', 'Hello, {{1}}! Is everything all right at {{2}}? If you need anything, just reply to this message.', '["nome","imovel"]'),
('am_meio_es', 'MEIO_ESTADIA', 'es', 'am_meio_estadia', '¡Hola, {{1}}! ¿Todo bien en {{2}}? Si necesitas algo, responde a este mensaje.', '["nome","imovel"]'),
('am_vesp_pt', 'VESPERA_CHECKOUT', 'pt_BR', 'am_vespera_checkout', 'Olá, {{1}}! Amanhã é o dia da sua saída da {{2}}, até as {{3}}. As orientações de saída estão no guia: {{4}}. Obrigado pela estadia!', '["nome","imovel","checkout","guia"]'),
('am_vesp_en', 'VESPERA_CHECKOUT', 'en', 'am_vespera_checkout', 'Hello, {{1}}! Tomorrow is your check-out day at {{2}}, by {{3}}. Check-out instructions are in the guide: {{4}}. Thank you for staying with us!', '["nome","imovel","checkout","guia"]'),
('am_vesp_es', 'VESPERA_CHECKOUT', 'es', 'am_vespera_checkout', '¡Hola, {{1}}! Mañana es el día de tu salida de {{2}}, hasta las {{3}}. Las instrucciones de salida están en la guía: {{4}}. ¡Gracias por tu estancia!', '["nome","imovel","checkout","guia"]'),
('am_pos_pt', 'POS_CHECKOUT', 'pt_BR', 'am_pos_checkout', 'Obrigado pela estadia na {{1}}, {{2}}! Sua avaliação ajuda muito: {{3}}', '["imovel","nome","avaliar"]'),
('am_pos_en', 'POS_CHECKOUT', 'en', 'am_pos_checkout', 'Thank you for staying at {{1}}, {{2}}! Your review helps a lot: {{3}}', '["imovel","nome","avaliar"]'),
('am_pos_es', 'POS_CHECKOUT', 'es', 'am_pos_checkout', '¡Gracias por tu estancia en {{1}}, {{2}}! Tu reseña nos ayuda mucho: {{3}}', '["imovel","nome","avaliar"]')
ON CONFLICT ("id") DO NOTHING;

ALTER TABLE "JornadaEtapaConfig" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ModeloMensagem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "JornadaEnvio" ENABLE ROW LEVEL SECURITY;
COMMIT;
