import { redis } from '@devvit/web/server';
import { cardAt, drawCardId } from '../../shared/deck';
import { spinTarget } from '../../shared/scoring';
import type { DraftView } from '../../shared/types';
import { keys } from './keys';

const DRAFT_TTL_MS = 2 * 60 * 60 * 1000;

type DraftRecord = {
  cardId: number;
  target: number;
};

const toView = (record: DraftRecord): DraftView => ({
  cardId: record.cardId,
  sides: cardAt(record.cardId).sides,
  target: record.target,
});

const save = async (username: string, record: DraftRecord) => {
  await redis.set(keys.draft(username), JSON.stringify(record), {
    expiration: new Date(Date.now() + DRAFT_TTL_MS),
  });
};

export const draftGet = async (
  username: string
): Promise<DraftRecord | null> => {
  const raw = await redis.get(keys.draft(username));
  if (!raw) return null;
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    'cardId' in parsed &&
    'target' in parsed &&
    typeof parsed.cardId === 'number' &&
    typeof parsed.target === 'number'
  ) {
    return { cardId: parsed.cardId, target: parsed.target };
  }
  return null;
};

export const draftOpen = async (
  username: string,
  random: () => number = Math.random
): Promise<DraftView> => {
  const existing = await draftGet(username);
  if (existing) return toView(existing);
  const record = { cardId: drawCardId(random()), target: spinTarget(random()) };
  await save(username, record);
  return toView(record);
};

export const draftNewCard = async (
  username: string,
  random: () => number = Math.random
): Promise<DraftView> => {
  const existing = await draftGet(username);
  const record = existing
    ? {
        cardId: drawCardId(random(), [existing.cardId]),
        target: existing.target,
      }
    : { cardId: drawCardId(random()), target: spinTarget(random()) };
  await save(username, record);
  return toView(record);
};

export const draftConsume = async (
  username: string
): Promise<DraftRecord | null> => {
  const record = await draftGet(username);
  if (record) await redis.del(keys.draft(username));
  return record;
};
