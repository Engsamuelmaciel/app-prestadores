# App para prestadores de serviço — contexto do projeto

Nome em aberto (usar `{{NOME_APP}}`; na tela, "Prestize" provisório, constante `NOME_APP` em `public/app.js`). Responder sempre em português do Brasil; o responsável (Samuel) não é programador e usa principalmente o celular: explicar em linguagem simples.

Especificação completa em `docs/PROMPT-APP.md` (seções 1 a 6 e 8 valem sempre; da seção 7 só a fatia pedida). Cada fatia termina com relatório (seção 9) e PARA esperando aprovação.

## Regras fixas
- Só a fatia pedida; ideia fora dela vai para "sugestões deixadas de fora".
- Nada de produção, PR ou merge sem pedido do Samuel. Não criar recurso na Cloudflare (Worker, D1, R2) sem autorização.
- Dinheiro em centavos inteiros; percentuais em centésimos de ponto (`*_bp`). Fórmulas em `public/dinheiro.js` (usado pela tela e pelo servidor), cada uma com teste de casos conferidos à mão.
- Toda tabela de dados do prestador leva `negocio_id` e toda consulta filtra por ele (vem da sessão, nunca do pedido). Teste de isolamento obrigatório (`test/api.test.js`).
- Nada de segredos, senhas ou dados reais no repositório. CSP restrita: nada de `style="…"` nem script inline.
- Teste falhando: corrigir o código, não o teste.

## Como rodar (local)
- `npm test` (node:test; banco SQLite em memória imitando o D1, `test/d1-local.js`).
- `npm run local` abre http://localhost:8788 com a tela e a API (banco em memória, some ao parar).

## Estado
- Fatia 1 (fundação e cadastros) feita: cadastro/login/recuperação, sessão, CSRF, limite de taxa, parâmetros, clientes, catálogo, categorias, PWA. Ver o relatório da fatia.

## Construtor de página (vitrine) — adiantado da fatia 5 a pedido do Samuel
- Modelo único em `public/vitrine-modelo.js` (blocos, paletas, fontes, modelos por nicho, `sanear`): usado pelo servidor (valida tudo) e pela tela. Banco: migração 002 (`vitrines`: rascunho e publicado). Rotas: `src/vitrine.js`.
- Página pública em `/v/{slug}` (não `/{slug}`, para não competir com os arquivos); `GET /api/p/{slug}` devolve só o publicado. O Worker preenche título e prévia (og:) escapados; o desenho é feito no navegador por `vitrine-render.js` (só textContent; cores por variáveis CSS via JS por causa da CSP).
- Editor (`public/editor.js`, aba "Página"): blocos (adicionar, editar, mover, remover com desfazer), modelos por nicho, 12 paletas + cor própria com aviso de contraste, 6 fontes do sistema, 4 cartões, 3 disposições, prévia ao vivo, rascunho automático, publicar/tirar do ar.
- Fora por enquanto: fotos/logo (precisa R2), pedidos de orçamento gravados no app (hoje o botão abre o WhatsApp), contagem de visitas, domínio próprio.

## Fotos e pedidos de orçamento (migração 003; `src/imagens.js`, `src/imagem.js`, `public/imagem.js`)
- FOTOS (R2, binding `FOTOS`, bucket marcador `app-prestadores-fotos-teste`; NADA criado na Cloudflare): logo, foto de fundo da capa, foto do "Sobre" e galeria "Trabalhos realizados" (até 12). O celular reduz a foto (1600 px; logo 512 px) e a redesenha (tira EXIF/GPS); o servidor confere o tipo pelos BYTES (só JPEG/PNG) e remove metadados de novo. Nome aleatório de 128 bits em `negocio_id/id`; até 5 MB; 60 fotos de página por negócio. Fotos da página são públicas pelo código (`/api/img/{id}`); ao PUBLICAR, as que não estão em nenhuma versão (e têm mais de 1 h) são apagadas.
- PEDIDOS: bloco "Formulário de pedido" na vitrine (nome, WhatsApp, descrição, até 3 fotos). Público: `POST /api/p/{slug}/foto` e `/pedido` — campo-isca anti-robô, limite por IP e por negócio (tabela `tentativas`), WhatsApp validado, chave de idempotência (reenvio não duplica), foto só do próprio negócio e usada uma vez. Fotos de pedido NUNCA são públicas (só o dono, `/api/pedidos/img/{id}`). Prestador: aba "Página › Pedidos" (selo no menu e no início), situações novo/visto/virou cliente/descartado (nada é apagado), "Chamar no WhatsApp", "Salvar como cliente".
- Ainda não: orçamento a partir do pedido (a calculadora/orçamento é a fatia 3), aviso por e-mail/push, apagar fotos de pedidos antigos (LGPD, fatia 6), WebP no servidor (o app converte), contagem de visitas.
- Aprendido: o `h()` do renderizador também precisa ligar `onclick` por addEventListener (atributo inline é bloqueado pela CSP); `img-src` ganhou `blob:` só para a miniatura local das fotos.

