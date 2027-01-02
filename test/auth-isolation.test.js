/**
 * Regressão: entrar ou se cadastrar não pode trocar a credencial do client
 * que consulta o banco. Sobe o app de verdade contra um Supabase simulado e
 * confere o header Authorization que chega em cada consulta.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const SERVICE_KEY = 'service-role-de-teste';
const ID = '11111111-1111-4111-8111-111111111111';
const consultas = []; // { path, authorization } de tudo que não é /auth/v1

const usuario = (email) => ({
  id: ID,
  aud: 'authenticated',
  email,
  user_metadata: { nome: email.split('@')[0] },
});

const sessao = (email) => ({
  access_token: `token-${email}`,
  token_type: 'bearer',
  expires_in: 3600,
  refresh_token: `refresh-${email}`,
  user: usuario(email),
});

const supabaseFalso = http.createServer(async (req, res) => {
  let corpo = '';
  for await (const parte of req) corpo += parte;

  const { pathname } = new URL(req.url, 'http://localhost');
  const authorization = req.headers.authorization;
  const responder = (status, json) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(json));
  };

  // signUp devolve sessão quando a confirmação de e-mail está desligada.
  if (pathname === '/auth/v1/token' || pathname === '/auth/v1/signup') {
    const { email, refresh_token: renovacao } = JSON.parse(corpo);
    if (renovacao === 'fora-do-ar') return responder(500, {});
    if (renovacao && !renovacao.startsWith('refresh-')) {
      return responder(400, { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
    }
    return responder(200, sessao(email || renovacao.replace('refresh-', '')));
  }
  if (pathname === '/auth/v1/user') {
    return responder(200, usuario(authorization.replace('Bearer token-', '')));
  }
  if (pathname.startsWith('/auth/v1/admin/users/')) {
    consultas.push({ path: pathname, authorization });
    return responder(200, usuario('dona@teste.com'));
  }

  consultas.push({ path: pathname, authorization });
  if (pathname === '/rest/v1/profiles') return responder(200, [{ admin: true }]);
  return responder(200, []);
});

const ouvir = (servidor) =>
  new Promise((ok) => {
    servidor.listen(0, '127.0.0.1', () =>
      ok(`http://127.0.0.1:${servidor.address().port}`)
    );
  });

let app;
let base;

test.before(async () => {
  process.env.SUPABASE_URL = await ouvir(supabaseFalso);
  process.env.SUPABASE_KEY = SERVICE_KEY;
  app = http.createServer(require('../server'));
  base = await ouvir(app);
});

test.after(() => {
  for (const servidor of [app, supabaseFalso]) {
    servidor.close();
    servidor.closeAllConnections();
  }
});

test.beforeEach(() => {
  consultas.length = 0;
});

const chamar = (metodo, rota, { corpo, token } = {}) =>
  fetch(base + rota, {
    method: metodo,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: corpo && JSON.stringify(corpo),
  });

function conferirServiceRole(...caminhos) {
  for (const caminho of caminhos) {
    assert.ok(
      consultas.some((c) => c.path === caminho),
      `esperava uma consulta a ${caminho}`
    );
  }
  for (const c of consultas) {
    assert.equal(c.authorization, `Bearer ${SERVICE_KEY}`, c.path);
  }
}

test('após login de cliente, sacola e painel seguem com a service_role', async () => {
  const login = await chamar('POST', '/api/auth/login', {
    corpo: { email: 'cliente@teste.com', senha: '123456' },
  });
  assert.equal(login.status, 200);
  assert.equal((await login.json()).token, 'token-cliente@teste.com');

  const token = 'token-dona@teste.com';
  assert.equal((await chamar('GET', '/api/user-data', { token })).status, 200);
  assert.equal((await chamar('GET', '/api/admin/orders', { token })).status, 200);

  conferirServiceRole('/rest/v1/profiles', '/rest/v1/user_data', '/rest/v1/pedidos');
});

test('após cadastro que já devolve sessão, as consultas seguem com a service_role', async () => {
  const cadastro = await chamar('POST', '/api/auth/register', {
    corpo: { nome: 'Nova', email: 'nova@teste.com', senha: '123456' },
  });
  assert.equal(cadastro.status, 201);

  await chamar('GET', '/api/user-data', { token: 'token-dona@teste.com' });
  conferirServiceRole('/rest/v1/user_data');
});

test('editar o perfil após um login usa a service_role na Admin API', async () => {
  await chamar('POST', '/api/auth/login', {
    corpo: { email: 'cliente@teste.com', senha: '123456' },
  });
  const res = await chamar('PUT', '/api/auth/profile', {
    token: 'token-dona@teste.com',
    corpo: { nome: 'Dona' },
  });
  assert.equal(res.status, 200);
  conferirServiceRole(`/auth/v1/admin/users/${ID}`, '/rest/v1/profiles');
});

test('renovar a sessão devolve token novo sem trocar a credencial do banco', async () => {
  const res = await chamar('POST', '/api/auth/refresh', {
    corpo: { refreshToken: 'refresh-dona@teste.com' },
  });
  assert.equal(res.status, 200);
  const nova = await res.json();
  assert.equal(nova.token, 'token-dona@teste.com');
  assert.equal(nova.refreshToken, 'refresh-dona@teste.com');

  await chamar('GET', '/api/user-data', { token: nova.token });
  conferirServiceRole('/rest/v1/user_data');
});

test('sessão revogada pede login; Supabase fora do ar não desloga', async () => {
  const renovar = (refreshToken) =>
    chamar('POST', '/api/auth/refresh', { corpo: { refreshToken } });
  assert.equal((await renovar('revogado')).status, 401);
  assert.equal((await renovar('fora-do-ar')).status, 503);
});
