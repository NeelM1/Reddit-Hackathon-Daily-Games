import { context, reddit } from '@devvit/web/server';
import { dayNumber, formatDayShort, type DayKey } from '../../shared/date';
import { generateTrack } from '../../shared/track';
import { biomeForDay } from '../../shared/biomes';
import { postIdForDay, rememberPost } from './store';

const describeTrack = (day: DayKey): string => {
  const track = generateTrack(day);
  const count = (type: string) => track.pieces.filter((p) => p.type === type).length;
  const parts: string[] = [];
  const hairpins = count('hairpin');
  const sweepers = count('sweeper');
  const chicanes = count('chicane');
  if (hairpins) parts.push(`${hairpins} hairpin${hairpins > 1 ? 's' : ''}`);
  if (sweepers) parts.push(`${sweepers} sweeper${sweepers > 1 ? 's' : ''}`);
  if (chicanes) parts.push(`${chicanes} chicane${chicanes > 1 ? 's' : ''}`);
  if (track.offCamber.some((v) => v === 1)) parts.push('an off-camber bend');
  if (track.surface.some((v) => v === 1)) parts.push('sand drifts across the road');
  return `${Math.round(track.finishS - track.startS)} m of canyon road with ${parts.join(', ')}`;
};

/** Plain-Markdown version of the post for Old Reddit, search, and screen readers. */
const textFallback = (day: DayKey): string =>
  [
    `**Downshift #${dayNumber(day)} · ${formatDayShort(day)}**`,
    '',
    `Today's track: ${describeTrack(day)}, through the ${biomeForDay(day).name}. Everyone in the community drives the same track and world, generated from today's date.`,
    '',
    'How to play:',
    '',
    '- Hold **▲ / W** to accelerate and **◄ ► / A D** to steer. **▼ / S** brakes and reverses.',
    '- Hold **Space** (or the HANDBRAKE bar on mobile) to break traction and drift through corners.',
    '- The timer starts on your first input. **R** puts you back on the road, **F** restarts instantly, **C** changes camera, **G** hides ghosts.',
    '- Race the ghost cars of other players, set your fastest time, and climb the daily leaderboard.',
    '',
    'A new track appears every day at 00:00 UTC, when the Paddock Recap announces the podium.',
    '',
    'Open this post in the Reddit app or on new Reddit to drive.',
  ].join('\n');

export const createDailyPost = async (day: DayKey): Promise<string> => {
  const existing = await postIdForDay(day);
  if (existing) return existing;
  const subredditName = context.subredditName;
  if (!subredditName) throw new Error('subredditName missing from context');
  const post = await reddit.submitCustomPost({
    subredditName,
    title: `Downshift #${dayNumber(day)} · ${formatDayShort(day)} · Daily drift time trial`,
    entry: 'default',
    postData: { day },
    textFallback: { text: textFallback(day) },
  });
  await rememberPost(day, post.id);
  return post.id;
};
