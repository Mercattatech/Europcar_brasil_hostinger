import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CORPORATE_COUNTRY_CODES,
  MARGIN_KEY,
  ZERO_MARGIN_KEY,
  buildMarginAdminResponse,
  normalizeMarginCountry,
  normalizeMarginScope,
  parseMarginBlocksToMap,
  resolveEffectiveMarginFromMap,
} from '../src/lib/europcar/marginConfig.ts';

test('Lista exata dos 9 países corporativos e aliases/prefixos de estação', () => {
  assert.deepEqual(CORPORATE_COUNTRY_CODES, ['PT', 'IT', 'ES', 'FR', 'GB', 'IE', 'BE', 'AU', 'DE']);

  // Aliases
  assert.equal(normalizeMarginCountry('UK'), 'GB');
  assert.equal(normalizeMarginCountry('Inglaterra'), 'GB');
  assert.equal(normalizeMarginCountry('Reino Unido'), 'GB');
  assert.equal(normalizeMarginCountry('Espanha'), 'ES');
  assert.equal(normalizeMarginCountry('França'), 'FR');
  assert.equal(normalizeMarginCountry('Irlanda'), 'IE');
  assert.equal(normalizeMarginCountry('Bélgica'), 'BE');
  assert.equal(normalizeMarginCountry('Austrália'), 'AU');
  assert.equal(normalizeMarginCountry('Alemanha'), 'DE');

  // Prefixos IATA de estação quando country não vier
  assert.equal(normalizeMarginCountry('', 'MADT01'), 'ES');
  assert.equal(normalizeMarginCountry('', 'LHRT01'), 'GB');
  assert.equal(normalizeMarginCountry('', 'SYDT01'), 'AU');
  assert.equal(normalizeMarginCountry('', 'FRAT01'), 'DE');
  assert.equal(normalizeMarginCountry('', 'BRUT01'), 'BE');
  assert.equal(normalizeMarginCountry('', 'DUBT01'), 'IE');
  assert.equal(normalizeMarginCountry('', 'ORYT01'), 'FR');
  assert.equal(normalizeMarginCountry('', 'LIST01'), 'PT');
  assert.equal(normalizeMarginCountry('', 'FCOT01'), 'IT');

  // Escopos
  assert.equal(normalizeMarginScope('MUNDO'), 'GLOBAL');
  assert.equal(normalizeMarginScope('CORPORATIVOS'), 'CORPORATE');
  assert.equal(normalizeMarginScope('UK'), 'GB');
  assert.equal(normalizeMarginScope('US'), null);
});

test('Hierarquia completa: País Corporativo -> Corporativos -> Mundo (incluindo reset e 0% válido)', () => {
  const map = parseMarginBlocksToMap([
    { key: MARGIN_KEY, value_ptBR: '25' },
    { key: ZERO_MARGIN_KEY, value_ptBR: '30' },
    { key: `${MARGIN_KEY}_CORPORATE`, value_ptBR: '18' },
    { key: `${ZERO_MARGIN_KEY}_CORPORATE`, value_ptBR: '20' },
    { key: `${MARGIN_KEY}_PT`, value_ptBR: '12,5' },
    { key: `${ZERO_MARGIN_KEY}_PT`, value_ptBR: '0' }, // 0% deve ser preservado!
  ]);

  // País fora dos 9 -> sempre Mundo (GLOBAL)
  const us = resolveEffectiveMarginFromMap(map, 'US');
  assert.equal(us.isCorporate, false);
  assert.equal(us.percent, 25);
  assert.equal(us.zeroExcessPercent, 30);
  assert.equal(us.resolvedScope, 'GLOBAL');

  const za = resolveEffectiveMarginFromMap(map, 'ZA');
  assert.equal(za.percent, 25);
  assert.equal(za.zeroExcessPercent, 30);

  // País corporativo SEM override -> herda CORPORATE
  const es = resolveEffectiveMarginFromMap(map, 'ES');
  assert.equal(es.isCorporate, true);
  assert.equal(es.percent, 18);
  assert.equal(es.zeroExcessPercent, 20);
  assert.equal(es.resolvedScope, 'CORPORATE');

  const gb = resolveEffectiveMarginFromMap(map, 'UK', 'LHRT01');
  assert.equal(gb.normalizedCountry, 'GB');
  assert.equal(gb.percent, 18);
  assert.equal(gb.zeroExcessPercent, 20);

  // País corporativo COM override (PT) -> usa PT (inclusive 0% NET válido)
  const pt = resolveEffectiveMarginFromMap(map, 'PT');
  assert.equal(pt.isCorporate, true);
  assert.equal(pt.percent, 12.5);
  assert.equal(pt.zeroExcessPercent, 0);
  assert.equal(pt.resolvedScope, 'PT');

  // Reset de PT -> volta para CORPORATE
  map.delete(`${MARGIN_KEY}_PT`);
  map.delete(`${ZERO_MARGIN_KEY}_PT`);
  const ptAfterReset = resolveEffectiveMarginFromMap(map, 'PT');
  assert.equal(ptAfterReset.percent, 18);
  assert.equal(ptAfterReset.zeroExcessPercent, 20);
  assert.equal(ptAfterReset.resolvedScope, 'CORPORATE');

  // Reset de CORPORATE -> países corporativos voltam para Mundo (GLOBAL)
  map.delete(`${MARGIN_KEY}_CORPORATE`);
  map.delete(`${ZERO_MARGIN_KEY}_CORPORATE`);
  const deAfterCorpReset = resolveEffectiveMarginFromMap(map, 'DE');
  assert.equal(deAfterCorpReset.percent, 25);
  assert.equal(deAfterCorpReset.zeroExcessPercent, 30);
  assert.equal(deAfterCorpReset.resolvedScope, 'GLOBAL');

  // Verifica shape completo da resposta admin
  const resp = buildMarginAdminResponse(map, 'AU');
  assert.equal(resp.percent, 25);
  assert.equal(resp.corporate.custom, false);
  assert.equal(resp.corporate.inheritedFrom, 'GLOBAL');
  assert.equal(Object.keys(resp.countries).length, 9);
  assert.equal(resp.countries.AU.inheritedFrom, 'GLOBAL');
  assert.equal(resp.countries.GB.name, 'Inglaterra');
});
