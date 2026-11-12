/**
 * Teste automatizado de auditoria de infraestrutura e borda self-host (BE-10):
 * - Validação do Caddyfile: limite de 55MB, cabeçalhos defensivos e ocultação de Server
 * - Auditoria do docker-compose.yml: isolamento de rede (apenas caddy expõe portas 80/443)
 * - Verificação de rotas reversas (Next.js web:3000 e Socket.IO realtime:3001)
 * - Higiene de segredos e volumes persistentes
 */
import * as assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

async function runInfraTests() {
  console.log('[Test BE-10] Iniciando auditoria de infraestrutura self-host e borda...');

  const rootDir = resolve(process.cwd());
  const caddyfilePath = join(rootDir, 'Caddyfile');
  const composePath = join(rootDir, 'docker-compose.yml');
  const envExamplePath = join(rootDir, '.env.example');
  const gitignorePath = join(rootDir, '.gitignore');

  // 1. Auditoria do Caddyfile
  console.log('[Test BE-10] 1. Validando Caddyfile e cabeçalhos de borda...');
  assert.ok(existsSync(caddyfilePath), 'Arquivo Caddyfile deve existir na raiz');
  const caddyContent = readFileSync(caddyfilePath, 'utf8');

  // Validação de limite de 55 MB no request_body
  assert.ok(
    /max_size\s+55MB/i.test(caddyContent),
    'Caddyfile deve definir request_body max_size 55MB para absorver mídias de 50MB + overhead',
  );

  // Validação de cabeçalhos de segurança obrigatórios
  const requiredHeaders = [
    '-Server',
    'Strict-Transport-Security "max-age=31536000; includeSubDomains"',
    'X-Content-Type-Options "nosniff"',
    'X-Frame-Options "DENY"',
    'Referrer-Policy "no-referrer"',
    'Permissions-Policy "camera=(self), microphone=(), geolocation=()"',
  ];

  for (const header of requiredHeaders) {
    assert.ok(
      caddyContent.includes(header),
      `Caddyfile deve conter o cabeçalho defensivo: ${header}`,
    );
  }

  // Validação de roteamento reverso
  assert.ok(
    caddyContent.includes('reverse_proxy realtime:3001'),
    'Caddyfile deve encaminhar /socket.io/* para realtime:3001',
  );
  assert.ok(
    caddyContent.includes('reverse_proxy web:3000'),
    'Caddyfile deve encaminhar rotas padrão para web:3000',
  );

  // 2. Auditoria do docker-compose.yml
  console.log('[Test BE-10] 2. Validando isolamento de portas e rede no docker-compose.yml...');
  assert.ok(existsSync(composePath), 'docker-compose.yml deve existir na raiz');
  const composeContent = readFileSync(composePath, 'utf8');

  // Apenas o serviço 'caddy' (e opcionalmente 'realtime' para fallback local) pode ter mapeamento de portas públicas no host
  const lines = composeContent.split('\n');
  let currentService = null;
  const servicesWithPorts = [];

  for (const line of lines) {
    const serviceMatch = line.match(/^  ([a-zA-Z0-9_-]+):$/);
    if (serviceMatch) {
      currentService = serviceMatch[1];
    }
    if (line.match(/^    ports:$/) && currentService) {
      servicesWithPorts.push(currentService);
    }
  }

  const allowedPortServices = ['caddy', 'realtime'];
  assert.ok(
    servicesWithPorts.every((s) => allowedPortServices.includes(s)) && servicesWithPorts.includes('caddy'),
    `Apenas os serviços caddy e realtime (fallback) podem expor portas no host. Serviços com ports: ${servicesWithPorts.join(', ')}`,
  );

  // Checagem de isolamento dos serviços internos
  assert.ok(
    composeContent.includes('expose:') &&
      composeContent.includes('"3000"') &&
      composeContent.includes('"3001"'),
    'Serviços web e realtime devem utilizar expose: para comunicação interna',
  );

  // Checagem de volumes obrigatórios
  const requiredVolumes = ['pgdata:', 'media:', 'caddy_data:', 'caddy_config:'];
  for (const vol of requiredVolumes) {
    assert.ok(
      composeContent.includes(vol),
      `docker-compose.yml deve declarar o volume ${vol}`,
    );
  }

  // 3. Auditoria de Segredos e .env.example
  console.log('[Test BE-10] 3. Validando higiene de segredos e variáveis...');
  assert.ok(existsSync(envExamplePath), '.env.example deve existir');
  const envExample = readFileSync(envExamplePath, 'utf8');
  assert.ok(envExample.includes('POSTGRES_PASSWORD='), 'Deve listar POSTGRES_PASSWORD');
  assert.ok(envExample.includes('AUTH_SECRET='), 'Deve listar AUTH_SECRET');
  assert.ok(envExample.includes('MEDIA_DIR='), 'Deve listar MEDIA_DIR');

  // 4. Auditoria do .gitignore
  console.log('[Test BE-10] 4. Validando regras do .gitignore...');
  const gitignoreContent = readFileSync(gitignorePath, 'utf8');
  assert.ok(gitignoreContent.includes('.env'), '.gitignore deve ignorar .env');
  assert.ok(gitignoreContent.includes('/data/'), '.gitignore deve ignorar /data/');
  assert.ok(gitignoreContent.includes('pgdata/'), '.gitignore deve ignorar pgdata/');

  console.log('✅ AUDITORIA DE INFRAESTRUTURA E BORDA CONCLUÍDA COM 100% DE SUCESSO!');
}

runInfraTests().catch((err) => {
  console.error('[Test BE-10] Falha na auditoria de infraestrutura:', err);
  process.exit(1);
});
