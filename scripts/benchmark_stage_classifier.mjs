import { performance } from 'node:perf_hooks';
import { classifySpanishStage } from '../web/js/domain/stageClassifier.js';

const BASE_SAMPLES = [
  'hola', 'el tiempo', 'caminar', 'la casa', 'hablo', 'comía', 'saldré', 'tendría',
  'que venga', 'si pudiera', 'a pesar de todo', 'más vale tarde que nunca',
  'el freno de mano', 'el diagnóstico médico', 'el miedo', 'el oeste',
  'el asalto', 'el salto', 'la tarea', 'traer', 'noble', 'nube',
  'por supuesto', 'de vez en cuando', 'en cuanto a', 'sin embargo',
  'caminando', 'he comido', 'fue hecho', 'es decir',
];

const BATCH_SIZE = 300;
const samples = Array.from({ length: BATCH_SIZE }, (_, i) => {
  const base = BASE_SAMPLES[i % BASE_SAMPLES.length];
  return {
    spanishText: base,
    entryType: base.split(' ').length >= 3 ? 'PHRASE' : 'WORD',
  };
});

// Cold run
const coldStart = performance.now();
const dist = new Map();
for (const sample of samples) {
  const res = classifySpanishStage(sample);
  const stage = typeof res === 'number' ? res : res?.stage ?? res?.priorityStage ?? -1;
  dist.set(stage, (dist.get(stage) || 0) + 1);
}
const coldMs = performance.now() - coldStart;

// Warm median over 5 runs
const warmRuns = [];
for (let r = 0; r < 5; r++) {
  const t0 = performance.now();
  for (const sample of samples) classifySpanishStage(sample);
  warmRuns.push(performance.now() - t0);
}
warmRuns.sort((a, b) => a - b);
const warmMedianMs = warmRuns[Math.floor(warmRuns.length / 2)];

console.log(
  JSON.stringify(
    {
      benchmark: 'BUG-07 classifySpanishStage',
      batchSize: BATCH_SIZE,
      coldTotalMs: Number(coldMs.toFixed(2)),
      coldPerItemUs: Number(((coldMs * 1000) / BATCH_SIZE).toFixed(1)),
      warmMedianTotalMs: Number(warmMedianMs.toFixed(2)),
      warmPerItemUs: Number(((warmMedianMs * 1000) / BATCH_SIZE).toFixed(1)),
      distinctStagesAssigned: dist.size,
    },
    null,
    2
  )
);