## Calculadora e orçamentos (fatia 3; migração 004; `src/orcamentos.js`, `public/orcamentos.js`, `public/orcamento.*`)
- CALCULADORA (`public/dinheiro.js`, testada à mão): custo = horas×valor da hora + materiais + deslocamento + outros; mínimo = custo ÷ (1 − imposto); sugerido = custo ÷ (1 − imposto − margem), sempre arredondado para cima; imposto+margem ≥ 100% bloqueia. Semáforo: verde ≥ sugerido, amarelo ≥ mínimo, vermelho abaixo (sempre com ícone + texto). "Onde melhorar" = efeito real de ±10% em horas, material e preço.
- ORÇAMENTO: código ORC-AAAA-NNNN, situação rascunho → enviado → aprovado/recusado; "vencido" é calculado pela validade (data de Brasília). Só rascunho edita; depois, "nova versão" (copia e mantém o link antigo intacto). Total sempre recalculado no servidor.
- LINK DO CLIENTE `/o/<64 hex>`: só o hash fica no banco; o link aparece UMA vez ao enviar; gerar novo invalida o anterior. Cliente aprova/recusa sem conta (limite por IP, resposta imutável e idempotente; vencido = 410). Página noindex/no-store, tudo por textContent.
- Um toque: "Criar orçamento" no pedido da vitrine cria cliente + rascunho (sem duplicar).
- Menu: Início | Orçamentos | Clientes | Página | Mais (Calculadora, Serviços, Ajustes). Módulo `orcamentos.js` carregado sob demanda; SW `app-v4`.
- Testes: 37 automáticos (5 de orçamentos) e navegador local (390 e 1366 px): calculadora → orçamento → link → cliente aprova → lista → nova versão.
- Pendente: PDF próprio (hoje "Imprimir / salvar PDF" do navegador), aviso ao prestador quando o cliente responde (só aparece na lista), conversão do orçamento aprovado em serviço/financeiro (vem na fatia 2).

## Financeiro (fatia 2; migração 005; `src/financeiro.js`, `public/financeiro.js`, `public/financeiro-modelo.js`)
- DOIS CONCEITOS: CAIXA (`lancamentos`: dinheiro que realmente entrou/saiu; nunca editado nem apagado) e CONTAS (`contas`: a receber/a pagar, cada parcela é uma linha; atrasada = aberta com vencimento passado, calculado na leitura). Baixar uma conta grava o lançamento e marca paga num lote só (sem pagar duas vezes). Erro no caixa = ESTORNO (lançamento oposto, mesma data e categoria, motivo obrigatório, uma vez só, índice único); estornar a baixa reabre a conta. Totais de entrada/saída contam estorno como correção (não inflam).
- PARCELAS (`public/financeiro-modelo.js`, usado no servidor e na tela): sobra de centavos vai para as primeiras parcelas (100,00 em 3 = 33,34 + 33,33 + 33,33); meses somados a partir da data base (31/01 → 28/02 → 31/03); até 60 parcelas; valor precisa ser ≥ nº de parcelas.
- Orçamento APROVADO vira contas a receber (`POST /api/contas {orcamento_id, parcelas, vencimento}`; uma vez só; botão "Cobrar este orçamento"/"Ver cobranças").
- Painel (saldo, mês, a receber/pagar com atrasados, próximos 7 dias, gráfico de 6 meses em SVG, saídas por categoria), Caixa, Contas (chips a receber/a pagar × situação), Relatório (período até 366 dias, por categoria e forma, CSV com ponto e vírgula/BOM/anti-fórmula, imprimir/PDF). Cobrança e recibo = texto pronto para o WhatsApp (sem envio automático). Cartão do saldo no Início.
- Menu: Início | Orçamentos | Financeiro | Clientes | Mais (Minha página, Calculadora, Serviços, Ajustes). O selo de pedidos novos passou para "Mais".
- Testes: 43 automáticos (6 de financeiro, saldo/parcelas/estorno conferidos à mão) e navegador local (390 e 1366 px): entrada, saída, conta em 3 parcelas, baixa, estorno, relatório com download do CSV, cobrar orçamento. SW `app-v5`.
- NÃO TEM (decisão): pagamento parcial de uma conta (use parcelas), recorrência automática (aluguel mensal = parcelar em 12), conciliação bancária, comissão, fechamento de mês travado, anexo de comprovante, cobrança automática/Pix/gateway.

