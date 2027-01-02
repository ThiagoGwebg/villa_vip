const { createOrder, listOrders } = require('../services/orderService');
const products = require('../services/productsService');

const MAX_QTY = 999;

/** GET /api/orders — histórico de pedidos do usuário logado. */
const list = async (req, res) => {
  try {
    const pedidos = await listOrders(req.token, req.user.id);
    res.json({ total: pedidos.length, pedidos });
  } catch (err) {
    console.error('Order list error:', err);
    res.status(500).json({ message: err.message || 'Erro ao carregar pedidos' });
  }
};

/** POST /api/orders — grava um pedido finalizado pelo WhatsApp. */
const create = async (req, res) => {
  const { itens } = req.body;

  if (!Array.isArray(itens) || itens.length === 0) {
    return res.status(400).json({ message: 'Pedido sem itens.' });
  }

  const valido = (i) =>
    i && typeof i.id === 'string' && i.id &&
    Number.isInteger(i.qty) && i.qty >= 1 && i.qty <= MAX_QTY;
  if (!itens.every(valido)) {
    return res.status(400).json({ message: 'Pedido com item ou quantidade inválida.' });
  }

  try {
    // Do navegador só valem id, tamanho e quantidade. Preço e dados do
    // produto vêm sempre do catálogo.
    const ids = [...new Set(itens.map((i) => i.id))];
    const catalogo = new Map((await products.getByIds(ids)).map((p) => [p.id, p]));

    if (ids.some((id) => !catalogo.has(id))) {
      return res.status(400).json({
        message: 'Um ou mais produtos do pedido não estão mais no catálogo.',
      });
    }

    // Snapshot enxuto: só o que a aba "Meus Pedidos" precisa renderizar.
    const limpos = itens.map((i) => {
      const p = catalogo.get(i.id);
      return {
        id: p.id,
        nome: p.nome,
        marca: p.marca,
        categoria: p.categoria ?? null,
        size: i.size == null ? null : String(i.size),
        preco: p.preco,
        qty: i.qty,
      };
    });
    const total = limpos.reduce((s, i) => s + i.preco * i.qty, 0);

    const pedido = await createOrder(
      req.token,
      req.user,
      limpos,
      Math.round(total * 100) / 100
    );
    res.status(201).json({ pedido });
  } catch (err) {
    console.error('Order create error:', err);
    res.status(500).json({ message: 'Não foi possível salvar o pedido' });
  }
};

module.exports = { list, create };
