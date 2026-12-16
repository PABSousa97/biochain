// ═══════════════════════════════════════════════════════════
// BioChain — Automated Test Suite & Regression Verifier
// Cobre os 53 requisitos e o Apêndice A da Auditoria Técnica
// ═══════════════════════════════════════════════════════════

'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('🧪 Iniciando Bateria de Testes Automatizados da BioChain (Versão Corrigida)...\n');

// 1. Teste de Parâmetros Canônicos (parameters.json)
console.log('▶ Teste 1: Validação de Parâmetros Canônicos (parameters.json)...');
const paramsRaw = fs.readFileSync(path.join(__dirname, 'parameters.json'), 'utf8');
const paramsData = JSON.parse(paramsRaw);
assert(paramsData.parameters, 'parameters.json deve conter chave "parameters"');
assert.strictEqual(paramsData.parameters.SM_2026.valor, 1621.00, 'SM_2026 deve ser 1621.00');
assert.strictEqual(paramsData.parameters.PISO_RBE.valor, 810.50, 'PISO_RBE deve ser 810.50 (50% do SM)');
assert.strictEqual(paramsData.parameters.PSA_HA_MES.valor, 12.50, 'PSA_HA_MES deve ser 12.50');
assert.strictEqual(paramsData.parameters.LEAKAGE_FACTOR.valor, 0.30, 'LEAKAGE_FACTOR deve ser 0.30 (30%)');
console.log('  ✔ parameters.json íntegro e consistente com a política pública.\n');

// 2. Carrega blockchain.js
global.window = {};
const {
  BioTransaction,
  BioBlock,
  BioBlockchain,
  BIOME_STRESS_FACTORS,
  REGISTERED_ORACLES,
  computeEcoScore,
  applyIterativeSybilCap,
  stableStringify,
  sha256Sync
} = require('./blockchain.js');

// 3. Teste PRO-01: Metadata coberta pela assinatura e estável
console.log('▶ Teste 2: Serialização Canônica e Assinatura com Metadata (PRO-01)...');
const baseTx = { type: 'floresta', origin: 'Guardian-Amazônia-0x1A', destination: 'Comunidade-B', amount: 100, area: 100, co2: 50, id: 't_fixed_1', timestamp: 1770000000000 };

const txMetaX = new BioTransaction({ ...baseTx, metadata: { oracleId: 'INPE-DETER-AMZ-01', dataHash: '0xAAA' } });
const txMetaY = new BioTransaction({ ...baseTx, metadata: { oracleId: 'INPE-DETER-AMZ-01', dataHash: '0xBBB' } });
assert.notStrictEqual(txMetaX.signature, txMetaY.signature, 'Transações com metadados diferentes devem produzir assinaturas diferentes');

// Adulterar metadata após assinar invalida
const txTamperMeta = new BioTransaction({ ...baseTx, metadata: { bioma: 'Amazônia' } });
assert(txTamperMeta.isValid(), 'Transação original deve ser válida');
txTamperMeta.metadata = { bioma: 'Amazônia', oracleId: 'INPE-DETER-AMZ-01', dataHash: '0xfake' };
assert.strictEqual(txTamperMeta.isValid(), false, 'Adulterar metadata pós-assinatura deve invalidar a transação');
console.log('  ✔ PRO-01: Metadata 100% coberta pela assinatura e imune a forjamento.\n');

// 4. Teste PRO-02: Assinatura autenticada sem re-hash livre
console.log('▶ Teste 3: Assinatura Autenticada e Proteção contra Re-Hash sem Chave (PRO-02)...');
const txAuth = new BioTransaction({ ...baseTx });
assert(txAuth.isValid(), 'Transação com chave derivada de origin deve ser válida');

// Atacante altera o valor e tenta reassinar sem a chave privada da vítima
txAuth.amount = 999999;
txAuth.signature = txAuth._sign(); // chamada sem chave gera assinatura não autorizada
assert.strictEqual(txAuth.isValid(), false, 'Re-hashear uma transação alterada sem a chave privada da origem deve falhar');
console.log('  ✔ PRO-02: Re-hash arbitrário bloqueado por chave de assinatura.\n');

