/**
 * Teste automatizado de auditoria de infraestrutura e deployment nativo Coolify / Docker Compose (DEVOPS-01):
 * - Auditoria do docker-compose.yml: topologia de microserviços, isolamento de rede e profiles legados
 * - Validação da arquitetura NestJS backend: montagem de volume media, healthcheck e injeção de envs
 * - Validação do frontend Next.js web: dependências estritas de health, rewrites e healthcheck
 * - Validação do banco Postgres 16: inicialização de migrations e pg_isready
 * - Auditoria de Traefik / Coolify: roteamento reverso de HTTP/WS e cabeçalhos defensivos
 * - Auditoria de Hardening nos Dockerfiles: execução estrita como usuário non-root (node)
 * - Higiene de segredos (.env.example) e regras do .gitignore
 * - Validação de documentação de deploy (COOLIFY.md)
 */
import * as assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

async function runInfraTests() {
  console.log('[Test DEVOPS-01] Iniciando auditoria de infraestrutura e Docker Compose para Coolify...');

  const rootDir = resolve(process.cwd());
  const composePath = join(rootDir, 'docker-compose.yml');
  const envExamplePath = join(rootDir, '.env.example');
  const gitignorePath = join(rootDir, '.gitignore');
  const coolifyMdPath = join(rootDir, 'COOLIFY.md');
  const rootDockerfilePath = join(rootDir, 'Dockerfile');
  const backendDockerfilePath = join(rootDir, 'apps', 'backend', 'Dockerfile');

  // 1. Auditoria do docker-compose.yml
  console.log('[Test DEVOPS-01] 1. Validando topologia e serviços no docker-compose.yml...');
  assert.ok(existsSync(composePath), 'docker-compose.yml deve existir na raiz');
  const composeContent = readFileSync(composePath, 'utf8');

  // Checagem de serviços essenciais ativos (topologia consolidada)
  const requiredServices = ['db:', 'backend:', 'web:'];
  for (const srv of requiredServices) {
    assert.ok(composeContent.includes(srv), `docker-compose.yml deve conter o serviço ${srv}`);
  }
  assert.ok(
    !/^name:\s*notivotombe\b/m.test(composeContent),
    'docker-compose.yml não deve fixar name: notivotombe no topo para não colidir com COMPOSE_PROJECT_NAME do Coolify',
  );

  // Serviços legados devem estar removidos da topologia
  assert.ok(
    !composeContent.includes('realtime:'),
    'Serviço realtime legado deve estar removido do docker-compose.yml',
  );
  assert.ok(
    !composeContent.includes('expirer:'),
    'Serviço expirer legado deve estar removido do docker-compose.yml',
  );

  // 2. Auditoria do serviço backend (NestJS)
  console.log('[Test DEVOPS-01] 2. Validando conformidade do serviço backend (NestJS)...');
  assert.ok(
    composeContent.includes('./apps/backend'),
    'Serviço backend deve apontar contexto de build para ./apps/backend',
  );
  assert.ok(
    composeContent.includes('media:/data/media'),
    'Serviço backend deve montar o volume persistente media',
  );
  assert.ok(
    composeContent.includes('AUTH_SECRET: ${AUTH_SECRET:?defina AUTH_SECRET no .env}'),
    'Serviço backend deve requerer AUTH_SECRET',
  );
  assert.ok(
    composeContent.includes('MEDIA_DIR: ${MEDIA_DIR:-/data/media}'),
    'Serviço backend deve injetar MEDIA_DIR',
  );
  assert.ok(
    composeContent.includes('http://127.0.0.1:3001/api/health'),
    'Healthcheck do backend deve verificar /api/health na porta 3001',
  );

  // 3. Auditoria do serviço web (Next.js)
  console.log('[Test DEVOPS-01] 3. Validando dependências e configuração do serviço web (Next.js)...');
  assert.ok(
    /web:[\s\S]*?depends_on:[\s\S]*?backend:[\s\S]*?condition:\s*service_healthy/.test(composeContent),
    'Serviço web deve depender de backend com condition: service_healthy',
  );
  assert.ok(
    /web:[\s\S]*?depends_on:[\s\S]*?db:[\s\S]*?condition:\s*service_healthy/.test(composeContent),
    'Serviço web deve depender de db com condition: service_healthy',
  );
  assert.ok(
    composeContent.includes('INTERNAL_API_URL: http://${COOLIFY_RESOURCE_UUID:-notivotombe}-backend:3001'),
    'Serviço web deve fixar INTERNAL_API_URL com alias isolado por COOLIFY_RESOURCE_UUID',
  );
  assert.ok(
    composeContent.includes('BACKEND_URL: http://${COOLIFY_RESOURCE_UUID:-notivotombe}-backend:3001'),
    'Serviço web deve fixar BACKEND_URL com alias isolado por COOLIFY_RESOURCE_UUID',
  );
  assert.ok(
    !composeContent.includes('notivotombe-net'),
    'docker-compose.yml não deve declarar nem referenciar a rede customizada notivotombe-net',
  );
  assert.ok(
    composeContent.includes('${COOLIFY_RESOURCE_UUID:-notivotombe}-db') &&
      composeContent.includes('${COOLIFY_RESOURCE_UUID:-notivotombe}-backend'),
    'docker-compose.yml deve declarar aliases isolados por COOLIFY_RESOURCE_UUID para db e backend',
  );
  const isolatedDbUrlMatches =
    composeContent.match(
      /DATABASE_URL:\s*\$\{DATABASE_URL:-postgres:\/\/\$\{POSTGRES_USER:-notivotombe\}:\$\{POSTGRES_PASSWORD\}@\$\{COOLIFY_RESOURCE_UUID:-notivotombe\}-db:5432\/\$\{POSTGRES_DB:-notivotombe\}\}/g,
    ) || [];
  assert.strictEqual(
    isolatedDbUrlMatches.length,
    2,
    'backend e web devem usar @${COOLIFY_RESOURCE_UUID:-notivotombe}-db:5432/ no fallback de DATABASE_URL',
  );
  assert.ok(
    /web:[\s\S]*?PORT:\s*"3000"/.test(composeContent),
    'Serviço web deve fixar PORT: "3000"',
  );
  assert.ok(
    /web:[\s\S]*?HOSTNAME:\s*"0\.0\.0\.0"/.test(composeContent),
    'Serviço web deve fixar HOSTNAME: "0.0.0.0"',
  );

  // 4. Auditoria do banco de dados (db)
  console.log('[Test DEVOPS-01] 4. Validando banco de dados PostgreSQL 16...');
  assert.ok(
    composeContent.includes('postgres:16-alpine'),
    'Serviço db deve utilizar a imagem postgres:16-alpine',
  );
  assert.ok(
    composeContent.includes('./migrations:/docker-entrypoint-initdb.d:ro'),
    'Serviço db deve montar migrations para inicialização automática',
  );
  assert.ok(
    composeContent.includes('pg_isready'),
    'Serviço db deve possuir healthcheck com pg_isready',
  );

  // 5. Auditoria de Traefik / Coolify e Headers Defensivos
  console.log('[Test DEVOPS-01] 5. Validando labels Traefik para Coolify e cabeçalhos de segurança...');
  assert.ok(
    composeContent.includes('traefik.enable=true'),
    'Compose deve habilitar labels do Traefik para deploy no Coolify',
  );
  const dockerNetworkMatches = composeContent.match(/traefik\.docker\.network=\$\{COOLIFY_NETWORK:-coolify\}/g) || [];
  assert.strictEqual(
    dockerNetworkMatches.length,
    2,
    'backend e web devem declarar traefik.docker.network=${COOLIFY_NETWORK:-coolify}',
  );
  assert.ok(
    composeContent.includes('traefik.http.routers.${COOLIFY_RESOURCE_UUID:-notivotombe}-backend.rule='),
    'Traefik deve conter router HTTPS parametrizado por COOLIFY_RESOURCE_UUID para o backend',
  );
  assert.ok(
    composeContent.includes('traefik.http.routers.${COOLIFY_RESOURCE_UUID:-notivotombe}-backend-http.rule='),
    'Traefik deve conter router HTTP parametrizado por COOLIFY_RESOURCE_UUID para o backend',
  );
  assert.ok(
    composeContent.includes('PathPrefix(`/api`)') && !composeContent.includes('PathPrefix(`/socket.io`)'),
    'Router do backend no Traefik deve interceptar /api e não expor /socket.io',
  );
  assert.ok(
    composeContent.includes('traefik.http.routers.${COOLIFY_RESOURCE_UUID:-notivotombe}-backend.priority=100'),
    'Router do backend deve ter prioridade alta (100) sobre o frontend',
  );
  assert.ok(
    composeContent.includes('traefik.http.routers.${COOLIFY_RESOURCE_UUID:-notivotombe}-web.rule='),
    'Traefik deve conter router HTTPS parametrizado por COOLIFY_RESOURCE_UUID para o serviço web',
  );
  assert.ok(
    composeContent.includes('traefik.http.routers.${COOLIFY_RESOURCE_UUID:-notivotombe}-web-http.rule='),
    'Traefik deve conter router HTTP parametrizado por COOLIFY_RESOURCE_UUID para o serviço web',
  );
  assert.ok(
    !composeContent.includes('entrypoints=http,https'),
    'Traefik deve separar routers HTTP e HTTPS (sem entrypoints=http,https combinado com tls=true)',
  );
  assert.ok(
    composeContent.includes('redirectscheme.scheme=https') &&
      composeContent.includes('redirectscheme.permanent=true'),
    'Routers HTTP devem redirecionar permanentemente para HTTPS via redirectscheme',
  );
  assert.ok(
    composeContent.includes(
      'traefik.http.routers.${COOLIFY_RESOURCE_UUID:-notivotombe}-backend-http.middlewares=${COOLIFY_RESOURCE_UUID:-notivotombe}-backend-redirect-https',
    ) &&
      composeContent.includes(
        'traefik.http.middlewares.${COOLIFY_RESOURCE_UUID:-notivotombe}-backend-redirect-https.redirectscheme.scheme=https',
      ) &&
      composeContent.includes(
        'traefik.http.routers.${COOLIFY_RESOURCE_UUID:-notivotombe}-web-http.middlewares=${COOLIFY_RESOURCE_UUID:-notivotombe}-web-redirect-https',
      ) &&
      composeContent.includes(
        'traefik.http.middlewares.${COOLIFY_RESOURCE_UUID:-notivotombe}-web-redirect-https.redirectscheme.scheme=https',
      ),
    'Middleware redirect-https deve ser isolado por container (backend-redirect-https e web-redirect-https)',
  );
  assert.ok(
    composeContent.includes('Host(`${DOMAIN:-localhost}`)'),
    'Regras Host do Traefik devem usar Host(`${DOMAIN:-localhost}`)',
  );
  assert.ok(
    !composeContent.includes('${DOMAIN:-${'),
    'docker-compose.yml não deve conter expansão aninhada de variáveis (${DOMAIN:-${...}})',
  );
  assert.ok(
    composeContent.includes(
      'traefik.http.services.${COOLIFY_RESOURCE_UUID:-notivotombe}-backend.loadbalancer.server.port=3001',
    ) &&
      composeContent.includes(
        'traefik.http.routers.${COOLIFY_RESOURCE_UUID:-notivotombe}-backend-http.service=${COOLIFY_RESOURCE_UUID:-notivotombe}-backend',
      ) &&
      composeContent.includes(
        'traefik.http.routers.${COOLIFY_RESOURCE_UUID:-notivotombe}-backend.service=${COOLIFY_RESOURCE_UUID:-notivotombe}-backend',
      ),
    'Routers e service do backend devem ser explicitamente vinculados via COOLIFY_RESOURCE_UUID na porta 3001',
  );
  assert.ok(
    composeContent.includes(
      'traefik.http.services.${COOLIFY_RESOURCE_UUID:-notivotombe}-web.loadbalancer.server.port=3000',
    ) &&
      composeContent.includes(
        'traefik.http.routers.${COOLIFY_RESOURCE_UUID:-notivotombe}-web-http.service=${COOLIFY_RESOURCE_UUID:-notivotombe}-web',
      ) &&
      composeContent.includes(
        'traefik.http.routers.${COOLIFY_RESOURCE_UUID:-notivotombe}-web.service=${COOLIFY_RESOURCE_UUID:-notivotombe}-web',
      ),
    'Routers e service do web devem ser explicitamente vinculados via COOLIFY_RESOURCE_UUID na porta 3000',
  );
  assert.ok(
    !composeContent.includes('${COMPOSE_PROJECT_NAME:-notivotombe}-'),
    'Labels Traefik não devem depender de COMPOSE_PROJECT_NAME (devem usar COOLIFY_RESOURCE_UUID)',
  );
  assert.ok(
    composeContent.includes('"3001"') && composeContent.includes('"3000"'),
    'docker-compose.yml deve expor as portas "3001" (backend) e "3000" (web)',
  );
  assert.ok(
    composeContent.includes('COMPOSE_PROJECT_NAME: ${COMPOSE_PROJECT_NAME:-notivotombe}') &&
      composeContent.includes('COOLIFY_RESOURCE_UUID: ${COOLIFY_RESOURCE_UUID:-notivotombe}'),
    'docker-compose.yml deve declarar COMPOSE_PROJECT_NAME e COOLIFY_RESOURCE_UUID no environment dos serviços',
  );
  assert.ok(
    composeContent.includes('DOMAIN: ${DOMAIN:-localhost}'),
    'docker-compose.yml deve declarar DOMAIN: ${DOMAIN:-localhost} no environment dos serviços',
  );

  const securityHeaderDirectives = [
    'Server=',
    'X-Content-Type-Options=nosniff',
    'X-Frame-Options=DENY',
    'Referrer-Policy=no-referrer',
  ];
  for (const directive of securityHeaderDirectives) {
    assert.ok(
      composeContent.includes(directive),
      `Traefik deve configurar cabeçalho de segurança: ${directive}`,
    );
  }

  // Checagem de volumes obrigatórios
  const requiredVolumes = ['pgdata:', 'media:'];
  for (const vol of requiredVolumes) {
    assert.ok(
      composeContent.includes(vol),
      `docker-compose.yml deve declarar o volume ${vol}`,
    );
  }

  // 6. Auditoria de Hardening nos Dockerfiles
  console.log('[Test DEVOPS-01] 6. Validando execução não-root (node) nos Dockerfiles...');
  assert.ok(existsSync(rootDockerfilePath), 'Dockerfile raiz deve existir');
  assert.ok(existsSync(backendDockerfilePath), 'apps/backend/Dockerfile deve existir');

  const rootDocker = readFileSync(rootDockerfilePath, 'utf8');
  const backendDocker = readFileSync(backendDockerfilePath, 'utf8');

  assert.ok(
    /USER\s+node/.test(rootDocker),
    'Dockerfile raiz (web) deve configurar USER node no estágio final de execução',
  );
  assert.ok(
    /ENV\s+NODE_ENV=production[\s\S]*?RUN\s+npm\s+--workspace=apps\/web\s+run\s+build/.test(rootDocker),
    'Dockerfile raiz (builder) deve fixar ENV NODE_ENV=production antes do build do Next.js',
  );
  assert.ok(
    /chown.*node:node/.test(rootDocker),
    'Dockerfile raiz (web) deve ajustar permissões de diretórios para o usuário node',
  );
  assert.ok(
    /USER\s+node/.test(backendDocker),
    'backend/Dockerfile deve configurar USER node no estágio final de execução',
  );
  assert.ok(
    /chown.*node:node/.test(backendDocker),
    'backend/Dockerfile deve ajustar permissões de diretórios para o usuário node',
  );
  assert.ok(
    !/ARG\s+INTERNAL_API_URL|ENV\s+INTERNAL_API_URL/.test(rootDocker),
    'Dockerfile raiz não deve congelar INTERNAL_API_URL em build-time',
  );

  // 6.1 Auditoria de proxy /api/* em runtime no Next.js
  console.log('[Test DEVOPS-01] 6.1. Validando proxy /api/* em runtime no apps/web...');
  const nextConfigPath = join(rootDir, 'apps', 'web', 'next.config.mjs');
  const apiProxyRoutePath = join(rootDir, 'apps', 'web', 'app', 'api', '[...path]', 'route.ts');
  const healthRoutePath = join(rootDir, 'apps', 'web', 'app', 'api', 'health', 'route.ts');
  assert.ok(existsSync(nextConfigPath), 'apps/web/next.config.mjs deve existir');
  const nextConfigContent = readFileSync(nextConfigPath, 'utf8');
  assert.ok(
    !/rewrites\s*\(/.test(nextConfigContent) && !nextConfigContent.includes('/api/:path*'),
    'apps/web/next.config.mjs não deve definir rewrites() estáticos para /api/:path*',
  );
  assert.ok(existsSync(apiProxyRoutePath), 'apps/web/app/api/[...path]/route.ts deve existir');
  const apiProxyContent = readFileSync(apiProxyRoutePath, 'utf8');
  assert.ok(
    apiProxyContent.includes("dynamic = 'force-dynamic'") &&
      apiProxyContent.includes("runtime = 'nodejs'") &&
      apiProxyContent.includes('INTERNAL_API_URL') &&
      apiProxyContent.includes('BACKEND_URL') &&
      apiProxyContent.includes('getSetCookie'),
    'apps/web/app/api/[...path]/route.ts deve ser force-dynamic/nodejs, ler INTERNAL_API_URL/BACKEND_URL em runtime e preservar Set-Cookie via getSetCookie',
  );
  assert.ok(existsSync(healthRoutePath), 'apps/web/app/api/health/route.ts deve permanecer intacto');
  assert.ok(
    apiProxyContent.includes("upstream.headers.has('content-encoding')") &&
      !/HOP_BY_HOP_RESPONSE_HEADERS\s*=\s*new\s+Set\(\[[^\]]*'content-length'/.test(apiProxyContent),
    'apps/web/app/api/[...path]/route.ts deve preservar Content-Length em respostas sem content-encoding (streaming 206 de vídeo)',
  );

  // 6.2 Auditoria de player de vídeo inline no frontend
  console.log('[Test DEVOPS-01] 6.2. Validando player de vídeo inline em SacrificeTablePanel.tsx...');
  const sacrificePanelPath = join(rootDir, 'apps', 'web', 'components', 'moderation', 'SacrificeTablePanel.tsx');
  assert.ok(existsSync(sacrificePanelPath), 'SacrificeTablePanel.tsx deve existir');
  const sacrificePanelContent = readFileSync(sacrificePanelPath, 'utf8');
  assert.ok(
    sacrificePanelContent.includes('<video') &&
      sacrificePanelContent.includes('controls') &&
      sacrificePanelContent.includes('playsInline'),
    'SacrificeTablePanel.tsx deve renderizar <video> inline com controls e playsInline',
  );
  assert.ok(
    !sacrificePanelContent.includes('Reproduzir em Nova Aba') &&
      !sacrificePanelContent.includes('target="_blank"') &&
      !sacrificePanelContent.includes('Expandir Vídeo'),
    'SacrificeTablePanel.tsx não deve usar target="_blank" ("Reproduzir em Nova Aba") nem o botão "Expandir Vídeo"',
  );
  assert.ok(
    sacrificePanelContent.includes('createPortal') &&
      sacrificePanelContent.includes('document.body'),
    'SacrificeTablePanel.tsx deve renderizar o modal expandedMediaUrl via createPortal em document.body fora de .torn-dark-paper',
  );

  // 7. Auditoria de Segredos e .env.example
  console.log('[Test DEVOPS-01] 7. Validando higiene de segredos e variáveis no .env.example...');
  assert.ok(existsSync(envExamplePath), '.env.example deve existir');
  const envExample = readFileSync(envExamplePath, 'utf8');
  assert.ok(envExample.includes('POSTGRES_PASSWORD='), 'Deve listar POSTGRES_PASSWORD');
  assert.ok(envExample.includes('AUTH_SECRET='), 'Deve listar AUTH_SECRET');
  assert.ok(envExample.includes('MEDIA_DIR='), 'Deve listar MEDIA_DIR');
  assert.ok(envExample.includes('DOMAIN='), 'Deve listar DOMAIN');
  assert.ok(envExample.includes('INTERNAL_API_URL='), 'Deve listar INTERNAL_API_URL');
  assert.ok(envExample.includes('BACKEND_URL='), 'Deve listar BACKEND_URL');
  assert.ok(
    envExample.includes('PURGE_INTERVAL_MINUTES='),
    '.env.example deve documentar PURGE_INTERVAL_MINUTES',
  );
  assert.ok(
    envExample.includes('COOLIFY_NETWORK='),
    '.env.example deve documentar COOLIFY_NETWORK',
  );
  assert.ok(
    envExample.includes('COOLIFY_RESOURCE_UUID'),
    '.env.example deve documentar COOLIFY_RESOURCE_UUID',
  );
  assert.ok(
    envExample.includes('PORT_WEB=0') && envExample.includes('PORT_BACKEND=0'),
    '.env.example deve recomendar PORT_WEB=0 e PORT_BACKEND=0 no Coolify',
  );
  assert.ok(
    !envExample.includes('notivotombe-net'),
    '.env.example não deve mais referenciar notivotombe-net',
  );
  assert.ok(
    !envExample.includes('PURGE_CRON_INTERVAL'),
    'A variável descontinuada PURGE_CRON_INTERVAL não deve mais aparecer no .env.example',
  );

  // 8. Auditoria do .gitignore
  console.log('[Test DEVOPS-01] 8. Validando regras do .gitignore...');
  const gitignoreContent = readFileSync(gitignorePath, 'utf8');
  assert.ok(gitignoreContent.includes('.env'), '.gitignore deve ignorar .env');
  assert.ok(gitignoreContent.includes('/data/'), '.gitignore deve ignorar /data/');
  assert.ok(gitignoreContent.includes('pgdata/'), '.gitignore deve ignorar pgdata/');

  // 9. Auditoria do COOLIFY.md
  console.log('[Test DEVOPS-01] 9. Validando documentação de deploy COOLIFY.md...');
  assert.ok(existsSync(coolifyMdPath), 'Arquivo COOLIFY.md deve existir na raiz');
  const coolifyMd = readFileSync(coolifyMdPath, 'utf8');
  assert.ok(coolifyMd.includes('Coolify'), 'COOLIFY.md deve conter instruções para Coolify');
  assert.ok(coolifyMd.includes('docker-compose.yml'), 'COOLIFY.md deve referenciar o docker-compose.yml');
  assert.ok(coolifyMd.includes('AUTH_SECRET'), 'COOLIFY.md deve listar as variáveis requeridas');
  assert.ok(coolifyMd.includes('Traefik'), 'COOLIFY.md deve explicar o roteamento via Traefik');
  assert.ok(coolifyMd.includes('Runtime only'), 'COOLIFY.md deve orientar configurar NODE_ENV como Runtime only');
  assert.ok(coolifyMd.includes('NODE_ENV'), 'COOLIFY.md deve documentar o comportamento de NODE_ENV no build');
  assert.ok(
    coolifyMd.includes('Connect To Predefined Network'),
    'COOLIFY.md deve documentar Connect To Predefined Network',
  );
  assert.ok(
    coolifyMd.includes('traefik.docker.network'),
    'COOLIFY.md deve mencionar traefik.docker.network',
  );
  assert.ok(
    coolifyMd.includes('504 Gateway Timeout'),
    'COOLIFY.md deve documentar o troubleshooting de 504 Gateway Timeout',
  );
  assert.ok(
    coolifyMd.includes('COOLIFY_RESOURCE_UUID') &&
      coolifyMd.includes('Escape special characters in labels?') &&
      coolifyMd.includes('PORT_WEB=0') &&
      coolifyMd.includes('PORT_BACKEND=0'),
    'COOLIFY.md deve documentar COOLIFY_RESOURCE_UUID, Escape special characters in labels? e PORT_WEB=0/PORT_BACKEND=0',
  );
  assert.ok(
    coolifyMd.includes('Preview Deployments') &&
      coolifyMd.includes('Preview Environment Variables'),
    'COOLIFY.md deve documentar o override de COOLIFY_RESOURCE_UUID em Preview Deployments / Preview Environment Variables',
  );
  assert.ok(
    coolifyMd.includes('PURGE_INTERVAL_MINUTES'),
    'COOLIFY.md deve documentar PURGE_INTERVAL_MINUTES',
  );
  assert.ok(
    coolifyMd.includes('PURGE_CRON_INTERVAL'),
    'COOLIFY.md deve registrar a descontinuação de PURGE_CRON_INTERVAL',
  );
  assert.ok(
    composeContent.includes('PURGE_INTERVAL_MINUTES'),
    'docker-compose.yml deve repassar PURGE_INTERVAL_MINUTES ao backend',
  );
  assert.ok(
    envExample.includes('MAX_PHOTO_MB='),
    '.env.example deve documentar MAX_PHOTO_MB',
  );
  assert.ok(
    envExample.includes('MAX_VIDEO_MB='),
    '.env.example deve documentar MAX_VIDEO_MB',
  );
  assert.ok(
    coolifyMd.includes('MAX_PHOTO_MB'),
    'COOLIFY.md deve documentar MAX_PHOTO_MB',
  );
  assert.ok(
    coolifyMd.includes('MAX_VIDEO_MB'),
    'COOLIFY.md deve documentar MAX_VIDEO_MB',
  );
  assert.ok(
    composeContent.includes('MAX_PHOTO_MB'),
    'docker-compose.yml deve repassar MAX_PHOTO_MB ao backend',
  );
  assert.ok(
    composeContent.includes('MAX_VIDEO_MB'),
    'docker-compose.yml deve repassar MAX_VIDEO_MB ao backend',
  );

  // 9.1 Auditoria de .dockerignore
  console.log('[Test DEVOPS] 9.1. Validando arquivos .dockerignore...');
  const rootDockerignorePath = join(rootDir, '.dockerignore');
  const backendDockerignorePath = join(rootDir, 'apps', 'backend', '.dockerignore');
  assert.ok(existsSync(rootDockerignorePath), '.dockerignore raiz deve existir');
  assert.ok(existsSync(backendDockerignorePath), 'apps/backend/.dockerignore deve existir');
  const rootDockerignore = readFileSync(rootDockerignorePath, 'utf8');
  assert.ok(rootDockerignore.includes('node_modules'), '.dockerignore raiz deve ignorar node_modules');
  assert.ok(rootDockerignore.includes('.next'), '.dockerignore raiz deve ignorar .next');
  assert.ok(
    !existsSync(join(rootDir, 'apps', 'web', 'public', 'ffmpeg')),
    'apps/web/public/ffmpeg não deve existir (binários WASM do FFmpeg removidos)',
  );

  // 10. Auditoria de Segregação de Testes (REORG-02)
  console.log('[Test REORG-02] 10. Validando segregação entre scripts/ e tests/...');
  const testsDirPath = join(rootDir, 'tests');
  const scriptsDirPath = join(rootDir, 'scripts');
  assert.ok(existsSync(testsDirPath), 'Diretório tests/ deve existir na raiz');
  assert.ok(existsSync(scriptsDirPath), 'Diretório scripts/ deve existir na raiz');
  assert.ok(existsSync(join(scriptsDirPath, 'migrate.mjs')), 'scripts/migrate.mjs deve existir');
  assert.ok(!existsSync(join(scriptsDirPath, 'test-infra.mjs')), 'scripts/test-infra.mjs não deve existir em scripts/');
  assert.ok(existsSync(join(testsDirPath, 'test-infra.mjs')), 'tests/test-infra.mjs deve existir em tests/');

  // 11. Pin local do Node via .nvmrc
  console.log('[Test DEVOPS] 11. Validando .nvmrc alinhado ao Node 20 do CI e dos Dockerfiles...');
  const nvmrcPath = join(rootDir, '.nvmrc');
  const ciPath = join(rootDir, '.github', 'workflows', 'ci.yml');
  assert.ok(existsSync(nvmrcPath), '.nvmrc deve existir na raiz');
  const nvmrc = readFileSync(nvmrcPath, 'utf8').trim();
  assert.strictEqual(nvmrc, '20', '.nvmrc deve conter apenas a linha 20');
  const ci = readFileSync(ciPath, 'utf8');
  assert.match(
    ci,
    /node-version:\s*20\b/,
    'CI deve usar node-version 20, o mesmo major do .nvmrc',
  );
  assert.match(
    rootDocker,
    /FROM\s+node:20-alpine/,
    'Dockerfile raiz deve usar node:20-alpine, o mesmo major do .nvmrc',
  );
  assert.match(
    backendDocker,
    /FROM\s+node:20-alpine/,
    'Dockerfile do backend deve usar node:20-alpine, o mesmo major do .nvmrc',
  );

  console.log('✅ AUDITORIA DE INFRAESTRUTURA E DOCKER COMPOSE COOLIFY CONCLUÍDA COM 100% DE SUCESSO!');
}

runInfraTests().catch((err) => {
  console.error('[Test DEVOPS-01] Falha na auditoria de infraestrutura:', err);
  process.exit(1);
});
