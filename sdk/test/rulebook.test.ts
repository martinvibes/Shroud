import test from 'node:test';
import assert from 'node:assert/strict';
import { allow, buildRulebook, reasons, truthTable } from '../src/rulebook.ts';
import { MAX_GATES, decodeNetlist } from '../src/tap02.ts';

test('the rulebook circuit matches the stated rule on all 256 inputs', () => {
  const table = truthTable();
  assert.equal(table.length, 256);
  for (const row of table) assert.equal(row.allow, allow(row.facts), JSON.stringify(row.facts));
});

test('the rulebook refuses exactly when it can give a reason', () => {
  for (const row of truthTable()) assert.equal(reasons(row.facts).length === 0, row.allow, JSON.stringify(row.facts));
});

test('the rulebook is small and NAND only', () => {
  const c = buildRulebook();
  assert.equal(c.nIn, 8);
  assert.equal(c.nOut, 1);
  assert.ok(c.gates.length <= MAX_GATES);
  assert.equal(decodeNetlist(c.netlist).length, c.gates.length);
  console.log(`    rulebook: ${c.gates.length} NAND gates, ${c.netlist.length} bytes, ${truthTable().filter((r) => r.allow).length} of 256 cases allowed`);
});
