import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApi, handleError } from '../src/server/api';
import { newProgress, readProgress, type GameStore, type SavedProgress } from '../src/server/game';

const root = fileURLToPath(new URL('../', import.meta.url));
const client = join(root, 'dist/client');
const directory = join(root, '.local');
const save = join(directory, 'progress.json');
mkdirSync(directory, { recursive: true });
const data = new Map<string, SavedProgress>(existsSync(save)
  ? Object.entries(JSON.parse(readFileSync(save, 'utf8')) as Record<string, unknown>)
    .map(([id, saved]) => [id, readProgress(JSON.stringify(saved))])
  : []);

function key(id: string, player: string): string {
  return `${id}:${player}`;
}

const store: GameStore = {
  async read(id, player) {
    return data.get(key(id, player)) ?? newProgress();
  },
  async update(id, player, change) {
    const idKey = key(id, player);
    const next = structuredClone(data.get(idKey) ?? newProgress());
    change(next);
    const snapshot = Object.fromEntries(data);
    snapshot[idKey] = next;
    writeFileSync(`${save}.tmp`, JSON.stringify(snapshot));
    renameSync(`${save}.tmp`, save);
    data.set(idKey, next);
    return next;
  },
};

const app = createApi({
  store,
  player(req, res) {
    const existing = req.headers.cookie?.match(/(?:^|;\s*)reddactle=([a-f0-9-]{36})(?:;|$)/)?.[1];
    if (existing) return existing;
    const id = randomUUID();
    res.cookie('reddactle', id, { httpOnly: true, sameSite: 'strict', maxAge: 365 * 86_400_000 });
    return id;
  },
});

app.get('/', (_req, res) => { res.sendFile(join(client, 'game.html')); });
app.use(express.static(client, { index: false }));
app.use(handleError);
const port = Number(process.env.REDDACTLE_PORT ?? 5173);
app.listen(port, '127.0.0.1', () => console.log(`Reddactle is running at http://127.0.0.1:${port}`));