## Agenda (fatia 4, parte 1; migração 006; `src/agenda.js`, `public/agenda.js`)
- Compromissos do prestador (o cliente NÃO agenda sozinho): `agenda_eventos` com tipo serviço ou bloqueio, data/hora (BRT), duração 5–1440 min (termina até a meia-noite), cliente e orçamento opcionais, local, valor combinado opcional. Situações: agendado → concluído | faltou | cancelado (motivo obrigatório); reabrir volta para agendado; só edita agendado. Nada é apagado.
- CHOQUE DE HORÁRIO: o servidor responde 409 com a lista de conflitos; a tela avisa e oferece "Salvar mesmo assim" (`ignorar_conflito`). Encostar (fim = início) não é choque; cancelado libera o horário; bloqueio conta.
- Visões: Dia (faixa da semana + linha do tempo com blocos lado a lado quando se sobrepõem e linha do "agora"), Mês (bolinha com a contagem) e Lista (próximos 60 dias). A linha do tempo posiciona por CSSOM (`el.style.top`), não por atributo style (a política de segurança bloqueia o atributo).
- Ligações: "Lembrar cliente pelo WhatsApp" (texto pronto), "Serviço concluído" oferece registrar o recebimento no caixa (formulário já preenchido), orçamento aprovado tem "Agendar este serviço", cartão "Hoje" no Início.
- Menu: Início | Agenda | Orçamentos | Financeiro | Mais (Clientes, Página, Calculadora, Serviços, Ajustes). SW `app-v6`. Testes: 47 automáticos (4 de agenda) + navegador 390/1366.
- Fica para a próxima parte: entidade SERVIÇO com custos previstos×reais e visão de lucro; horário de trabalho/funcionamento; lembrete push; arrastar para remarcar.

## Tela inicial (`GET /api/inicio`, `src/inicio.js`, `public/inicio.js`)
- Uma chamada traz tudo: resultado e saldo, série de 6 meses, contas atrasadas (receber/pagar) e a vencer em 7 dias, orçamentos aguardando/vencendo em 3 dias/aprovados sem cobrança, pedidos novos, agenda de hoje e amanhã. Teste com números conferidos à mão e isolamento.
- Tela: saudação por horário (BRT), cartão "Sobrou neste mês" com gráfico SVG de 6 meses e saldo em caixa, 4 atalhos (novo orçamento, marcar serviço, registrar entrada, calculadora), "Pede sua atenção" (só aparece o que tem pendência; cada linha leva ao filtro certo), "Hoje na agenda" (próximo compromisso destacado), "A receber em 7 dias" e "Sua hora vale", primeiros passos (some quando completos). `/api/eu` passou a trazer `negocio.pagina_publicada`. SW `app-v7`. 48 testes.

## Fatia 4 (parte 2): Serviços com custo e lucro
- Serviço (`src/servicos.js`, migração 007, tela `public/servicos.js`, menu Mais → "Meus serviços" e "Lucro"): nasce de orçamento aprovado (botão "Criar serviço"), do catálogo ou avulso. Código SRV-AAAA-NNNN. Custos previstos × reais; imposto guardado na criação.
- Pagar despesa durante o serviço sai do caixa. Concluir: pede valor faturado, custo real de cada linha (paguei / a pagar), quanto recebeu (resto vira contas a receber em parcelas). Mostra lucro real, margem e "quanto deixou de ganhar" (desconto, custo acima, não recebido, orçamentos recusados).
- Cancelar exige motivo; despesa já paga fica como perda (fora do lucro).
- Relatório de lucro (`GET /api/servicos/lucro`): totais, mais/menos lucrativos, por cliente.
- Testes: 52 automáticos + navegador (390/1366 px). Migração 007 aplicada no banco de teste. A tela inicial avisa "N serviços em andamento".

