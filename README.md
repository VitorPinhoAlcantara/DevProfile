# DevProfile

Portfólio de Vitor Pinho Alcantara: site público no estilo cliente de API, API própria documentada, painel admin e currículo em PDF gerado a partir dos mesmos dados.

## Estrutura

```text
apps/
  api/        NestJS — API pública em /api (e, nas próximas fases, admin e geração do CV)
  web/        Next.js — site público e painel admin
packages/
  shared/     Schemas Zod compartilhados entre api e web
infra/caddy/  Roteador interno: /api/* → api, resto → web
docs/research/  Pesquisas que embasam decisões do projeto
```

## Desenvolvimento

Requisitos: Node 24 e pnpm (via `corepack enable pnpm`).

```bash
pnpm install
docker compose -f compose.dev.yaml up -d   # Postgres local em 127.0.0.1:5433
cp apps/api/.env.example apps/api/.env
pnpm --filter @devprofile/api db:migrate   # aplica as migrations
pnpm --filter @devprofile/api db:seed      # carrega o conteúdo inicial (só se o banco estiver vazio)
pnpm dev                                   # api em :3001, web em :3000
```

Outros comandos: `pnpm build`, `pnpm test`, `pnpm test:e2e` (sobe um Postgres descartável via Testcontainers), `pnpm typecheck`, `pnpm lint`, `pnpm format`.

Com `pnpm dev`, o site fica em http://localhost:3000 (inglês em `/en`) e a documentação interativa da API em http://localhost:3000/api/docs (o Next repassa `/api/*` para a api só em desenvolvimento; em produção quem faz isso é o Caddy).

O conteúdo inicial está em `apps/api/prisma/seed-data.ts`, validado pelos schemas de `packages/shared`. Depois da primeira carga, o painel admin passa a ser a fonte da verdade; `SEED_FORCE=1` sobrescreve o banco com o seed.

## Produção (homelab)

```bash
cp .env.example .env   # ajuste a senha do Postgres
docker compose up -d --build
```

O serviço `migrate` roda antes da api a cada deploy: aplica as migrations e, com o banco vazio, carrega o seed.

### CI/CD

Pull requests só rodam as verificações. Um push na `main` roda as verificações e, se passarem, publica as imagens. O workflow fica em `.github/workflows/ci.yml` e roda nas máquinas do GitHub. Ele nunca acessa o homelab: o repositório é público, e um runner no homelab exporia a máquina a código de pull requests de terceiros.

1. **Verificações:** typecheck, lint, formatação, testes unitários, testes e2e (Postgres via Testcontainers) e build.
2. **Imagens:** `ghcr.io/vitorpinhoalcantara/devprofile-{api,migrate,web}`, com as tags `main` e o hash do commit.
3. **Deploy:** no homelab, o timer `devprofile-deploy` roda `scripts/deploy.sh` a cada 5 minutos. O script:
   - baixa as imagens `main` e, quando as três estão no mesmo commit novo, sobe essa versão;
   - se ela não ficar saudável, volta para a anterior;
   - grava o commit em produção em `DEVPROFILE_VERSION`, no `.env`;
   - informa o resultado ao LabKeeper (checagem **Deploy DevProfile**).

Para voltar a um commit específico, rode `scripts/deploy.sh <hash do commit>`. Uma migração que já rodou não é desfeita.

Para instalar o timer (uma vez):

```bash
ln -sf ~/Code/production/DevProfile/infra/systemd/devprofile-deploy.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now devprofile-deploy.timer
```

As imagens no GHCR precisam ser **públicas**, já que o homelab baixa sem login. Elas não contêm segredos: o `.env` fica fora pelo `.dockerignore`.

### Painel admin

O painel fica em `/admin`. Não existe cadastro público: o usuário é criado (ou tem a senha redefinida) pelo terminal, o que também encerra as sessões abertas:

```bash
docker compose run --rm -it migrate tsx scripts/create-admin.ts
```

Em desenvolvimento: `pnpm --filter @devprofile/api admin:create`. Depois do primeiro login, ative o 2FA em **Conta**.

O `.env` precisa de `APP_SECRET` (criptografa os segredos do 2FA; não troque depois) e `REVALIDATE_TOKEN` (a api avisa o site para atualizar após salvar). Gere cada um com `openssl rand -base64 48`. Faça backup do volume `uploads` junto com o banco.

