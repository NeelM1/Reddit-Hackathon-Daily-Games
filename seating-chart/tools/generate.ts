import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generateFlight, TITLES } from '../src/shared/generate';
import type { FlightData } from '../src/shared/puzzle';

/**
 * npm run generate              -> all flights, one process
 * tsx tools/generate.ts 0 10    -> flights [0, 10) into tools/.parts (for parallel runs)
 * tsx tools/generate.ts merge   -> join the parts into src/shared/flights.generated.json
 */
const PARTS = fileURLToPath(new URL('./.parts/', import.meta.url));
const OUT = fileURLToPath(new URL('../src/shared/flights.generated.json', import.meta.url));

if (process.argv[2] === 'merge') {
  const all: FlightData[] = [];
  for (const f of readdirSync(PARTS).filter((x) => x.endsWith('.json')).sort((a, b) => parseInt(a) - parseInt(b))) {
    all.push(...(JSON.parse(readFileSync(PARTS + f, 'utf8')) as FlightData[]));
  }
  writeFileSync(OUT, JSON.stringify(all));
  console.log(`merged ${all.length} flights`);
  process.exit(0);
}

const from = Number(process.argv[2] ?? 0);
const to = Number(process.argv[3] ?? TITLES.length);
const flights: FlightData[] = [];
const t0 = Date.now();
for (let i = from; i < to; i++) {
  const { flight, stats } = generateFlight(i);
  flights.push(flight);
  console.log(
    `${String(i + 1).padStart(2, '0')} ${flight.title.padEnd(36)} riders=${flight.riders.length} solutions=${flight.solutions} optimal=${flight.optimal} par=${flight.par} attempts=${stats.attempts} ${stats.ms}ms`,
  );
}
if (from === 0 && to === TITLES.length) writeFileSync(OUT, JSON.stringify(flights));
else {
  mkdirSync(PARTS, { recursive: true });
  writeFileSync(`${PARTS}${from}.json`, JSON.stringify(flights));
}
console.log(`wrote ${flights.length} flights in ${Date.now() - t0} ms`);
