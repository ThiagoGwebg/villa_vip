/**
 * Exportadores CSV, no formato que o Excel em português abre direto em
 * colunas: separador ";", decimal com vírgula e UTF-8 com BOM.
 */

const { diaSP } = require('./dataBrasil');

const BOM = '﻿';

function escape(value) {
  if (value == null) return '';
  let str = String(value);
  // Nome de cliente começando com "=" viraria fórmula ao abrir na planilha.
  if (/^[=+\-@\t\r]/.test(str) && !/^-?[\d.,]+$/.test(str)) str = `'${str}`;
  if (str.includes('"')) str = str.replace(/"/g, '""');
  if (/[";\r\n]/.test(str)) str = `"${str}"`;
  return str;
}

/**
 * @param {Array<{header:string, get:(row)=>any}>} columns
 * @param {Array<object>} rows
 */
function toCSV(columns, rows) {
  const head = columns.map((c) => escape(c.header)).join(';');
  const lines = rows.map((row) =>
    columns.map((c) => escape(c.get(row))).join(';')
  );
  return BOM + [head, ...lines].join('\r\n');
}

/** 1234.5 → "1234,50" */
const decimal = (n, casas = 2) =>
  n == null || n === '' ? '' : Number(n).toFixed(casas).replace('.', ',');

/** Data e hora no fuso da loja: "02/01/2027 17:21" */
const dataHora = (iso) =>
  iso ? new Date(iso).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short',
  }).replace(',', '') : '';

/** Nome de arquivo: `villa-vip-{slug}-{YYYY-MM-DD}.csv` */
function filename(slug) {
  const today = diaSP(new Date());
  return `villa-vip-${slug}-${today}.csv`;
}

/** Helpers de Express: seta headers e envia o CSV. */
function sendCSV(res, slug, csv) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename(slug)}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(csv);
}

module.exports = { decimal, dataHora, toCSV, sendCSV, filename };
