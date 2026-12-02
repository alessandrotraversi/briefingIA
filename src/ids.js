'use strict';
const crypto = require('node:crypto');
const ID_ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789';
const CODE_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem 0/O/1/I

function rand(alpha, n) {
  const bytes = crypto.randomBytes(n);
  let s = '';
  for (let i = 0; i < n; i++) s += alpha[bytes[i] % alpha.length];
  return s;
}
const newId = (prefix) => `${prefix}_${rand(ID_ALPHA, 8)}`;
const newCode = () => rand(CODE_ALPHA, 8);
const now = () => new Date().toISOString();
module.exports = { newId, newCode, now, rand };