## Atendimento (migração 008)
- Na agenda, "Marcar serviço" deixa escolher do catálogo (preenche nome, valor, duração). No compromisso, "Iniciar atendimento" cria o serviço (uma vez só por compromisso, `agenda_eventos.servico_id`), inicia e abre a tela de atendimento: "+ Lançar custo" na hora (já pago sai do caixa; "ainda não" vira conta a pagar ao concluir) e anotações (`servico_notas`). Concluir o serviço marca o compromisso como concluído. Testes: 53 automáticos + navegador.

## Registro do serviço, comprovante e ficha do cliente
- Serviço concluído é um registro: lista com busca (título, cliente, código) e filtro Concluídos; no detalhe, "Emitir comprovante" (número, data, cliente, valor, recebido, falta receber e parcelas; imprimir/PDF e enviar por WhatsApp; texto "não substitui nota fiscal"). Recebido = valor faturado − contas a receber em aberto do serviço. `concluido_em` guarda só a DATA (AAAA-MM-DD): não passar por `new Date` (volta um dia).
- Ficha do cliente (Mais › Clientes › tocar no cliente; `GET /api/clientes/:id/ficha`): WhatsApp, ligar, totais (serviços feitos, faturado, a receber), próximos compromissos, serviços e orçamentos (abrem o registro), atalhos Novo serviço/orçamento/agenda e editar. "Tela do contato" foi interpretada como esta ficha. 54 testes.

## Orçamentos, calculadora e tela inicial (revisão)
- Tela inicial: cartão "Em atendimento agora" (serviços em andamento: título, cliente, código, gasto até agora; toca e abre o atendimento) e, na agenda de hoje, o compromisso marcado "Em atendimento". `GET /api/inicio` devolve `atendimentos` (no lugar de `servicos_andamento`).
- Orçamento novo começa SEM linha vazia: "Serviço avulso" (a pessoa escreve nome e valor) ou "Do meu catálogo"; exige pelo menos um serviço.
- Tela de Orçamentos: explicação do que é, passos, 4 cartões (aguardando resposta, aprovados no mês, taxa de aprovação, rascunhos), filtros com contagem, cartões com cliente, validade ("vence em N dias") e faixa de cor por situação.
- Calculadora: introdução em 3 passos, "Outros custos" agora é uma lista (descrição + valor, "Apontar outro custo"; a soma entra na conta) e barra "de que é feito o preço" (hora, materiais, deslocamento, outros, imposto, sobra). Os outros custos não são guardados no orçamento, só a soma (`custo_centavos`).

## Lançar falando (como no 4Trucker)
- Atalho "Lançar falando" na tela inicial e botão do microfone dentro de "Lançar custo" (atendimento). `public/voz.js` (tela) + `public/voz-parser.js` (função pura, testada em `test/voz.test.js`). Toque no microfone ou digite: "gastei 85 de tinta no pix ontem" → entende tipo (entrada/saída), valor (números por extenso, "85 reais e 50", "10 mil"), categoria, forma e dia, mostra "Entendi assim. Confira:" e só registra quando a pessoa toca em registrar (abre o formulário já preenchido).
- O reconhecimento da fala é do navegador (Web Speech API, pt-BR; no Android, serviço do Google): o app recebe só o TEXTO, nunca o áudio. Sem microfone no navegador, vale a caixa de texto. `_headers`: Permissions-Policy agora `microphone=(self)` (antes bloqueava).
- Falta: lançar falando conta a pagar/receber, marcar na agenda por voz, e avisar na política de privacidade (ainda não existe página dela neste app). 56 testes.
- Falar "no serviço que estou executando" (palavras serviço/atendimento/obra/executando/nesse…) em saída com atendimento em andamento: a confirmação já vem em "Onde lançar: Custo do serviço: X" (escolha entre os atendimentos ou "Só no caixa"); ao registrar abre o "Lançar custo" daquele serviço já preenchido e depois volta para o atendimento. Sem essas palavras o padrão é o caixa. Frase longa vira só a categoria na descrição.

## Orçamento: seletor de serviço e formas de pagamento (migração 009)
- "O que será feito" é uma lista: serviços do catálogo + "Serviço não cadastrado" (abre uma linha para nome e valor); cada escolha vira uma linha. O título do orçamento sai do 1º serviço (+ N); ao editar mantém o título. CUIDADO: não refazer as opções do `<select>` no evento `input` do formulário (o evento dispara antes do `change` e a escolha se perde).
- Pagamento: em Mais › Ajustes › "Como você recebe" a pessoa marca as formas que aceita (`parametros.formas_pagamento`, csv) e o parcelamento máximo no cartão (`parcelas_max`; `PUT /api/parametros/pagamento`). No orçamento aparecem como botões e uma condição (à vista, 50/50, 50% + 30 dias, cartão em até Nx, a combinar); o texto final vai em `condicoes` ("Pagamento: Pix, Dinheiro. 50% na aprovação e 50% na entrega."). Orçamento antigo mantém o texto ("Manter o texto atual"). Observação ficou recolhida ("+ Observação"). 58 testes.
- CSS: `.lista` usa `minmax(0,1fr)` e `main > * { min-width: 0 }` (sem isso um título longo alargava a página no celular).

