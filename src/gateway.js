'use strict';
// F03 — gateway de pagamento SIMULADO (modo padrão). Responde conforme o final do cartão.
// Atrasos em ms; GATEWAY_DELAY_SCALE (padrão 1) só é alterado em testes.
const RULES = {
  '0001': { outcome: 'approve', min: 2000, max: 4500 },
  '0002': { outcome: 'decline', min: 2000, max: 4500 },
  '0003': { outcome: 'approve', min: 30000, max: 40000 },
  '0004': { outcome: 'decline', min: 30000, max: 40000 },
};
const DEFAULT = { outcome: 'decline', min: 2000, max: 4500 };

const isValidCard = (n) => typeof n === 'string' && /^\d{16}$/.test(n);

// Decide a resposta e o atraso para um cartão (16 dígitos já validados).
function simulate(cardNumber, scale = 1) {
  const rule = RULES[cardNumber.slice(-4)] || DEFAULT;
  const delay = Math.round((rule.min + Math.random() * (rule.max - rule.min)) * scale);
  return { outcome: rule.outcome, delayMs: delay };
}

module.exports = { simulate, isValidCard, RULES, DEFAULT };
