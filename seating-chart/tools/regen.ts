import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generateFlight } from '../src/shared/generate';
import type { FlightData } from '../src/shared/puzzle';

/** tsx tools/regen.ts <cabinIndex> : regenerate every flight that uses that cabin. */
const OUT = fileURLToPath(new URL('../src/shared/flights.generated.json', import.meta.url));
const cabin = Number(process.argv[2]);
const flights = JSON.parse(readFileSync(OUT, 'utf8')) as FlightData[];
flights.forEach((f, i) => {
  if (f.cabin !== cabin) return;
  const { flight, stats } = generateFlight(i, 0x5ea7c0de + 977);
  flights[i] = flight;
  console.log(`${i + 1} ${flight.title} riders=${flight.riders.length} cabin=${flight.cabin} solutions=${flight.solutions} ${stats.ms}ms`);
});
writeFileSync(OUT, JSON.stringify(flights));