## Formulários mais curtos + margem editável
- Marcar serviço (agenda): seletor do catálogo (`#g-pick`) com "＋ Serviço não cadastrado" (mostra o campo do nome); Data|Horário e Duração|Valor lado a lado; Local e observações recolhidos. Edição e agendamento vindo de orçamento continuam com o campo do nome.
- Calculadora: "Margem de lucro (%)" editável (`#k-mg`, padrão = ajuste do negócio, vale só para o cálculo; imposto + margem precisa ficar abaixo de 100 %).

## Descobrir o valor da minha hora (`public/hora.js`)
- Folha com 4 perguntas (ganho limpo, custos fixos/mês, dias/semana e horas/dia, % do tempo que vira serviço cobrado; padrão 5 dias × 8 h × 70 %). `horaDeTrabalho` em `dinheiro.js`: horas cobradas = dias×horas×52/12×%; hora = (ganho + custos) ÷ horas. Salva em `ganho_mensal_centavos` (= ganho + custos) e `horas_mes` pelo `PUT /parametros` (imposto e margem mantidos), então a calculadora de preço usa o novo valor sozinha. Orçamentos já criados NÃO mudam de preço.
- Entradas: cartão "Sua hora vale" na calculadora (Descobrir/Recalcular), cartão "Sua hora vale" no início (toque), botão em Mais › Ajustes. Teste: `test/dinheiro.test.js` + navegador 390/1366 px.
- Valor da hora, ajustes: a folha aceita valores POR MÊS ou POR DIA de trabalho (dia × dias/semana × 52/12). "Prefiro partir de um serviço que fiz" (`horaDoServicoForm`, `horaDoServico` em `dinheiro.js`): hora líquida = (valor − imposto − custos) ÷ horas; "Usar como a minha hora" grava ganho = hora × horas_mes (mantém as horas já definidas; 120 se vazio). Também no detalhe do serviço concluído ("Quanto rendeu a minha hora?", já com valor e custos reais; as horas o usuário informa, não são guardadas). Gotcha repetido: `replaceChildren(null)` escreve "null" (a prévia mostrava isso).

## Tela do atendimento (detalhe do serviço agendado/em andamento; migração 010 `servicos.iniciado_em`)
- Layout novo: cartão com situação, título, cliente e relógio "Iniciado há X h Y min · desde as HH:MM" (atualiza a cada 30 s; `iniciado_em` é gravado em `iniciar`; serviços iniciados antes da migração mostram só "Em atendimento"); cartão Combinado | Gastos | Sobra até agora (gastos = pagos reais + previstos ainda não pagos); botão grande "+ Lançar gasto" e botão laranja de microfone (abre "Falar o gasto" e já cai no formulário de custo deste serviço preenchido); gastos, anotações, "Concluir serviço" em destaque e "Mais opções" recolhido (marcar na agenda, editar, cancelar). Serviço concluído/cancelado mantém o layout antigo. CSS `.at-*`.
- Serviço CONCLUÍDO/CANCELADO (mesma tela, estilo `.at-*`): cartão com situação e data, "Lucro real" em destaque (verde/vermelho, margem e previsto), Faturado | Custos | Imposto, botões "Emitir comprovante" e "Quanto rendeu a minha hora?", "Quanto deixou de ganhar" recolhido, gastos, contas e anotações. Cancelado: faixa vermelha com o motivo e Combinado | Custos previstos. A visão de cancelado só foi conferida pelo código, não no navegador.

