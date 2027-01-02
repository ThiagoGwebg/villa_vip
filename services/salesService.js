const supabase = require('../config/supabase');
const { fetchAll } = require('./dbUtil');
const { DIA_MS, diaSP, inicioDoDiaSP } = require('./dataBrasil');

const round = (n) => Math.round(n * 100) / 100;

/**
 * Consolida vendas do balcão e pedidos do site dos últimos `days` dias, com o
 * período anterior de mesmo tamanho para comparação.
 *
 * Pedido do site só conta como faturamento quando o lojista marca "concluído":
 * antes disso é uma conversa no WhatsApp, e aparece em `emAberto`.
 */
function consolidar({ pedidos, vendas, days = 30, now = new Date() }) {
  const inicio = new Date(inicioDoDiaSP(now).getTime() - (days - 1) * DIA_MS);
  const dias = new Map();
  for (let i = 0; i < days; i++) {
    const dia = diaSP(inicio.getTime() + i * DIA_MS);
    dias.set(dia, { dia, loja: 0, site: 0 });
  }

  const atual = { loja: 0, site: 0, qtdLoja: 0, qtdSite: 0 };
  const anterior = { total: 0, qtd: 0 };
  const somar = (canal, qtdCanal, linha) => {
    const valor = Number(linha.total || 0);
    const dia = dias.get(diaSP(linha.created_at));
    if (dia) {
      dia[canal] += valor;
      atual[canal] += valor;
      atual[qtdCanal] += 1;
    } else if (new Date(linha.created_at) < inicio) {
      anterior.total += valor;
      anterior.qtd += 1;
    }
  };

  for (const v of vendas) somar('loja', 'qtdLoja', v);
  for (const p of pedidos) if (p.status === 'concluido') somar('site', 'qtdSite', p);

  const total = atual.loja + atual.site;
  const qtd = atual.qtdLoja + atual.qtdSite;
  const ticket = qtd ? total / qtd : 0;
  const ticketAnterior = anterior.qtd ? anterior.total / anterior.qtd : 0;
  // Sem base de comparação não há variação: null, e o painel omite o selo.
  const variacao = (a, b) => (b ? round(((a - b) / b) * 100) : null);

  return {
    days,
    faturamento: round(total),
    faturamentoLoja: round(atual.loja),
    faturamentoSite: round(atual.site),
    qtd,
    qtdLoja: atual.qtdLoja,
    qtdSite: atual.qtdSite,
    ticketMedio: round(ticket),
    variacao: {
      faturamento: variacao(total, anterior.total),
      qtd: variacao(qtd, anterior.qtd),
      ticketMedio: variacao(ticket, ticketAnterior),
    },
    porDia: [...dias.values()].map((d) => ({
      dia: d.dia,
      loja: round(d.loja),
      site: round(d.site),
    })),
  };
}

async function overview({ days = 30 } = {}) {
  const desde = new Date(
    inicioDoDiaSP().getTime() - (2 * days - 1) * DIA_MS
  ).toISOString();

  const [pedidos, vendas, abertos, recentes] = await Promise.all([
    fetchAll(() => supabase
      .from('pedidos').select('total, status, created_at')
      .gte('created_at', desde).order('created_at').order('id')),
    fetchAll(() => supabase
      .from('vendas_presenciais').select('total, created_at')
      .gte('created_at', desde).order('created_at').order('id')),
    fetchAll(() => supabase
      .from('pedidos').select('total, status')
      .in('status', ['enviado', 'em_andamento']).order('created_at').order('id')),
    supabase
      .from('pedidos')
      .select('id, user_nome, user_email, itens, total, status, created_at')
      .order('created_at', { ascending: false })
      .limit(5),
  ]);
  if (recentes.error) throw recentes.error;

  return {
    ...consolidar({ pedidos, vendas, days }),
    emAberto: {
      novos: abertos.filter((p) => p.status === 'enviado').length,
      qtd: abertos.length,
      valor: round(abertos.reduce((s, p) => s + Number(p.total || 0), 0)),
    },
    pedidosRecentes: recentes.data || [],
  };
}

module.exports = { overview, consolidar };
