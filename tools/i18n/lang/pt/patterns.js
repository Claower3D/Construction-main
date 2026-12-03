
// Regras com números (ver PATTERNS em dict.js): id → modelo para String.replace ou função (m, tr)
const UNIT = { 'м³': 'm³', 'м²': 'm²', 'м': 'm', 'т': 't', 'кг': 'kg', 'л': 'L', 'км': 'km', 'шт': 'un.', 'меш.': 'sacos', 'мм': 'mm' };
const MONTH = { января: 'janeiro', февраля: 'fevereiro', марта: 'março', апреля: 'abril', мая: 'maio', июня: 'junho', июля: 'julho', августа: 'agosto', сентября: 'setembro', октября: 'outubro', ноября: 'novembro', декабря: 'dezembro' };
export const PATTERNS = {
  loginLock: 'Muitas tentativas de login falhadas. Tente novamente em $1 min.',
  minAgo: 'há $1 min',
  hoursAgo: (m) => (m[1] === '1' ? 'há 1 hora' : `há ${m[1]} horas`),
  daysAgo: (m) => (m[1] === '1' ? 'há 1 dia' : `há ${m[1]} dias`),
  fromPerUnit: (m) => `a partir de ${m[1]} ₸/${UNIT[m[2]] || m[2]}`,
  perHour: '$1 ₸ / hora',
  perShift: '$1 ₸ / turno',
  qtyUnit: (m) => `${m[1]} ${UNIT[m[2]] || m[2]}`,
  items: '$1 itens',
  reviews: (m) => (m[1] === '1' ? '1 avaliação' : `${m[1]} avaliações`),
  found: 'Encontrados: $1',
  notifNew: 'Notificações, novas: $1',
  wallet: 'Carteira: $1 tenge',
  balance: 'Saldo: $1 ₸',
  ratesIn: '12 089 preços unitários em $1 categorias, a preços de 2026.',
  noCategories: 'Nenhuma categoria para «$1». Tente outra palavra.',
  range: 'Faixa: $1 – $2 ₸',
  coefDays: (m, tr) => `${tr(m[1])}, coeficiente ×${m[2]}. ${tr(m[3])}, cerca de ${m[4]} dias.`,
  coef: (m, tr) => `${tr(m[1])} — coeficiente ×${m[2]}`,
  open: (m, tr) => `Abrir: ${tr(m[1])}`,
  ask: (m, tr) => `Perguntar: ${tr(m[1])}`,
  showListings: 'Mostrar $1 anúncios',
  account: (m) => `Conta: ${m[1]}.${m[2] ? ' Para criar outra, saia desta primeiro.' : ''}`,
  revision: (m) => `Versão de ${m[1]} de ${MONTH[m[2]] || m[2]} de ${m[3]}`,
};