## Financeiro: contas, extrato e contador (migração 011)
- Abas: Resumo | Contas | Extrato (antigo Caixa; saldo continua no Resumo) | Contador (antigo Relatório). Contas redesenhadas (`.ct-*`): A receber/A pagar, 3 cartões, grupos Atrasadas/7 dias/Mais para frente, ícones novos (`down`, `up`, `alert`, `okc`), botão de cobrar por WhatsApp na linha. "Entrou/Saiu no mês" vêm do caixa inteiro (não só das contas).
- Contador: `parametros.contador_nome/email/whatsapp` (`PUT /parametros/contador`). "Enviar resumo + planilha" usa Web Share com o CSV (celular); WhatsApp e e-mail levam só o texto do resumo (sem anexo; o app não envia e-mail sozinho). Sem provedor de e-mail ainda.
- Comparativo de mercado e lacunas, em ordem de prioridade: `docs/COMPARATIVO.md`.

## Como receber, MEI e avaliação (migração 012 `recebimento`; `src/recebimento.js`, `public/recebimento.js`, `public/pix.js`, `public/mei.js`)
- Aba Mais › "Como receber": Pix (tipo+chave, nome ≤25 e cidade ≤15 obrigatórios com chave), conta bancária, link de pagamento (https), instruções, "Sou MEI" (+ data de abertura se abriu no ano), link de avaliação do Google. `GET/PUT /api/recebimento`; `eu.recebimento` traz tudo para a tela.
- O cliente vê "Como pagar" na página pública do orçamento (só se status enviado/aprovado e houver dados; NÃO expõe MEI nem link de avaliação): Pix copia-e-cola JÁ COM O VALOR TOTAL (BR Code estático, CRC16 testado com o vetor 123456789 = 29B1), copiar chave, dados bancários, link, instruções. A cobrança por WhatsApp (Contas) também leva o Pix copia-e-cola com o valor da parcela. Não confirma pagamento sozinho (sem gateway): a baixa continua manual.
- MEI (`GET /api/mei`): faturado do ano = entradas do caixa (regime de caixa, estornos descontados) ÷ limite R$ 81.000 (proporcional R$ 6.750 × meses no ano de abertura). Níveis: ok, atenção ≥ 80 %, excedeu, crítico > 120 %. Projeção do ano e lembrete do DAS (dia 20, sem valor). Cartão no Resumo do financeiro e no início. CONFERIR limite e regras com o contador: mudam por lei.
- "Pedir avaliação ao cliente" no serviço concluído (WhatsApp com o link).

## Pedidos manuais, serviços recorrentes e fotos do serviço (migração 013 `recorrencia`)
- Pedido recebido por WhatsApp: o app NÃO lê mensagens (exigiria API do WhatsApp Business). O prestador usa "Registrar pedido do WhatsApp" (Minha página › Pedidos; `POST /api/pedidos`, status 'visto'); o cliente também pede pelo formulário da página pública.
- Recorrência (`agenda_eventos.grupo_id`): ao marcar serviço, "Repetir" semanal/quinzenal/mensal, 2–12 vezes; conflito de horário em qualquer data = 409 (salvo `ignorar_conflito`); mensal com valor pode criar conta a receber parcelada (`/contas`). "Cancelar este e os próximos da série" = `POST /api/agenda/:id/serie` (motivo obrigatório; só 'agendado'). A agenda lista no máx. 62 dias por consulta.
- Fotos do serviço (`imagens.servico_id/momento/copia_id`; `rotasFotosServico` em `src/imagens.js`): antes/durante/depois, até 40 por serviço, PRIVADAS (Cache-Control private). "Mostrar na minha página" COPIA a foto (uso 'pagina') para o rascunho da galeria (máx. 12 itens; exige página criada) — só aparece ao público depois de publicar a página.
- Testes: 69 automáticos; navegador local (390 e 1366 px): série mensal + contas, pedido manual, foto antes no atendimento, sem erros de console nem rolagem lateral. NÃO verificado na URL publicada (inacessível do sandbox).

## Nome e plano (decisão do responsável, 08/12/2026)
- Nome do app: **Prestize** (constante `NOME_APP` em `public/app.js`, manifesto, página de divulgação). A conferir: domínio e marca no INPI.
- Plano ÚNICO de R$ 99,90/mês (teste de 7 dias grátis na página de divulgação). AINDA NÃO existe cobrança, gateway nem bloqueio por assinatura no app: só o texto na página.
- Logo (08/12/2026): o responsável escolheu a "Opção 1" (P com seta de crescimento, laranja e verde-menta sobre verde-escuro). Só havia uma imagem pequena (200 px), então o SVG em `public/icons/icon.svg` é uma RECRIAÇÃO aproximada; PNGs 192/512/maskable gerados dele; a marca da tela usa o mesmo SVG (`.marca`). Pedir o arquivo vetorial original ao designer/gerador e trocar.
