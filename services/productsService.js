const supabase = require('../config/supabase');
const { escapeLike, containsFilter, fetchAll } = require('./dbUtil');

/**
 * Acesso à tabela `products` do Supabase, devolvendo objetos no mesmo shape
 * que o catálogo legado servia via data/products.json. Mantém compatibilidade
 * com o front (campos `precoDe` etc.) — o mapeamento DB ↔ API vive aqui.
 */

// Normaliza imagens vindas do banco: prioriza imagens[], cai pra imagem singular legada.
function readImagens(row) {
  const arr = Array.isArray(row.imagens) ? row.imagens.filter(Boolean) : [];
  if (arr.length) return arr;
  return row.imagem ? [row.imagem] : [];
}

const DB_TO_API = (row) => {
  const imagens = readImagens(row);
  return {
    id: row.id,
    nome: row.nome,
    categoria: row.categoria,
    marca: row.marca,
    preco: Number(row.preco),
    precoDe: row.preco_de == null ? null : Number(row.preco_de),
    descricao: row.descricao || '',
    tamanhos: row.tamanhos || [],
    tag: row.tag,
    destaque: !!row.destaque,
    imagem: imagens[0] || null, // back-compat
    imagens,
  };
};

const API_TO_DB = (p) => {
  // Aceita imagens[] OU imagem (string) — converge tudo num array; mantém imagem espelhando a capa.
  const incomingArr = Array.isArray(p.imagens) ? p.imagens.filter((u) => typeof u === 'string' && u.trim()) : null;
  const imagens = incomingArr && incomingArr.length
    ? incomingArr.map((u) => u.trim())
    : (p.imagem ? [String(p.imagem).trim()] : []);

  return {
    id: String(p.id).trim(),
    nome: String(p.nome).trim(),
    categoria: String(p.categoria).trim(),
    marca: String(p.marca).trim(),
    preco: Number(p.preco),
    preco_de: p.precoDe == null ? null : Number(p.precoDe),
    descricao: String(p.descricao || '').trim(),
    tamanhos: Array.isArray(p.tamanhos) ? p.tamanhos.map(String) : [],
    tag: p.tag || null,
    destaque: Boolean(p.destaque),
    imagem: imagens[0] || null, // espelha capa pra back-compat
    imagens,
  };
};

async function listAll() {
  const rows = await fetchAll(() => supabase
    .from('products')
    .select('*')
    .order('created_at', { ascending: true })
    .order('id'));
  return rows.map(DB_TO_API);
}

/**
 * Lista paginada para o admin. Mantém listAll() intacta para a vitrine
 * pública (precisa de tudo para filtrar/ordenar client-side).
 */
async function listPaginated({
  limit = 20,
  offset = 0,
  q,
  categoria,
  marca,
  sort = 'recent',
} = {}) {
  let query = supabase
    .from('products')
    .select('*', { count: 'exact' });

  if (q && q.trim()) {
    query = query.or(containsFilter(['id', 'nome', 'marca'], q).join(','));
  }
  if (categoria) query = query.eq('categoria', categoria);
  if (marca)     query = query.eq('marca', marca);

  switch (sort) {
    case 'preco-asc':  query = query.order('preco', { ascending: true }); break;
    case 'preco-desc': query = query.order('preco', { ascending: false }); break;
    case 'nome-asc':   query = query.order('nome',  { ascending: true }); break;
    case 'destaque':   query = query.order('destaque', { ascending: false })
                                    .order('created_at', { ascending: false }); break;
    case 'recent':
    default:           query = query.order('created_at', { ascending: false });
  }

  query = query.range(offset, offset + limit - 1);

  const { data, error, count } = await query;
  if (error) throw error;
  return {
    total: count ?? 0,
    limit,
    offset,
    items: (data || []).map(DB_TO_API),
  };
}

async function getById(id) {
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .ilike('id', escapeLike(id))
    .maybeSingle();

  if (error) throw error;
  return data ? DB_TO_API(data) : null;
}

/** Busca vários produtos de uma vez pelos IDs exatos (IDs inexistentes são omitidos). */
async function getByIds(ids) {
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .in('id', ids);

  if (error) throw error;
  return (data || []).map(DB_TO_API);
}

async function exists(id) {
  const { data, error } = await supabase
    .from('products')
    .select('id')
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

async function create(payload) {
  const row = API_TO_DB(payload);
  const { data, error } = await supabase
    .from('products')
    .insert(row)
    .select('*')
    .single();

  if (error) throw error;
  return DB_TO_API(data);
}

async function update(id, payload) {
  const row = API_TO_DB({ ...payload, id });
  delete row.id;

  const { data, error } = await supabase
    .from('products')
    .update(row)
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (error) throw error;
  return data ? DB_TO_API(data) : null;
}

async function remove(id) {
  const { data, error } = await supabase
    .from('products')
    .delete()
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (error) throw error;
  return data ? DB_TO_API(data) : null;
}

/**
 * Valida o que chega do painel. Devolve a mensagem de erro ou null. O
 * navegador também valida, mas é aqui que um preço inválido é barrado.
 */
function validate(p) {
  const preco = Number(p.preco);
  if (!Number.isFinite(preco) || preco <= 0) return 'O preço precisa ser maior que zero.';
  if (p.precoDe != null) {
    const de = Number(p.precoDe);
    if (!Number.isFinite(de) || de <= preco) {
      return 'O preço "de" precisa ser maior que o preço atual.';
    }
  }
  return null;
}

/** Próxima referência livre para o prefixo: BT-101, BT-102 → BT-103. */
async function nextId(prefix) {
  const rows = await fetchAll(() => supabase
    .from('products').select('id').ilike('id', `${escapeLike(prefix)}-%`).order('id'));
  const nums = rows.map((r) => Number(r.id.slice(prefix.length + 1))).filter(Number.isInteger);
  return `${prefix}-${nums.length ? Math.max(...nums) + 1 : 101}`;
}

module.exports = { validate, nextId, listAll, listPaginated, getById, getByIds, exists, create, update, remove };
