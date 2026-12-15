# Anfitrião Manage — plano, arquitetura e registro das fases

Produto: **Anfitrião Manage** (repo `staymet`, produção em https://staymet.somar.ia.br) + integração com o **Somar Hub**
(repo `central_somar`, pasta `C:\SOMAR\CLIENTES\somar_hub`).

Arquitetura escolhida:

```
Hóspede (WhatsApp) ──► Meta Cloud API ──► Somar Hub (webhook /api/webhooks/meta → roteamento por número → pipeline/IA)
                                              │  motor WhatsApp + IA (rodízio Groq → Gemini → OpenAI, travas de custo, handoff)
                                              ▼
                                  /api/integracao/hub/* no Anfitrião Manage (token por conta, Bearer)
                                              │  fonte de dados: imóvel, guia, reservas, tarifas, ocorrências
                                              ▼
                                  Supabase/Postgres do Anfitrião Manage (Prisma)
```

- **Hub = motor**: número da Meta, webhook, fila, agente de IA, handoff humano, templates, Pix.
- **Anfitrião Manage = fonte de dados**: nunca fala com a Meta diretamente; expõe uma API autenticada que o Hub consulta.

---

## FASE 0 — Levantamento (somente leitura)

### Anfitrião Manage (staymet)

| Área | O que existe | Onde |
|---|---|---|
| Stack | Next.js 16.2.9 (App Router, `proxy.ts`), React 19, Prisma 5.22, Supabase (Auth + Postgres + Storage), next-intl 4 (pt-BR/en), Tailwind 4 | `package.json` |
| Imóvel | `Property` com `city`/`state` texto livre, `address`, `latitude/longitude`, `slug`, `checkInTime/checkOutTime`, `wifi*`, `rules`, `deliveryInstructions`, `icalToken` | `prisma/schema.prisma` |
| Reservas (agenda) | `Booking` (origem `BookingSource`: AIRBNB, BOOKING, VRBO, OLX, DIRETO, OUTRO, BLOQUEIO; `guestName`, `guestContact` = telefone/contato do hóspede, `guestsCount`, `amount`, `channelId`) | idem |
| Reservas (legado) | `Reservation` (check-in/vistoria/magic link; `guestPhone`) | idem |
| Calendário multicanal | `CalendarChannel` + import iCal a cada 10 min (pg_cron → `/api/cron/ical-sync`, Bearer `CRON_SECRET` do Vault `staymet_cron_secret`) + export `.ics` | `lib/ical-sync.ts`, `lib/ical-export.ts` (**intocáveis**) |
| Tarifas | `AgendaRatePlan` (diária base em centavos + ajuste % por canal) e `AgendaNightRate` (valor por noite) — commit 3738684 | `lib/agenda-rates.ts`, `components/agenda/RateEditor.tsx` |
| Guia do hóspede | dados no `Property` + `Partner`/`PropertyPartner` com categorias (`PARTNER_CATEGORIES` em `lib/guia.ts`), avaliação em `/guia/[id]/avaliar`, uso em `GuideEvent` | `app/guia/[id]/*` |
| Ocorrências | `Occurrence` (+ `OccurrenceEvent`), `source`/`category` (inclui `SUGESTAO`) | `lib/occurrences.ts`, `lib/actions/ocorrencias.ts` |
| Prestadores | role `PRESTADOR`, `Task` (LIMPEZA etc.), `MagicLink` com `prestadorPhone` | — |
| Usuários/roles | `User.role`: ADMINISTRADOR, PROPRIETARIO, GESTOR, ANFITRIAO, HOSPEDE, PRESTADOR; vínculo `PropertyUser` | `lib/agenda-server.ts` (`canManageAgenda`) |
| Alertas | `Notification` (por usuário) + cartões no dashboard (conflitos, ocorrências) | `app/[locale]/(anfitriao)/anfitriao/dashboard` |
| Nome exibido | "Anfitrião Management" em metadata, manifest, i18n, logos; "Staymet" em textos de Canais, relatório do parceiro e mensagens | ver Fase 1 |

Envs encontradas (`.env` / `.env.local`, só nomes): `DATABASE_URL`, `DIRECT_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_APP_NAME`.

### Somar Hub

| Área | O que existe | Onde |
|---|---|---|
| Conexão de número (Meta) | Embedded Signup (padrão + coexistência), troca `code`→token no servidor, token cifrado (`ACCESS_TOKEN_ENCRYPTION_KEY`), resolve número na WABA, assina webhook | `apps/web/app/api/whatsapp/callback`, `docs/CHECKLIST-META-EMBEDDED-SIGNUP.md`, tabela `whatsapp_accounts` |
| Webhook e roteamento | `/api/webhooks/meta` → `webhook_routing` (número → tenant) → fila (QStash) → `packages/engine/src/pipeline.ts` | — |
| Agente de IA por cliente | `ai_configs` (prompt, provider/model, handoff_keywords, response_length) + trechos por vertical injetados pelo `deps.ts` (`getImovelPrompt`, `getShopPrompt`/`processShopReply` com marcadores) | `apps/web/lib/engine/deps.ts` |
| Rodízio de IA | Groq → Gemini → OpenAI (`packages/engine/src/providers/rotation.ts`), liga com `INTERPRETACAO_PROVEDOR=rodizio` | `docs/agente/rodizio-ia.md` |
| Travas de custo | `ai-guard.ts` (`guardedRespond`: teto por tenant + custo), `ai_usage_logs`, `cost_settings`, cron `check-costs`, proteção contra loop (pausa IA) | `packages/engine` |
| Handoff humano | `pauseConversationAi`, `saveInternalNote`, `notifyLeadHandoff`, card do funil → `waiting_agent` | `pipeline.ts` (`handoffServicoEmAndamento`) |
| Templates/agendamento | `message_templates` + router `templates`; campanhas (`campaigns`), cadência (`cadencia_envios`), jobs QStash (`/api/jobs`) | `packages/api/src/routers` |
| Pix | `buildPixPayload` (Pix copia-e-cola estático) em `@somar/shared/pix`; uso no S.Shop (`apps/web/lib/shop-pix.ts`) | reutilizável |
| Flags | `tenant_flags` (tenant, flag, enabled) — padrão S.Shop: ausência de linha = DESLIGADO (fail-closed) | `apps/web/lib/shop-flags.ts` |
| Migrações | `supabase/migrations/NNN_*.sql`, aplicadas pela Management API (`scripts/db/*.mjs`, `SUPABASE_ACCESS_TOKEN`) | — |

Estado do repositório do Hub no levantamento: a cópia local tem 163 arquivos alterados e 3 commits não enviados de outra sessão
(e está 90 commits atrás). **Para não misturar trabalho**, as mudanças do Anfitrião no Hub são feitas num worktree separado
(`C:\SOMAR\CLIENTES\somar_hub_anfitriao`, branch `anfitriao-manage` a partir de `origin/main`) e enviadas para a `main`.

### n8n (apenas listagem de nomes, nada aberto/alterado)

25 workflows: HUB_ads_collect_3h, HUB_cost_check_1h, HUB_fin_diario, HUB_fin_notificacoes, HUB_licitacoes_alerta,
HUB_licitacoes_coleta, HUB_licitacoes_lembretes, fabrica-detectar-videos-novos, fabrica-enviar-mensagem, fabrica-envio-faseado,
fabrica-gerar-slideshow, fabrica-reativacao-apresentacao, fabrica-religar-ia, fabrica-sincronizar-drive-r2, fabrica-upload-thumbnail
(ativos); Cobrança Recorrente - Geração Mensal, FABRICA DE SONHOS | Sincronizacao Clientes Sheets, Régua de Cobrança (D+1, D+7, D-1, D-5),
Somar - Disparo de Campanhas WhatsApp (1min), fabrica-error-handler, fabrica-reativacao, fabrica-webhook-meta (inativos).

**Decisão:** nenhum workflow `AM_` é necessário. As rotinas do Anfitrião Manage usam pg_cron no Supabase do próprio staymet
(mesmo padrão do `ical-sync`), sem depender do n8n compartilhado.

### O que reutilizar × o que falta

| Necessidade | Reutiliza | Falta (criado nas fases) |
|---|---|---|
| Município/feriados | `Property.city/state` | UF/IBGE no imóvel, `DataEspecial`, BrasilAPI (F2) |
| Tarifa por dia | `AgendaRatePlan.baseCents` (diária base) e `AgendaNightRate` (= TarifaDia) | coluna `origem`, modal no calendário, `ChannelRateAdapter` (F3) |
| Alertas | `Notification`, padrão pg_cron + `CRON_SECRET` | `AlertaTarifa`, rotina diária (F4) |
| WhatsApp/IA | todo o motor do Hub | API `/api/integracao/hub/*`, vínculo tenant↔conta, agente "Anfitrião" (F6) |
| Jornada | templates/jobs do Hub, `/guia/[id]/avaliar` | etapas por imóvel, textos pt/en/es em RASCUNHO (F7) |
| Reserva direta/Pix | `Booking` DIRETO, `buildPixPayload` | pré-reserva com expiração, extras (F8) |
| Operação | `Occurrence`, `Task`, prestadores | aviso de limpeza, ficha de hóspedes (F9) |

---

## FASE 1 — Renomear para "Anfitrião Manage"

- Nome exibido trocado em: metadata (`app/layout.tsx`), manifest PWA (`public/manifest.json`, `name` e `short_name`),
  i18n (`messages/pt-BR.json`, `messages/en.json`), telas do hóspede/prestador, instalar PWA, logos (`alt`), splash,
  textos da tela Canais, relatório do parceiro, relatório do guia e mensagem de tarifas salvas.
- **Não mudou**: domínio, rotas, tabelas, envs, nome do pacote npm, nem o conteúdo dos arquivos `.ics`
  (`lib/ical-export.ts`/`lib/ical-sync.ts`, intocáveis) e o User-Agent técnico das chamadas externas.
- E-mails: o Anfitrião Manage não envia e-mail próprio; os e-mails de convite/recuperação são do Supabase Auth, cujos
  modelos ficam no painel do Supabase (sem acesso pela API daqui — ver "Ações humanas").
- Reverter: `git revert <commit da Fase 1>`.

---

## FASE 2 — Município, feriados e eventos fixos

- **Imóvel**: `city` (nome do município) e `state` (UF) foram reaproveitados; nova coluna `Property.ibgeCode`.
  Formulários (admin e primeiro cadastro) usam `components/shared/MunicipioSelect.tsx` com a lista oficial do IBGE
  via `GET /api/ibge/municipios/[uf]` (cache 30 dias). Cadastros antigos em texto livre continuam válidos: `lib/ufs.ts`
  converte "Ceará"→"CE" na leitura (nenhum UPDATE em massa foi feito).
- **Tabelas novas** (`prisma/migrations/add_datas_especiais.sql`, aplicada): `DataEspecial` (data, nome, tipo
  NACIONAL|ESTADUAL|MUNICIPAL|EVENTO_FIXO|EVENTO_IA, uf, codigoIbge, multiplicadorSugerido, categoria, ano, fonte, link,
  status, recorrente) e `MultiplicadorSazonal` (FERIADO 20, FERIADO_PROLONGADO 35, REVEILLON_CARNAVAL 60, EVENTO_GRANDE 50 — editáveis).
- **Nacionais**: BrasilAPI `/api/feriados/v1/{ano}` gravados no banco uma vez por ano (`lib/datas-especiais/server.ts`).
  2026 e 2027 já gravados (`scripts/datas-especiais-garantir.ts`). A rotina diária da Fase 4 garante o ano seguinte.
- **Catálogo real do CE** (`lib/datas-especiais/catalogo.ts`, cada data com fonte/link):
  Data Magna do Ceará 25/03 (estadual); Fortaleza (2304400): São José 19/03 (Lei 8.796/2003), N. Sra. da Assunção 15/08,
  300 anos de Fortaleza 13/04/2026 (Lei 11.649/2026, só 2026); Jijoca de Jericoacoara (2307254): Santa Luzia 13/12
  (Lei 535/2018), aniversário 06/03 (fonte: calendário iFeriados — conferir lei); eventos: Réveillon (30–31/12) e
  Período de Carnaval (sexta a terça, calculado pela Páscoa).
  **Cruz (2304251): nenhum feriado municipal confirmado em fonte pública** — pendência (cadastrar pela tela quando a prefeitura confirmar).
  Observação: 19/03 é feriado municipal de Fortaleza, não estadual (no Estado é ponto facultativo).
- **Feriado prolongado** (`lib/datas-especiais/calendario.ts`): bloco de folga = feriado + fins de semana + outros feriados +
  uma emenda (um dia útil isolado). Bloco ≥ 3 dias = prolongado. Noites afetadas = da véspera até a última noite antes do retorno.
- **Tela**: Admin › Feriados e eventos (`/admin/datas-especiais`): filtro por ano/UF/município, prévia dos próximos 120 dias,
  importar ano pela BrasilAPI, cadastrar feriado/evento (fonte obrigatória, "repete todo ano"), desativar/reativar (nada é apagado)
  e editar os percentuais padrão.
- Ajuste de dados feito nesta fase: o primeiro seed gravou o evento "Carnaval" com o mesmo nome do feriado nacional (colisão na
  chave única, a terça ficava de fora); as 6 linhas de evento criadas minutos antes pelo próprio seed foram removidas e o evento
  passou a se chamar "Período de Carnaval". Nenhum dado de cliente foi tocado.
- Reverter: `git revert`; as tabelas novas podem ficar (não são lidas por mais nada).

---

## FASE 3 — Tarifa por dia no calendário

- **Reaproveitado (não recriado)**: diária base = `AgendaRatePlan.baseCents`; TarifaDia = `AgendaNightRate`
  (propertyId, night, cents). Migração `add_tarifa_origem.sql` (aplicada) acrescentou `origem` (MANUAL|SUGESTAO, padrão MANUAL)
  e `updatedAt`.
- **Calendário** (`/anfitriao/agenda`): valor em cada dia (negrito = valor próprio do dia; cinza = diária base;
  verde = sugestão aplicada). Abas **Reservas | Tarifas**: no modo Tarifas, toque no primeiro e no último dia (ou duas vezes no
  mesmo dia) e abre o modal do período; no modo Reservas, o dia selecionado mostra "Alterar diária" (abre o mesmo modal).
- **Modal** (`components/agenda/RateEditor.tsx` → `RateDialog`): valor do período, voltar à diária base, diária base e ajustes por
  canal, com o aviso: "Por enquanto o valor vale no Anfitrião Manage e nas reservas diretas. A atualização automática nos canais
  chega com a integração de canais."
- **ChannelRateAdapter** (`lib/channel-rates/adapter.ts`): `pushRates(imovelId, datas, valores)`; implementação atual
  `NoOpChannelRateAdapter` (não envia nada). Chamado ao salvar período manual e ao aplicar sugestão (Fase 4).
  **Decisão: a implementação real será Channex** (`CHANNEL_RATE_ADAPTER=channex`, ainda não existe; depende de contrato e credenciais).
- Reverter: `git revert`; a coluna `origem` pode ficar.

---

## FASE 4 — Alertas de tarifa sazonal

- **Rotina diária**: pg_cron `anfitriao-tarifa-sazonal` (09:00 UTC = 06:00 Fortaleza) → `POST /api/cron/tarifa-sazonal`
  com `Authorization: Bearer CRON_SECRET` (mesmo segredo do Vault `staymet_cron_secret` usado pelo ical-sync; o job do ical-sync
  não foi tocado). SQL versionado em `prisma/migrations/add_cron_tarifa_sazonal.sql` (aplicado).
- **Lógica** (`lib/alertas-tarifa.ts`): garante feriados do ano atual e do seguinte; para cada imóvel ativo com diária base,
  cruza as noites especiais do município (Fase 2) dos próximos 120 dias com a tarifa da noite (`AgendaNightRate` ou base).
  Se tarifa < base × (1 + percentual), abre `AlertaTarifa` (um por grupo de noites seguidas do mesmo evento).
  Alertas abertos acompanham os valores do dia; quando a tarifa sobe ou a data passa viram `SUPERADO`. Ignorados/aplicados não reabrem.
  Imóveis antigos sem `ibgeCode` têm o código resolvido pelo nome da cidade na lista do IBGE (em memória, sem gravar no banco).
- **Texto**: "📈 [Evento] em [cidade] — a procura costuma subir. Sugestão: R$ X (hoje R$ Y)".
  **Aplicar sugestão** grava TarifaDia com `origem = SUGESTAO` só nas noites abaixo do sugerido e chama o `ChannelRateAdapter`
  (NoOp hoje); **Ignorar** marca `IGNORADO`. Nenhuma tarifa é alterada sem o clique do anfitrião.
- **Telas**: banner no dashboard do anfitrião ("Precisa da sua atenção") e na Agenda; marcador 📈 (ícone de alta) no dia do
  calendário (verde = alerta aberto, cinza = data especial já com tarifa ok) e detalhe com o nome e a sugestão no dia selecionado.
- **Tabela nova**: `AlertaTarifa` (`add_alertas_tarifa.sql`, aplicada). Primeira execução manual (`scripts/alertas-tarifa-gerar.ts`)
  gerou 13 alertas reais para os 2 imóveis com diária base.
- **Desligar**: `TARIFA_SAZONAL_DESLIGADO=1` na Vercel (a rota responde sem fazer nada) ou
  `SELECT cron.unschedule('anfitriao-tarifa-sazonal');` no banco.

---

## FASE 5 — IA de eventos especiais (estrutura, DESLIGADA)

- `lib/eventos-ia/servico.ts`: interface `FonteBuscaEventos.buscar({uf, codigoIbge, municipio, de, ate})`, implementação atual
  `SemFonteDeEventos` (devolve vazio, não chama nada), `gravarCandidatos` (recusa evento sem **fonte e link**; grava como
  `EVENTO_IA` com `status = PENDENTE_REVISAO`, que não gera alerta) e `buscarEventosIA` (sai na hora se a flag estiver desligada).
- Rota `POST /api/cron/eventos-ia` (Bearer `CRON_SECRET`). **Nenhum job agendado** chama esta rota.
- Revisão: cartão "Evento encontrado" no dashboard do anfitrião (Confirmar → `ATIVO`, passa a gerar alerta; Descartar → `DESCARTADO`),
  autorizado só para quem gerencia imóvel no município; no Admin › Feriados e eventos, botão "Confirmar".
- **Flag**: `EVENTOS_IA_ATIVO=false` (ausente = desligado). **Nenhuma chamada foi executada.**
- **Para ligar (ações humanas)**: (1) escolher a fonte de busca (ex.: API de eventos/ingressos ou busca web com IA) e criar a
  implementação de `FonteBuscaEventos` com `EVENTOS_IA_FONTE`; (2) autorizar o custo por busca; (3) agendar o job
  (`cron.schedule('anfitriao-eventos-ia', '0 10 * * 1', ...)` no mesmo padrão do `add_cron_tarifa_sazonal.sql`); (4) `EVENTOS_IA_ATIVO=true`.

---

## FASE 6 — Integração com o Hub (WhatsApp Meta + agente)

### No Anfitrião Manage (commit aaee783)
- **Token por conta**: tela `/anfitriao/whatsapp` › "Gerar token para o Somar Hub" (mostrado uma vez; só o SHA-256 fica em
  `IntegracaoHub`; até 3 ativos; "Revogar" corta na hora). Escopo = imóveis que o dono do token gerencia (regra da Agenda).
- **API** `/api/integracao/hub/*` (Bearer `amh_…`, limite 120 req/min por token, fora do proxy de login):

| Rota | Uso |
|---|---|
| `GET /imoveis` | imóveis da conta + `agenteAtivo` |
| `GET /imoveis/:id` | dados do imóvel e do guia (endereço, mapa, horários, regras, Wi-Fi, parceiros, links do guia e de avaliação) |
| `GET /reserva-ativa?telefone=` | reserva em andamento/próxima (−7/+2 dias) casando o telefone do hóspede (`Booking.guestContact`, com/sem 55 e 9º dígito) |
| `GET /disponibilidade?propertyId&checkin&checkout` | ocupação multicanal + tarifa por noite (TarifaDia ou base) e total |
| `POST /ocorrencias` | relato do hóspede/prestador vira `Occurrence` (com fotos por URL) |
| `POST /sugestoes` | sugestão ou avaliação 1–5 (caixinha de sugestões) |
| `POST /alertas` | HANDOFF / RECLAMACAO / INSATISFACAO → `AlertaAtendimento` (painel) |
| `POST /status` | o Hub informa número e status da conexão |

  Com o agente **desligado** no imóvel, as rotas de dados devolvem 403 para ele (o agente não enxerga o imóvel).
- **Tabelas novas** (`add_integracao_hub.sql`, aplicada): `IntegracaoHub`, `ImovelWhatsapp` (agenteAtivo padrão **false**,
  status da conexão), `AlertaAtendimento`.
- **Tela WhatsApp** (link no dashboard): status da conexão, liga/desliga do agente por imóvel, alertas do atendimento com
  "Marcar como visto", vínculo com o Hub. Dashboard mostra cartão vermelho quando há conversa esperando o dono.

### No Somar Hub (commit 05e676d em `central_somar`, tudo aditivo)
- `anfitriao_links` (migração 210, aplicada pela Management API): vínculo tenant ↔ conta, token cifrado.
- Agente "Anfitrião": ganchos opcionais `getAnfitriaoPrompt`/`processAnfitriaoReply` no pipeline (mesmo padrão do S.Shop).
  A resposta passa pelo `aiRespond` existente → **rodízio Groq → Gemini → OpenAI e travas de custo do tenant** sem mudança.
- Regras do agente (prompt em `packages/shared/src/anfitriao-agent.ts`): responder **só com dados cadastrados**; **idioma do
  hóspede**; não souber / reclamação / insatisfação → marcador → `AlertaAtendimento` no painel + **handoff** pelo mecanismo do
  Hub (IA pausada na conversa, nota interna, aviso à equipe). Disponibilidade e preço são escritos pelo servidor com os dados
  reais (a IA nunca informa valor).
- **Conexão do número**: reaproveita o fluxo existente (Configurações › WhatsApp, Embedded Signup). A tela `/settings/anfitriao`
  envia o número/status para o Anfitrião Manage.
- **Travas**: `ANFITRIAO_HUB_ATIVO` (env, ausente = desligado) + `tenant_flags.anfitriao_agente` (ausente = desligado) +
  vínculo ativo + agente ligado no imóvel. Sem elas, nenhum cliente atual do Hub é afetado (a checagem do env acontece antes de
  qualquer consulta).
- Validação: type-check, 2007 testes existentes do Hub e build verdes.

---

## FASE 7 — Jornada automática da reserva

- **Etapas por imóvel** (tela WhatsApp › "Jornada automática da reserva", cada uma **desligada por padrão**): Confirmação
  (reserva nova, até 2 dias depois de entrar na agenda), Pré-check-in D-3 (horário de chegada, pessoas, placa, documentos),
  Dia da chegada (instruções, localização, link do guia), Meio da estadia ("tudo certo?", estadias ≥ 3 noites), Véspera do
  check-out, Pós check-out (avaliação, reaproveitando `/guia/[id]/avaliar`).
- **Tabelas** (`add_jornada.sql`, aplicada): `JornadaEtapaConfig` (imóvel × etapa, ativo=false), `ModeloMensagem`
  (18 modelos: 6 etapas × pt_BR/en/es, **status RASCUNHO**), `JornadaEnvio` (uma linha por reserva × etapa: idempotência).
- **API**: `GET /api/integracao/hub/jornada` (mensagens que vencem hoje, com modelo no idioma pelo DDI do telefone e parâmetros
  preenchidos com dados reais) e `POST /api/integracao/hub/jornada` (registra ENVIADO / SEM_TELEFONE / FALHOU).
- **Agendamento pelo mecanismo do Hub**: Vercel Cron `/api/cron/anfitriao-jornada` (`0 13 * * *` = 10h Fortaleza), commit no
  `central_somar`. Envia **somente** modelo com status `APPROVED` em `message_templates` do tenant e respeita opt-out. Trava
  própria `ANFITRIAO_JORNADA_ATIVO` (ausente = a rota responde `desligado` sem consultar nada) + as travas do agente.
- **Nada foi submetido à Meta nem enviado.** Os modelos precisam ser criados no Hub (Modelos de mensagem) com o mesmo nome e
  idioma e aprovados pela Meta; depois, marcar `APROVADO` em `ModeloMensagem` (só informativo no painel).
- **Sem telefone** (reservas Airbnb/Booking pelo iCal não trazem telefone): o Hub registra `SEM_TELEFONE` e a tela mostra um texto
  curto com link `wa.me` do WhatsApp do anfitrião para colar no chat do canal ("Copiar texto" / "Já colei no chat").

### Modelos (categoria UTILITY; variáveis {{n}} na ordem da coluna `variaveis`)

| Nome Meta | Variáveis | pt_BR |
|---|---|---|
| am_confirmacao | nome, imóvel, entrada, hora check-in, saída, hora check-out | Olá, {{1}}! Sua reserva em {{2}} está confirmada: entrada em {{3}} a partir das {{4}} e saída em {{5}} até as {{6}}. Qualquer dúvida, é só responder esta mensagem. |
| am_pre_checkin | nome, imóvel | Olá, {{1}}! Faltam 3 dias para sua chegada em {{2}}. Para deixarmos tudo pronto, responda por favor: horário previsto de chegada, número de pessoas, placa do carro (se houver) e nome completo e documento de cada hóspede. |
| am_chegada | nome, imóvel, hora check-in, localização, guia | Bem-vindo(a), {{1}}! Hoje é o dia da sua chegada em {{2}}. Check-in a partir das {{3}}. Localização: {{4}}. Guia da casa com Wi-Fi, regras e dicas: {{5}} |
| am_meio_estadia | nome, imóvel | Olá, {{1}}! Está tudo certo na {{2}}? Se precisar de alguma coisa, é só responder esta mensagem. |
| am_vespera_checkout | nome, imóvel, hora check-out, guia | Olá, {{1}}! Amanhã é o dia da sua saída da {{2}}, até as {{3}}. As orientações de saída estão no guia: {{4}}. Obrigado pela estadia! |
| am_pos_checkout | imóvel, nome, link avaliar | Obrigado pela estadia na {{1}}, {{2}}! Sua avaliação ajuda muito: {{3}} |

As versões **en** e **es** estão na tabela `ModeloMensagem` e visíveis na tela WhatsApp (seção "Modelos de mensagem").
Custo: cada modelo enviado é cobrado pela Meta por conversa iniciada (categoria utilidade) — entra no preço do plano.

---

## FASE 8 — Reserva direta e extras

- **Orçamento**: o agente usa `/disponibilidade` (agenda multicanal + TarifaDia/base). Valor e disponibilidade são escritos pelo
  servidor, nunca pela IA. Noite sem tarifa → sem valor e handoff.
- **Pré-reserva** (`PreReserva`): marcador `[[ANFITRIAO_PRE_RESERVA: entrada | saída | pessoas]]` → `POST /api/integracao/hub/pre-reservas`.
  Segura as datas por **X horas** (configurável por imóvel, 1–72, padrão 24) — as pré-reservas vigentes entram como conflito na
  disponibilidade. Vencido o prazo, vira EXPIRADA na leitura (sem cron). Alerta `PRE_RESERVA` no painel.
- **Confirmação só pelo dono** (tela WhatsApp › "Reserva direta, extras e Pix"): Confirmar cria `Booking` origem DIRETO na agenda
  (a exportação iCal existente passa a bloquear os canais — a exportação não foi alterada); Recusar libera as datas; "Pix recebido"
  marca PAGA. **Limitação**: enquanto só pré-reservada, a data NÃO é bloqueada no Airbnb/Booking (o iCal exporta só reservas).
- **Extras** (`ExtraImovel`, `PedidoExtra`): entrada antecipada, saída tardia, transfer, passeio, café da manhã, outro; preço por
  imóvel; vínculo opcional com parceiro do guia (`Partner` do imóvel). O agente oferece só os extras ativos com o preço cadastrado;
  pedido via `[[ANFITRIAO_EXTRA: id | observação]]` → `POST /api/integracao/hub/extras` → dono confirma/recusa/"Pix recebido".
- **Pix**: reaproveita o gerador do Hub (`@somar/shared/pix`: `normalizePixKey` + `buildPixPayload`, BR Code copia-e-cola com
  valor). Chave, tipo, titular e cidade ficam no imóvel (`ImovelWhatsapp.pix*`). Depois que o dono confirma, quando o hóspede
  pergunta como pagar, o agente usa `[[ANFITRIAO_PIX: id]]` e o servidor escreve o código. Conferência do pagamento é manual
  (não há PSP/webhook: **pendência** se quiser baixa automática).
- **Aviso ativo ao hóspede** quando o dono confirma: **pendente** (fora da janela de 24 h exige modelo aprovado; hoje o Pix é
  entregue quando o hóspede volta a falar).
- **Flags**: `ImovelWhatsapp.reservaDiretaAtiva` (padrão false, por imóvel) + todas as travas do agente (Fase 6).
- Migração `add_reserva_direta.sql` (aplicada; só acrescenta).

---

## FASE 9 — Operação via WhatsApp

Migração `add_operacao_whatsapp.sql` (aplicada; só acrescenta).

- **Aviso ao prestador de limpeza** (tela WhatsApp › "Aviso de limpeza", **desligado por padrão**, por imóvel): escolhe-se o
  prestador vinculado ao imóvel (Equipe, papel PRESTADOR, com telefone). No dia do check-out a rota `/jornada` inclui a etapa
  `AVISO_LIMPEZA` (horário de saída + próxima entrada) e o cron do Hub envia o modelo `am_aviso_limpeza` (pt_BR, RASCUNHO:
  precisa de aprovação da Meta; até lá nada sai).
- **Fotos e relatos pelo WhatsApp viram ocorrência**: `GET /api/integracao/hub/contato` identifica se o número é de um
  prestador dos imóveis com agente ligado; o agente entra em "modo prestador" (sem dados de hóspedes nem valores) e registra
  relatos como `Occurrence` origem PRESTADOR. Hóspede: origem HOSPEDE (Fase 6). A foto recebida (cópia já guardada pelo Hub no
  Storage) vai anexada em `photos` (pipeline passa `mediaUrl` ao gancho do Anfitrião).
- **Ficha do hóspede** (pré-check-in): marcadores `[[ANFITRIAO_CHEGADA: HH:MM | placa | pessoas]]` e
  `[[ANFITRIAO_HOSPEDE: nome | tipo doc | número | nascimento | nacionalidade]]` → `POST /api/integracao/hub/ficha` → salvo na
  reserva (`Booking.horarioChegada`, `placaVeiculo`, `acompanhantes` JSON com campos da FNRH, `fichaAtualizadaEm`). O dono vê em
  "Reserva direta, extras e Pix" › "Fichas dos hóspedes". **Atenção LGPD**: documentos são dados pessoais; ficam só no banco do
  Anfitrião Manage. **Risco**: se a sincronização iCal recriar a reserva (mudança de UID no canal), a ficha fica na reserva antiga.
- **Insatisfação → alerta imediato** (Fase 6: marcador INSATISFACAO → `AlertaAtendimento` + IA pausada + aviso à equipe) e,
  agora, **o pedido de avaliação (POS_CHECKOUT) não é enviado** a quem reclamou/ficou insatisfeito nos últimos 30 dias.
- Envio do FNRH ao governo: **não implementado** (pendência; campos prontos).
## FASE 10 — Fechamento

### (a) Resumo por fase e commits

| Fase | O que mudou | Commits staymet | Commits Hub (`central_somar`) |
|---|---|---|---|
| 0 | Levantamento, arquitetura, n8n só listado (25 workflows, nenhum tocado; decisão: pg_cron em vez de workflow AM_) | d1ea0b6 | — |
| 1 | Nome "Anfitrião Manage" no app, PWA, mensagens e telas | 6ea7b09 | — |
| 2 | Município (IBGE), feriados nacionais (BrasilAPI) + estaduais/municipais/eventos reais, multiplicadores, tela admin | 2680a62 | — |
| 3 | Tarifa por dia (MANUAL/SUGESTÃO), modo Tarifas na agenda, adaptador de canais (NoOp) | afc14c6 | — |
| 4 | Alertas sazonais de tarifa + cron pg_cron 09:00 | 1df3464 | — |
| 5 | IA de eventos: estrutura e revisão, desligada, sem fonte | 88e9a84 | — |
| 6 | API `/api/integracao/hub/*`, token por conta, tela WhatsApp, agente Anfitrião no Hub | aaee783, 13a130b | 05e676d |
| 7 | Jornada da reserva, 18 modelos em rascunho, wa.me sem telefone, cron do Hub | 8515fbc | bf45614 |
| 8 | Pré-reserva com prazo, confirmação do dono, extras, Pix | ea230d6 | 435282f |
| 9 | Aviso de limpeza, prestador → ocorrência com foto, ficha FNRH, sem avaliação após reclamação | 0003844, e773248 | 4bb8630 |
| 10 | Este fechamento | (este commit) | — |

Validação de cada fase: `tsc` + `build` (staymet); `turbo type-check`, `vitest` (2007 testes existentes) e build do web (Hub).
Obs.: em rodadas sob carga, o teste `ai-guard` (varredura de arquivos) estourou o tempo de 5 s; isolado passa — não é violação.

### Tabelas, rotas e migrações novas

- staymet (todas aplicadas pela CLI, só acrescentam): `add_datas_especiais`, `add_tarifa_origem`, `add_alertas_tarifa`,
  `add_cron_tarifa_sazonal`, `add_integracao_hub`, `add_jornada`, `add_reserva_direta`, `add_operacao_whatsapp`.
  Tabelas: DataEspecial, MultiplicadorSazonal, AlertaTarifa, IntegracaoHub, ImovelWhatsapp, AlertaAtendimento,
  JornadaEtapaConfig, ModeloMensagem, JornadaEnvio, ExtraImovel, PreReserva, PedidoExtra (+ colunas em Property, AgendaNightRate, Booking).
- Rotas staymet: `/api/ibge/municipios/[uf]`, `/api/cron/tarifa-sazonal`, `/api/cron/eventos-ia` (não agendada),
  `/api/integracao/hub/{imoveis, imoveis/[id], reserva-ativa, disponibilidade, ocorrencias, sugestoes, alertas, status, jornada,
  pre-reservas, extras, contato, ficha}`. Telas: `/admin/datas-especiais`, `/anfitriao/whatsapp`, `/anfitriao/whatsapp/reservas`.
- Hub: migração `210_anfitriao_manage` (aplicada via Management API), `/settings/anfitriao`, `/api/cron/anfitriao-jornada`
  (vercel.json, 13:00 UTC), `apps/web/lib/anfitriao/*`, `packages/shared/src/anfitriao-agent.ts`, ganchos opcionais no pipeline.
- iCal (exportação/importação e `/api/cron/ical-sync`) **não foi alterado**. n8n **não foi tocado**.

### (b) Lista de chaves

| Variável | Projeto | Situação | Onde cadastrar |
|---|---|---|---|
| DATABASE_URL, DIRECT_URL | staymet | encontrada (.env) | Vercel staymet (já em uso) |
| NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY | staymet | encontradas | Vercel staymet (já em uso) |
| CRON_SECRET | staymet | encontrada (+ Vault `staymet_cron_secret`) | Vercel staymet (já em uso) |
| NEXT_PUBLIC_APP_URL, NEXT_PUBLIC_APP_NAME | staymet | encontradas | Vercel staymet; conferir APP_NAME = "Anfitrião Manage" |
| TARIFA_SAZONAL_DESLIGADO | staymet | nova, opcional (ausente = alertas ligados) | Vercel staymet, só para desligar (`1`) |
| EVENTOS_IA_ATIVO, EVENTOS_IA_FONTE | staymet | novas, ausentes (= desligado) | Vercel staymet, só após autorizar custo |
| CHANNEL_RATE_ADAPTER | staymet | nova, ausente (= NoOp) | Vercel staymet, quando houver Channex |
| ANFITRIAO_HUB_ATIVO | Hub | **nova, ausente (= desligado)** | Vercel Hub (`true` para liberar) |
| ANFITRIAO_JORNADA_ATIVO | Hub | **nova, ausente (= desligado)** | Vercel Hub (`true` para liberar) |
| ACCESS_TOKEN_ENCRYPTION_KEY, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET, META_* | Hub | encontradas | Vercel Hub (já em uso) |
| GROQ_API_KEY | Hub | encontrada | Vercel Hub (já em uso) |
| GEMINI_API_KEY, OPENAI_API_KEY | Hub | não estão nos .env locais | conferir na Vercel Hub (rodízio usa se existirem) |
| SUPABASE_ACCESS_TOKEN | Hub (raiz) | encontrada | só local (scripts de migração) |
| Token `amh_…` da conta | staymet → Hub | gerado pelo dono | colado em Hub › /settings/anfitriao (fica cifrado) |

### (c) Ações humanas, em ordem

1. **Vercel staymet**: conferir `NEXT_PUBLIC_APP_NAME=Anfitrião Manage` e redeploy.
2. **Supabase Auth (staymet)**: Authentication › Emails: trocar "Staymet" por "Anfitrião Manage" no remetente e nos modelos
   (a API recusou o token disponível).
3. **Logo**: nova arte para `public/logo.png` (a imagem ainda diz MANAGEMENT).
4. **Feriados de Cruz/CE**: confirmar leis municipais e cadastrar em Admin › Datas especiais.
5. **Hub › Configurações › WhatsApp**: o dono conecta o próprio número (Embedded Signup existente).
6. **Modelos na Meta**: no Hub › Modelos, criar os `am_*` (nomes, idiomas e textos da Fase 7/9), categoria UTILITY, enviar
   para aprovação; quando aprovados, marcar APROVADO em `ModeloMensagem` (informativo).
7. **Anfitrião Manage › WhatsApp**: "Gerar token" → copiar.
8. **Hub › /settings/anfitriao**: colar endereço + token → "Testar" → "Ativar vínculo".
9. **Ligar o recurso** (piloto em um tenant): Vercel Hub `ANFITRIAO_HUB_ATIVO=true`; SQL no Hub
   `insert into tenant_flags (tenant_id, flag, enabled) values ('<tenant>', 'anfitriao_agente', true) on conflict (tenant_id, flag) do update set enabled = true;`;
   IA do tenant ligada; no Anfitrião Manage ligar o agente no imóvel.
10. **Jornada**: ligar etapas por imóvel; Vercel Hub `ANFITRIAO_JORNADA_ATIVO=true` (só envia modelo aprovado).
11. **Reserva direta**: preencher Pix (tipo, chave, titular, cidade) e prazo; ligar "Agente pode fazer pré-reservas".
12. **Limpeza**: cadastrar telefone do prestador, escolher em "Aviso de limpeza" e ligar.
13. **Decisões**: contratar Channex (preço nos canais); autorizar custo e fonte da IA de eventos; incluir custo de mensagens
    de modelo no preço do plano; definir se haverá envio automático da FNRH.

### (d) Flags e como ligar/desligar

| Flag | Onde | Padrão | Desligar |
|---|---|---|---|
| `ANFITRIAO_HUB_ATIVO` | env Vercel Hub | ausente = OFF | remover/`false` + redeploy |
| `anfitriao_agente` | `tenant_flags` (Hub) por cliente | ausente = OFF | `update tenant_flags set enabled=false where flag='anfitriao_agente'` |
| Vínculo ativo | Hub › /settings/anfitriao | OFF | "Pausar vínculo" |
| `ANFITRIAO_JORNADA_ATIVO` | env Vercel Hub | ausente = OFF | remover |
| Agente por imóvel | Anfitrião Manage › WhatsApp | OFF | interruptor |
| Etapas da jornada | Anfitrião Manage › WhatsApp | OFF | interruptor por etapa |
| Reserva direta | Anfitrião Manage › Reserva direta | OFF | desmarcar |
| Aviso de limpeza | Anfitrião Manage › WhatsApp | OFF | desmarcar |
| Extras | por extra | ativo ao cadastrar | "Pausar" |
| `EVENTOS_IA_ATIVO` | env staymet | OFF | remover |
| `TARIFA_SAZONAL_DESLIGADO` | env staymet | alertas ON | `1` |
| `CHANNEL_RATE_ADAPTER` | env staymet | NoOp | remover |
| Token do Hub | Anfitrião Manage › WhatsApp | — | "Revogar" (corta na hora) |

### (e) O que pode quebrar e como reverter

- **Pipeline do Hub** (único ponto compartilhado com os clientes atuais): ganchos opcionais; sem `ANFITRIAO_HUB_ATIVO` a função
  retorna antes de qualquer consulta. Reverter: `git revert 05e676d 435282f 4bb8630` no `central_somar` (ou só remover a env).
- **Cron da jornada**: responde "desligado" sem a env. Reverter: `git revert bf45614` (remove rota e entrada no vercel.json).
- **Alertas sazonais (pg_cron)**: `select cron.unschedule('anfitriao-tarifa-sazonal');` ou `TARIFA_SAZONAL_DESLIGADO=1`.
- **Pré-reserva** não bloqueia Airbnb/Booking até o dono confirmar (risco de overbooking no intervalo; o prazo é curto e a
  confirmação recusa se as datas já foram ocupadas).
- **Ficha do hóspede** pode ficar na reserva antiga se o iCal recriar a reserva com outro UID.
- **Pix** é conferido manualmente (sem PSP/webhook).
- **Telefone**: reservas de canal via iCal não trazem telefone → agente não reconhece o hóspede até ele informar; jornada usa wa.me.
- **Tabelas novas** podem ser removidas sem afetar dados antigos (todas novas; colunas novas com padrão). Remoção é destrutiva:
  só com OK explícito.
- **Código staymet**: `git revert <commit>` da fase; as migrações ficam (aditivas, sem efeito se o código sair).
- Backups deixados: `git stash` "backup-antes-anfitriao-manage" no staymet e o worktree `C:\SOMAR\CLIENTES\somar_hub_anfitriao`
  (branch `anfitriao-manage`); o checkout local `somar_hub` não foi tocado.

### Pendências e decisões
- **Channex** (ou outro channel manager) para enviar preço aos canais — hoje só aviso + NoOp.
- **IA de eventos** depende de autorização de custo e de uma fonte com link verificável.
- **Modelos da Meta** precisam de aprovação; custo por mensagem de modelo entra no preço do plano.
- Aviso ativo ao hóspede quando o dono confirma pré-reserva/extra (precisa de modelo aprovado).
- Baixa automática do Pix (PSP), envio da FNRH, edição dos textos dos modelos pela tela.
