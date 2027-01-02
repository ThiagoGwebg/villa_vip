/** Regras puras: horário da loja, consolidação de vendas, buscas e CSV. */
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SUPABASE_URL ||= 'http://127.0.0.1:1';
process.env.SUPABASE_KEY ||= 'teste';

const { isOpenNow } = require('../services/storesService');
const { consolidar } = require('../services/salesService');
const { diaSP, inicioDoDiaSP } = require('../services/dataBrasil');
const { escapeLike, containsFilter, fetchAll } = require('../services/dbUtil');
const { toCSV, decimal } = require('../services/exportService');
const { paginaDoProduto } = require('../services/sharePreview');

test('o dia da loja é o de São Paulo, não o do servidor em UTC', () => {
  assert.equal(diaSP('2027-01-03T00:30:00Z'), '2027-01-02');
  assert.equal(inicioDoDiaSP('2027-01-03T00:30:00Z').toISOString(), '2027-01-02T03:00:00.000Z');
});

test('a loja abre no sábado e fecha no horário', () => {
  const loja = { horario: { sab: [['08:00', '15:00']], seg: [['08:00', '18:00']] } };
  const em = (iso) => isOpenNow(loja, new Date(iso));
  assert.equal(em('2027-01-02T13:00:00Z').open, true); // sábado, 10h
  assert.equal(em('2027-01-02T18:00:00Z').open, false); // sábado, 15h
  assert.equal(em('2027-01-03T13:00:00Z').label, 'Fechada · Abre amanhã 08:00'); // domingo
});

test('faturamento soma balcão e só os pedidos concluídos, com variação', () => {
  const now = new Date('2027-01-31T15:00:00Z');
  const r = consolidar({
    now,
    vendas: [
      { total: '100.10', created_at: '2027-01-31T12:00:00Z' },
      { total: 50, created_at: '2026-12-20T12:00:00Z' }, // período anterior
    ],
    pedidos: [
      { total: 200.2, status: 'concluido', created_at: '2027-01-30T12:00:00Z' },
      { total: 999, status: 'enviado', created_at: '2027-01-30T12:00:00Z' },
      { total: 999, status: 'cancelado', created_at: '2027-01-30T12:00:00Z' },
    ],
  });
  assert.equal(r.faturamento, 300.3);
  assert.deepEqual([r.qtd, r.qtdLoja, r.qtdSite], [2, 1, 1]);
  assert.equal(r.ticketMedio, 150.15);
  assert.equal(r.variacao.faturamento, 500.6);
  assert.equal(r.porDia.length, 30);
  assert.deepEqual(r.porDia.at(-1), { dia: '2027-01-31', loja: 100.1, site: 0 });
});

test('sem vendas no período anterior a variação é nula', () => {
  const r = consolidar({ pedidos: [], vendas: [] });
  assert.equal(r.faturamento, 0);
  assert.equal(r.variacao.faturamento, null);
});

test('curingas e pontuação da busca são tratados como texto', () => {
  assert.equal(escapeLike('a_b%'), 'a\\_b\\%');
  assert.deepEqual(containsFilter(['nome'], 'a,b'), ['nome.ilike."%a,b%"']);
});

test('fetchAll passa do teto de 1000 linhas por resposta', async () => {
  const tudo = Array.from({ length: 2300 }, (_, i) => i);
  const linhas = await fetchAll(() => ({
    range: async (de, ate) => ({ data: tudo.slice(de, ate + 1), error: null }),
  }));
  assert.equal(linhas.length, 2300);
});

test('CSV não deixa nome de cliente virar fórmula no Excel', () => {
  const csv = toCSV([{ header: 'Nome', get: (r) => r.nome }], [{ nome: '=HYPERLINK("x")' }]);
  assert.ok(!/(^|[\n;"])=HYPERLINK/.test(csv), csv);
  assert.equal(decimal(1234.5), '1234,50');
});

test('preview do produto escapa o que vem do cadastro', () => {
  const html = paginaDoProduto(
    { id: 'A 1', nome: 'Bota "<script>$&', preco: 10, marca: 'X', descricao: '' },
    'https://loja.test',
    { nome: 'Villa Vip' }
  );
  const head = html.slice(0, html.indexOf('</head>'));
  assert.ok(head.includes('Bota &#34;&#60;script&#62;$&#38;'));
  assert.ok(head.includes('content="https://loja.test/p/A%201"'));
  assert.equal(head.match(/property="og:title"/g).length, 1);
});
