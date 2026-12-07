import { expect, it } from 'vitest';
import { appRouter } from './trpc';

it('builds the tRPC router without reserved procedure names', () => {
  expect(Object.keys(appRouter._def.procedures)).toContain('guess.pickSide');
});
