import data from './flights.generated.json';
import { venueFromData, type FlightData, type Venue } from './puzzle';

/** Daily flights, generated offline by tools/generate.ts and checked by tools/verify.ts. */
export const FLIGHTS = data as unknown as FlightData[];
export const VENUE_COUNT = FLIGHTS.length;

const cache = new Map<number, Venue>();
export const venueAt = (index: number): Venue => {
  const i = ((index % VENUE_COUNT) + VENUE_COUNT) % VENUE_COUNT;
  let v = cache.get(i);
  if (!v) {
    v = venueFromData(FLIGHTS[i]!, i);
    cache.set(i, v);
  }
  return v;
};
