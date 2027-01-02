/**
 * Datas no fuso da loja. O servidor roda em UTC: sem isso, uma venda feita às
 * 21h30 cairia no dia seguinte. O Brasil não tem horário de verão desde 2019,
 * então São Paulo é sempre UTC-3.
 */
const DIA_MS = 86_400_000;

const fmtDia = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** "AAAA-MM-DD" no fuso de São Paulo. */
const diaSP = (data) => fmtDia.format(new Date(data));

/** Instante em que começou, em São Paulo, o dia que contém `data`. */
const inicioDoDiaSP = (data = new Date()) => new Date(`${diaSP(data)}T00:00:00-03:00`);

module.exports = { DIA_MS, diaSP, inicioDoDiaSP };
