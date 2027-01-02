const fs = require('fs');
const path = require('path');

// Lido só quando usado: se o arquivo faltar no deploy, cai o preview, não a API.
let html;
const modelo = () =>
  (html ??= fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8'));

const escapar = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const brl = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** index.html com as metatags entre os marcadores OG trocadas pelas do produto. */
function paginaDoProduto(p, origem, loja) {
  const titulo = `${p.nome} · ${brl(p.preco)}`;
  const descricao = p.descricao || `${p.marca} na ${loja.nome}. Peça pelo WhatsApp.`;
  const imagem = new URL(p.imagem || '/assets/compartilhar.jpg', origem).href;
  const tags = `<title>${escapar(p.nome)} · ${escapar(loja.nome)}</title>
<meta name="description" content="${escapar(descricao)}" />
<meta property="og:type" content="product" />
<meta property="og:title" content="${escapar(titulo)}" />
<meta property="og:description" content="${escapar(descricao)}" />
<meta property="og:image" content="${escapar(imagem)}" />
<meta property="og:url" content="${escapar(`${origem}/p/${encodeURIComponent(p.id)}`)}" />`;
  return modelo().replace(/<!-- OG -->[\s\S]*?<!-- \/OG -->/, () => tags);
}

module.exports = { paginaDoProduto };
