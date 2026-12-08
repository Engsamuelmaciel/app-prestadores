# App para prestadores de serviço — contexto do projeto

Nome em aberto (usar `{{NOME_APP}}`; na tela, "App do Prestador" provisório, constante `NOME_APP` em `public/app.js`). Responder sempre em português do Brasil; o responsável (Samuel) não é programador e usa principalmente o celular: explicar em linguagem simples.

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