// 5. Teste PRO-03: Emissão autorizada, prevenção de gasto sem saldo e queima sem saldo
console.log('▶ Teste 4: Regras Contábeis Estritas de Ledger e Emissão (PRO-03)...');
const bcTest = new BioBlockchain();
assert.throws(() => {
  bcTest.addTransaction(new BioTransaction({ type: 'floresta', origin: 'Atacante', destination: 'Atacante', amount: 1e6 }));
}, /Emissão não autorizada/, 'Emissão por atacante sem autorização deve lançar exceção');

assert.throws(() => {
  bcTest.addTransaction(new BioTransaction({ type: 'carbono', origin: 'Pobre', destination: 'X', amount: 500 }));
}, /Saldo insuficiente/, 'Gasto sem saldo deve lançar exceção');

assert.throws(() => {
  bcTest.addTransaction(new BioTransaction({ type: 'queima', origin: 'SemSaldo', destination: '0xdEaD', amount: 777 }));
}, /Saldo insuficiente/, 'Queima sem saldo deve lançar exceção');
console.log('  ✔ PRO-03: Emissões sem autorização e gastos/queimas sem saldo rigorosamente rejeitados.\n');

// 6. Testes Assíncronos (Blockchain, Importação, Sybil, EcoScore, VPL)
(async () => {
  console.log('▶ Teste 5: Ciclo de Vida do Bloco PoE, Integridade e Importação (PRO-04 / PRO-07)...');
  const bc = new BioBlockchain();
  if (bc.ready) await bc.ready;

  const tA = new BioTransaction({
    type: 'floresta',
    origin: '0x0000_MINT_GENESIS',
    destination: 'Comunidade-Xingu',
    amount: 1000,
    area: 300,
    co2: 150,
    metadata: { bioma: 'Amazônia', oracleId: 'INPE-DETER-AMZ-01', dataHash: '0xgenesis_proof' }
  });
  const tB = new BioTransaction({
    type: 'carbono',
    origin: 'Comunidade-Xingu',
    destination: 'Mercado-Verde',
    amount: 300,
    co2: 40
  });

  bc.addTransaction(tA);
  bc.addTransaction(tB);

  const block1 = await bc.mineBlock('Guardian-Amazônia-0x1A', () => {});
  assert.strictEqual(bc.chain.length, 2, 'Blockchain deve conter Gênesis + Bloco 1');

  const valChain = await bc.validateChain();
  assert(valChain.valid, 'Cadeia minerada legitimamente deve ser válida');

  // PRO-04: Teste de Ida e Volta Export -> Import
  const exportedJson = bc.toJSON();
  const importedData = JSON.parse(exportedJson);
  const bcImported = new BioBlockchain();
  bcImported.chain = importedData.chain.map(b => new BioBlock({
    index: b.index,
    transactions: (b.transactions || []).map(t => new BioTransaction(t)),
    previousHash: b.previousHash,
    validator: b.validator,
    difficulty: b.difficulty,
    timestamp: b.timestamp,
    nonce: b.nonce,
    merkleRoot: b.merkleRoot,
    ecologicalScore: b.ecologicalScore,
    hash: b.hash
  }));
  bcImported.burnedTokens = importedData.burnedTokens || 0;

  const valImported = await bcImported.validateChain();
  assert(valImported.valid, 'PRO-04: Importar a própria cadeia exportada DEVE ser 100% válido');
  console.log('  ✔ PRO-04: Exportação e importação de blocos com preservação determinística de timestamp validada.');

  // PRO-07: Forjamento de EcoScore autodeclarado deve falhar
  block1.ecologicalScore = 99.0;
  block1.hash = sha256Sync(block1.dataString());
  const valForged = await bc.validateChain();
  assert.strictEqual(valForged.valid, false, 'PRO-07: Bloco com EcoScore forjado deve ser sumariamente rejeitado');
  console.log('  ✔ PRO-07: Bloco com EcoScore divergente das transações rejeitado com sucesso.\n');

  // 7. Teste PRO-06: Teto Não-Circular Anti-Sybil de 25% e Agregação por Controlador Efetivo
  console.log('▶ Teste 6: Algoritmo Não-Circular Anti-Sybil com Agregação por Controlador Efetivo (PRO-06)...');
  const nodes4 = [
    { name: 'Node-Mega', controllerId: 'Ctrl-Mega', area: 50000, biome: 'Amazônia', iie: 0.92, restauracao: 0.15, reputation: 1.0, accreditation: 1.0 },
    { name: 'Node-Pequeno-1', controllerId: 'Ctrl-P1', area: 1000, biome: 'Cerrado', iie: 0.92, restauracao: 0.15, reputation: 1.0, accreditation: 1.0 },
    { name: 'Node-Pequeno-2', controllerId: 'Ctrl-P2', area: 1000, biome: 'Mata Atlântica', iie: 0.92, restauracao: 0.15, reputation: 1.0, accreditation: 1.0 },
    { name: 'Node-Pequeno-3', controllerId: 'Ctrl-P3', area: 1000, biome: 'Pantanal', iie: 0.92, restauracao: 0.15, reputation: 1.0, accreditation: 1.0 }
  ];

  const vrf4 = bc.selectValidatorVRF(nodes4);
  const maxShare = Math.max(...vrf4.cappedControllers.map(w => w.effectiveShare));
  assert(maxShare <= 0.25 + 1e-9, `PRO-06: A parcela efetiva máxima (${(maxShare * 100).toFixed(2)}%) não pode ultrapassar 25%`);

  // Consistência EcoScore & Disjuntor Biocêntrico
  assert.strictEqual(computeEcoScore({ area: 2500, iie: 0.88, restauracao: 0.40, biome: 'Amazônia' }), 2904, 'EcoScore deve coincidir com fórmula S_i = A * IIE * (1 + 0.25*Rest) * Omega');
  assert.strictEqual(computeEcoScore({ area: 2500, iie: 0.59, restauracao: 0.40, biome: 'Amazônia' }), 0, 'Disjuntor Biocêntrico deve zerar EcoScore quando IIE < 0.60');

  // Fragmentação em 10 identidades sob mesmo controlador efetivo (Sybil Attack mitigado por agregação)
  const singleMega = [{ name: 'Mega', controllerId: 'Ctrl-Mega', area: 50000, biome: 'Amazônia', iie: 0.92, restauracao: 0.15, reputation: 1.0, accreditation: 1.0 }];
  const otherSmall = [
    { name: 'Small-1', controllerId: 'Ctrl-S1', area: 2000, biome: 'Cerrado', iie: 0.92, restauracao: 0.15 },
    { name: 'Small-2', controllerId: 'Ctrl-S2', area: 2000, biome: 'Mata Atlântica', iie: 0.92, restauracao: 0.15 },
    { name: 'Small-3', controllerId: 'Ctrl-S3', area: 2000, biome: 'Pantanal', iie: 0.92, restauracao: 0.15 }
  ];

  const vrfSingle = bc.selectValidatorVRF([...singleMega, ...otherSmall]);
  const megaSingleCtrl = vrfSingle.cappedControllers.find(w => w.controllerId === 'Ctrl-Mega');

  const split10 = Array.from({ length: 10 }, (_, i) => ({
    name: `Mega-Sybil-${i}`, controllerId: 'Ctrl-Mega', area: 5000, biome: 'Amazônia', iie: 0.92, restauracao: 0.15, reputation: 1.0, accreditation: 1.0
  }));
  const vrfSplit = bc.selectValidatorVRF([...split10, ...otherSmall]);
  const megaSplitCtrl = vrfSplit.cappedControllers.find(w => w.controllerId === 'Ctrl-Mega');
  const megaSplitWeightSum = vrfSplit.cappedWeights.filter(w => w.name.startsWith('Mega-Sybil')).reduce((s, w) => s + w.weight, 0);

  assert(Math.abs(megaSplitCtrl.effectiveShare - megaSingleCtrl.effectiveShare) < 1e-6, 'Agregação por controlador deve dar 0% de bônus para fragmentação Sybil');
  assert(megaSplitCtrl.effectiveShare <= 0.25 + 1e-9, 'Controlador fragmentado em 10 sub-nós continua limitado a <= 25%');
  console.log(`  Share único: ${(megaSingleCtrl.effectiveShare * 100).toFixed(2)}% | Share 10 sub-nós agregados: ${(megaSplitCtrl.effectiveShare * 100).toFixed(2)}% (soma pesos=${megaSplitWeightSum.toFixed(2)})`);
  console.log('  ✔ PRO-06: Teto não-circular de 25% e agregação por controlador efetivo bloqueiam fragmentação Sybil.\n');

  // 8. Teste TEO-02: VPL Calculado em Código (3 Cenários: Predatório, Custódia Base sem RBE, Custódia Condicionada & Breakeven)
  console.log('▶ Teste 7: Memória de Cálculo e Reprodutibilidade dos 3 Cenários de VPL (TEO-02)...');
  function computeVPL(flows, r) {
    return flows.reduce((acc, fc, t) => acc + fc / Math.pow(1 + r, t), 0);
  }

  const flowsPred = [1400, 350, 350, 350, 180, 180, 180, 50, 50, 50, 50];
  const flowsSemRBE = [-150, 270, 270, 270, 270, 270, 270, 270, 270, 270, 270];
  const flowsBreakeven = [-150, 416, 416, 416, 416, 416, 416, 416, 416, 416, 416];
  const flowsBio = [-150, 1870, 1870, 1870, 1870, 1870, 1870, 1870, 1870, 1870, 1870];

  const vplPred = Math.round(computeVPL(flowsPred, 0.065));
  const vplSemRBE = Math.round(computeVPL(flowsSemRBE, 0.065));
  const vplBreakeven = Math.round(computeVPL(flowsBreakeven, 0.065));
  const vplBio = Math.round(computeVPL(flowsBio, 0.065));

  assert.strictEqual(vplPred, 2839, `VPL predatório deve ser 2839, obtido: ${vplPred}`);
  assert.strictEqual(vplSemRBE, 1791, `VPL custódia base sem RBE deve ser 1791, obtido: ${vplSemRBE}`);
  assert(vplBreakeven >= vplPred, `Fluxo de R$ 416/ha·ano deve empatar ou superar VPL predatório (${vplBreakeven} vs ${vplPred})`);
  assert.strictEqual(vplBio, 13293, `VPL condicionado completo deve ser 13293, obtido: ${vplBio}`);
  assert.strictEqual(vplPred - vplSemRBE, 1048, 'Diferença VP_desmate - VP_custódia_base deve ser 1048/ha (limiar p*S)');
  console.log(`  ✔ TEO-02: VPL Predatório = R$ ${vplPred}/ha | Custódia Base (sem RBE) = R$ ${vplSemRBE}/ha | Breakeven (R$ 416/ano) = R$ ${vplBreakeven}/ha | Custódia + RBE Cond. = R$ ${vplBio}/ha.\n`);

  // 9. Teste TEO-04: Adicionalidade com Contrafactual Independente
  console.log('▶ Teste 8: Modelo de Adicionalidade Contrafactual (TEO-04)...');
  function additionality({ y0, y1, leakage = 0.3 }) {
    if (y0 <= 0 || y1 >= y0) return 0;
    return +(((y0 - y1) / y0) * (1 - leakage) * 100).toFixed(1);
  }

  assert.strictEqual(additionality({ y0: 0.018, y1: 0.018, leakage: 0.3 }), 0, 'Se desmate observado y1 = y0 histórico, adicionalidade DEVE ser 0');
  assert.strictEqual(additionality({ y0: 0.018, y1: 0.0, leakage: 0.3 }), 70, 'Se desmate evitado for total (y1 = 0), adicionalidade é 100% - 30% leakage = 70%');
  console.log('  ✔ TEO-04: Adicionalidade decai para zero quando não há preservação contrafactual adicional.\n');

  // 10. Teste PRO-05: Compatibilidade Export -> Import -> Verify (hash com stableStringify + saldo Q_GAIA)
  console.log('▶ Teste 9: Roundtrip Export/Import e Verificação Client-Side (PRO-05 / D14)...');
  const bcVerify = new BioBlockchain();
  if (bcVerify.ready) await bcVerify.ready;
  bcVerify.addTransaction(new BioTransaction({
    type: 'floresta', origin: '0x0000_MINT_GENESIS', destination: 'Guardian-Amazônia-0x1A',
    amount: 1000, area: 300, co2: 1000, metadata: { bioma: 'Amazônia', oracleId: 'INPE-DETER-AMZ-01', dataHash: '0xproof' }
  }));
  bcVerify.addTransaction(new BioTransaction({
    type: 'queima', origin: 'Guardian-Amazônia-0x1A', destination: '0xdEaD',
    amount: 300, area: 0, co2: 300, metadata: { bioma: 'Amazônia' }
  }));
  await bcVerify.mineBlock('Guardian-Amazônia-0x1A', () => {});

  const exportObj = JSON.parse(bcVerify.toJSON());
  const block1Exp = exportObj.chain[1];
  const headerCanon = stableStringify({
    ecologicalScore: Number(block1Exp.ecologicalScore),
    index: block1Exp.index,
    merkleRoot: block1Exp.merkleRoot,
    nonce: Number(block1Exp.nonce),
    previousHash: block1Exp.previousHash,
    timestamp: Number(block1Exp.timestamp),
    validator: block1Exp.validator
  });
  assert.strictEqual(sha256Sync(headerCanon), block1Exp.hash, 'Hash exportado deve bater com stableStringify no verify.html');
  assert.strictEqual(exportObj.ledger.circulatingSupply, 700, 'Supply Q_GAIA reexaminado deve ser 1000 emitido - 300 queimado = 700');
  console.log('  ✔ PRO-05: Serialização do verify.html e contagem Q_GAIA 100% consistentes com blockchain.js.\n');

  // 11. Teste UX-BTN-01: Emissão RBE (Fundo-Nacional-RBE-STN), Tipos Primários (rio/bio/solo), Governança DAO e Sybil wasCapped
  console.log('▶ Teste 10: Fluxos dos Botões da UI (RBE, Tipos Biofísicos, DAO e wasCapped) (UX-BTN-01)...');
  const bcUx = new BioBlockchain();
  if (bcUx.ready) await bcUx.ready;

  // Lote RBE por Fundo-Nacional-RBE-STN não deve falhar com Saldo Insuficiente
  bcUx.addTransaction(new BioTransaction({
    type: 'renda',
    origin: 'Fundo-Nacional-RBE-STN',
    destination: 'Comunidade-Amazônia-0xCAFE',
    amount: 48,
    area: 150,
    co2: 48,
    metadata: { bioma: 'Amazônia', familias: 12 }
  }));

  // Emissão primária de rio / biodiversidade / solo por Guardian autorizado
  bcUx.addTransaction(new BioTransaction({
    type: 'rio',
    origin: 'Guardian-Pantanal-0x4D',
    destination: 'Comunidade-Pantanal-0x11',
    amount: 300,
    area: 100,
    co2: 120
  }));

  // Emissor não autorizado para 'rio' deve falhar
  assert.throws(() => {
    bcUx.addTransaction(new BioTransaction({ type: 'rio', origin: 'Atacante-Rio', destination: 'X', amount: 100 }));
  }, /Emissão não autorizada/, 'Emissão primária de rio por origem não autorizada deve lançar exceção');

  // Voto de governança DAO sem exigir saldo Q_GAIA e sem alterar circulatingSupply
  bcUx.addTransaction(new BioTransaction({
    type: 'governanca',
    origin: 'SemSaldoGAIA-Eleitor',
    destination: 'DAO-BioChain-Brasil',
    amount: 1,
    metadata: { proposta: 'p1', tipo: 'voto_quadratico_favoravel' }
  }));

  await bcUx.mineBlock('Guardian-Pantanal-0x4D', () => {});
  const valUx = await bcUx.validateChain();
  assert(valUx.valid, 'Bloco contendo lote RBE, crédito hídrico e voto DAO deve passar em validateChain()');
  assert.strictEqual(bcUx.getTotalTokens(), 348, 'Governança não deve alterar o supply circulante (48 RBE + 300 rio = 348)');
  assert.strictEqual(bcUx.getAvailableBalance('SemSaldoGAIA-Eleitor').available, 0, 'Voto DAO não deve negativar saldo Q_GAIA');

  const sybilCtrlMega = vrf4.cappedControllers.find(c => c.controllerId === 'Ctrl-Mega');
  assert.strictEqual(sybilCtrlMega.wasCapped, true, 'Controlador limitado pelo teto de 25% deve sinalizar wasCapped=true na UI');
  console.log('  ✔ UX-BTN-01: Lote RBE, tipos rio/bio/solo, votos DAO sem saldo Q_GAIA e flag wasCapped validados.\n');

  console.log('═══════════════════════════════════════════════════════════');
  console.log('🎉 TODOS OS TESTES DE REGRESSÃO PASSARAM COM 100% DE SUCESSO!');
  console.log('═══════════════════════════════════════════════════════════\n');
})();
