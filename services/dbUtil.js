/** Utilidades para montar consultas ao PostgREST com segurança. */

const PAGINA = 1000; // teto padrão de linhas por resposta no Supabase

/** Escapa os curingas do LIKE: "a_b" passa a casar só com "a_b". */
const escapeLike = (texto) => String(texto).replace(/[\\%_]/g, '\\$&');

/**
 * Filtro `or` de "contém" em várias colunas. O valor vai entre aspas porque,
 * sem elas, vírgula ou parêntese na busca quebraria o filtro.
 */
function containsFilter(colunas, texto) {
  const like = `%${escapeLike(String(texto).trim())}%`;
  const quoted = `"${like.replace(/[\\"]/g, '\\$&')}"`;
  return colunas.map((c) => `${c}.ilike.${quoted}`);
}

/**
 * Lê todas as linhas de uma consulta, de mil em mil. Sem isso o Supabase corta
 * a resposta em silêncio e as somas saem menores que o real.
 * `montar` precisa devolver uma consulta nova, com ordem estável, a cada chamada.
 */
async function fetchAll(montar) {
  const linhas = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await montar().range(de, de + PAGINA - 1);
    if (error) throw error;
    linhas.push(...(data || []));
    if (!data || data.length < PAGINA) return linhas;
  }
}

module.exports = { escapeLike, containsFilter, fetchAll };
