const supabase = require('../config/supabase');
const { fetchAll } = require('./dbUtil');

const normalizar = (t) =>
  String(t || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

/**
 * Estoque por (product_id, store_id). Lê os dados de produto via JOIN
 * implícito do PostgREST (`products(nome,marca,categoria,imagem)`) para
 * a UI mostrar nome/marca sem N+1 do lado do app.
 */

const PRODUCT_FIELDS = 'nome, marca, categoria, imagem, preco, preco_de';

const DB_TO_API = (row) => ({
  productId: row.product_id,
  storeId: row.store_id,
  quantidade: row.quantidade,
  minimo: row.minimo,
  atualizadoEm: row.atualizado_em,
  produto: row.products ? {
    nome: row.products.nome,
    marca: row.products.marca,
    categoria: row.products.categoria,
    imagem: row.products.imagem,
    preco: row.products.preco == null ? null : Number(row.products.preco),
    precoDe: row.products.preco_de == null ? null : Number(row.products.preco_de),
  } : null,
});

/**
 * Lista o estoque da loja, incluindo produtos do catálogo que ainda não têm
 * quantidade lançada (`cadastrado: false`): sem eles, não haveria por onde dar
 * entrada no estoque de um produto novo.
 *
 * O filtro roda aqui, e não no banco, porque o PostgREST não compara duas
 * colunas (quantidade <= minimo) e a paginação precisa vir depois do filtro.
 */
async function list({
  storeId,
  lowOnly = false,
  q,
  limit = 50,
  offset = 0,
} = {}) {
  if (!storeId) throw new Error('storeId obrigatório');

  const [produtos, linhas] = await Promise.all([
    fetchAll(() => supabase
      .from('products').select(`id, ${PRODUCT_FIELDS}`).order('nome').order('id')),
    fetchAll(() => supabase
      .from('estoque').select('product_id, store_id, quantidade, minimo, atualizado_em')
      .eq('store_id', storeId).order('product_id')),
  ]);
  const porProduto = new Map(linhas.map((l) => [l.product_id, l]));

  let items = produtos.map((p) => {
    const linha = porProduto.get(p.id);
    return {
      ...DB_TO_API({
        product_id: p.id, store_id: storeId, quantidade: 0, minimo: 0,
        atualizado_em: null, ...linha, products: p,
      }),
      cadastrado: !!linha,
    };
  });

  if (lowOnly) items = items.filter((i) => i.cadastrado && i.quantidade <= i.minimo);
  const termo = normalizar(q);
  if (termo) {
    items = items.filter((i) =>
      [i.productId, i.produto.nome, i.produto.marca].some((v) => normalizar(v).includes(termo)));
  }

  return { total: items.length, limit, offset, items: items.slice(offset, offset + limit) };
}

async function listLow(storeId, max = 5) {
  if (!storeId) return [];
  const { data, error } = await supabase
    .from('estoque')
    .select(`product_id, store_id, quantidade, minimo, atualizado_em,
             products!inner(${PRODUCT_FIELDS})`)
    .eq('store_id', storeId)
    .order('quantidade', { ascending: true })
    .limit(max * 4);
  if (error) throw error;
  return (data || [])
    .filter((r) => r.quantidade <= r.minimo)
    .slice(0, max)
    .map(DB_TO_API);
}

async function upsert({ productId, storeId, quantidade, minimo }) {
  if (!productId || !storeId) {
    throw new Error('productId e storeId são obrigatórios');
  }
  const row = {
    product_id: productId,
    store_id: storeId,
    quantidade: Math.max(0, parseInt(quantidade, 10) || 0),
    minimo: Math.max(0, parseInt(minimo, 10) || 0),
    atualizado_em: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from('estoque')
    .upsert(row, { onConflict: 'product_id,store_id' })
    .select(`product_id, store_id, quantidade, minimo, atualizado_em,
             products(${PRODUCT_FIELDS})`)
    .maybeSingle();
  if (error) throw error;
  return data ? DB_TO_API(data) : null;
}

/**
 * Conta SKUs em ruptura nesta loja. PostgREST não compara duas colunas,
 * então a contagem é feita no app (uma loja típica tem dezenas/centenas
 * de SKUs cadastrados — payload pequeno e barato).
 */
async function countLow(storeId) {
  if (!storeId) return 0;
  const rows = await fetchAll(() => supabase
    .from('estoque')
    .select('quantidade, minimo')
    .eq('store_id', storeId)
    .order('product_id'));
  return rows.filter((r) => r.quantidade <= r.minimo).length;
}

module.exports = { list, listLow, upsert, countLow };
