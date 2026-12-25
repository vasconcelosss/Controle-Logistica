import test from 'node:test'; import assert from 'node:assert/strict';
import { centavos, reais, cnpjValido, difDias, somaDias } from '../shared/regras.js';
test('dinheiro', () => { for (const [t, v] of [['1.234,56', 123456], ['1234.5', 123450], ['R$ 10', 1000], ['12.500', 1250000], ['0,07', 7], ['abc', null], ['', null], ['1,234', null]]) assert.equal(centavos(t), v, t); assert.equal(reais(-1234567), '−R$ 12.345,67'); });
test('CNPJ', () => { assert.ok(cnpjValido('11222333000181')); assert.ok(cnpjValido('12ABC34501DE35')); assert.ok(!cnpjValido('11222333000180')); });
test('datas', () => { assert.equal(difDias('2026-12-25', '2027-01-02'), 8); assert.equal(somaDias('2026-12-31', 1), '2027-01-01'); });