O Caddy escuta na porta **7635**, a mesma do site antigo, para onde o túnel Cloudflare Zero Trust já aponta. O HTTPS fica a cargo do Cloudflare; dentro do homelab o tráfego é HTTP simples. Só o Caddy expõe porta no host — api, web e Postgres ficam na rede interna do Docker.

### Backup

Todo dia às 03:30, `~/Code/production/homelab-backup` roda `scripts/backup-dump.sh`. O backup inclui o banco, as imagens enviadas (volume `uploads`) e o `.env`. A cópia local fica em `~/backups/DevProfile` e uma cópia criptografada vai para o Google Drive, em `projects/DevProfile/backups`. O passo a passo de restauração está no README do `homelab-backup`.

### Monitoramento

O LabKeeper (painel em http://192.168.15.3, só na rede local) verifica o site e recebe o resultado de cada deploy. O Gatus, que fazia isso antes, está parado; as verificações dele foram recriadas no LabKeeper, e as originais ficam em `~/Code/production/gatus/config/devprofile.yaml`.

### Métricas de visita (Umami)

O Umami é um projeto separado, em `~/Code/production/umami`, compartilhado com os outros sites do homelab. O painel fica em `http://<host>:20000`, só na rede local. Publicamente, o Caddy do portfólio expõe só o script (`/m/p.js` → `/script.js`) e o envio dos dados (`/m/e` → `/api/send`), repassados ao Umami pela máquina (`UMAMI_UPSTREAM`, padrão `host.docker.internal:20000`). Se o Umami estiver fora do ar, só a contagem para; o site continua no ar.

O script só é carregado quando `UMAMI_WEBSITE_ID` está no `.env`.

Eventos registrados:

- `cv-download` (`lang`, `place`);
- `contact-click` (`kind`, `place`);
- `project-link` (`project`, `kind`);
- `contact-form-sent`.

## MCP

A api tem um servidor MCP em `/api/mcp` para ler e editar o conteúdo, ver e desfazer o histórico e listar imagens. O envio de imagem é um POST multipart em `/api/mcp/media`, no campo `file`. Cada edição é publicada na hora.

Ele fica desligado até `MCP_TOKEN` ter pelo menos 32 caracteres (gere com `openssl rand -hex 32`). Esse token só vale na rede local: o que chega pelo túnel do Cloudflare, por um domínio ou de um IP público recebe 404, exceto pelo acesso externo descrito abaixo. Para revogar o acesso, troque o token e recrie o container da api.

O `.mcp.json` já aponta para produção (`devprofile`, que lê o token de `DEVPROFILE_MCP_TOKEN`) e para o ambiente de dev (`devprofile-dev`, sem token).

### Acesso externo

Serve para usar o MCP como conector personalizado no Claude. O endereço é `https://<MCP_PUBLIC_HOST>/api/mcp`, em um subdomínio só para isso. O login é feito pelo Cloudflare Access, e a api confere de novo a assinatura, a aplicação e o email. Por fora só dá para ler e criar ou editar rascunhos de currículo por vaga: publicar no site, desfazer e enviar imagens continuam restritos à rede local.

1. No Zero Trust, crie uma aplicação self-hosted para o subdomínio inteiro, com uma política Allow só para o seu email, ligue Managed OAuth em Advanced settings e libere só o redirect `https://claude.ai/api/mcp/auth_callback`.
2. No `.env`, preencha `MCP_PUBLIC_HOST` (sem `https://`), `MCP_ACCESS_ISSUER` (`https://<time>.cloudflareaccess.com`), `MCP_ACCESS_AUD` (Application Audience Tag) e `MCP_ACCESS_EMAIL`. Atualize o checkout de produção (`git pull`: o `deploy.sh` troca só as imagens, sem mexer no `compose.yaml` nem no Caddyfile) e recrie os containers da api e do Caddy.
3. Só então adicione o subdomínio ao túnel, apontando para a porta do Caddy.

Sem as três variáveis `MCP_ACCESS_*`, o acesso externo fica desligado. Para cortar o acesso, remova a política ou esvazie uma delas e recrie a api.

Em desenvolvimento, `DEV_OPEN_ADMIN=1` abre o admin e o MCP sem senha e recusa pedidos de fora da rede local. A variável é ignorada com `NODE_ENV=production`. `HOST` define o IP em que a api escuta.
