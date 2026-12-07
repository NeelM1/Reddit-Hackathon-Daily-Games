import { requestExpandedMode } from '@devvit/web/client';
import { bestForDay, dayNumber, startForDay, TARGET } from '../shared/ladder';
import { connect, pickDay } from './backend';

const day = pickDay();
const $ = (s: string) => document.querySelector<HTMLElement>(s)!;

const row = (w: string) =>
  `<div class="row">${[...w].map((c, i) => `<div class="tile${c === TARGET[i] ? ' hit' : ''}">${c}</div>`).join('')}</div>`;

$('#num').textContent = `#${dayNumber(day)} · best ladder: ${bestForDay(day)} guesses`;
$('#ladder').innerHTML = `${row(startForDay(day))}<span class="arrow">→</span>${row(TARGET)}`;

$('#play').addEventListener('click', (e) => requestExpandedMode(e, 'game', { title: `Reddle #${dayNumber(day)}` }));

void connect(day).then(({ state }) => {
  const { game, community } = state;
  if (game.done) {
    $('#play').textContent = 'See results';
    $('#meta').textContent = `You climbed it in ${game.guesses.length} guesses.`;
  } else if (game.guesses.length) {
    $('#play').textContent = 'Keep climbing';
    $('#meta').textContent = `${game.guesses.length} guesses in. You're at ${game.guesses.at(-1)}.`;
  } else if (community.players) {
    $('#meta').textContent = `${community.solved} of ${community.players} players have reached REDDIT today.`;
  } else {
    $('#meta').textContent = 'Change, add, or remove one letter at a time.';
  }
});
