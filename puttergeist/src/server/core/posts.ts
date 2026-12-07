import { context, reddit } from '@devvit/web/server';
import { dayNumber, formatDay, type DayKey } from '../../shared/date';
import { buildCourse, generateCourse, type Course, type HoleSpec } from '../../shared/course';
import { postIdForDay, rememberPost } from './store';

export const describeHole = (course: Course): string => {
  const bits: string[] = [];
  if (course.windmill) bits.push('a windmill guarding the tunnel');
  if (course.water.length) bits.push('a brook with one narrow footbridge');
  if (course.bumpers.length) bits.push(`${course.bumpers.length} bumper post${course.bumpers.length > 1 ? 's' : ''}`);
  if (course.mounds.length > 1) bits.push('a grassy mound');
  if (course.sand.length) bits.push(`${course.sand.length} sand trap${course.sand.length > 1 ? 's' : ''}`);
  const turns = course.cells.filter((c) => c.toPrev !== null && c.toNext !== null && (c.toPrev + 2) % 4 !== c.toNext).length;
  const shape = `${turns} bend${turns === 1 ? '' : 's'}`;
  return bits.length ? `${shape}, ${bits.join(', ')}` : shape;
};

/** Plain-Markdown version of the post for Old Reddit, search and screen readers. */
const textFallback = (day: DayKey): string => {
  const course = generateCourse(day);
  return [
    `**Puttergeist #${dayNumber(day)} · ${course.name} · Par ${course.par}**`,
    '',
    `${formatDay(day)}. Today's hole floats on a little island: ${describeHole(course)}. Everyone plays the same hole, generated from the date.`,
    '',
    'How to play:',
    '',
    '- Press anywhere, pull back, and release to putt. Pull further for more power.',
    '- Fewest strokes wins; the clock breaks ties. Water costs a penalty stroke.',
    "- Every other golfer's best round plays alongside yours as a ghost ball.",
    '- Replay as often as you like. Your best round counts and a new hole appears at 00:00 UTC.',
    '',
    'Open this post in the Reddit app or on new Reddit to play.',
  ].join('\n');
};

export const createDailyPost = async (day: DayKey): Promise<string> => {
  const existing = await postIdForDay(day);
  if (existing) return existing;
  const subredditName = context.subredditName;
  if (!subredditName) throw new Error('subredditName missing from context');
  const course = generateCourse(day);
  const post = await reddit.submitCustomPost({
    subredditName,
    title: `Puttergeist #${dayNumber(day)} · ${course.name} · Par ${course.par}`,
    entry: 'default',
    postData: { day },
    textFallback: { text: textFallback(day) },
  });
  await rememberPost(day, post.id);
  return post.id;
};

const holeFallback = (course: Course, author: string): string =>
  [
    `**${course.name} · Par ${course.par}** · a Puttergeist hole built by u/${author}`,
    '',
    `A player-made mini-golf hole on a floating island: ${describeHole(course)}.`,
    '',
    '- Press anywhere, pull back, and release to putt. Pull further for more power.',
    '- Fewest strokes wins; the clock breaks ties. Water costs a penalty stroke.',
    "- Every other golfer's best round on this hole plays beside yours as a ghost ball.",
    '',
    'Open this post in the Reddit app or on new Reddit to play, or build your own hole from any Puttergeist post.',
  ].join('\n');

/**
 * Post a player's hole. It goes up under their own account (they pressed "Post" knowing that);
 * if Reddit refuses the user action, e.g. an unapproved app version, the app account posts it with credit.
 */
export const createHolePost = async (id: string, spec: HoleSpec, author: string): Promise<{ postId: string; asUser: boolean }> => {
  const subredditName = context.subredditName;
  if (!subredditName) throw new Error('subredditName missing from context');
  const course = buildCourse(spec, `h-${id}`);
  const base = {
    subredditName,
    entry: 'default',
    postData: { hole: id },
    textFallback: { text: holeFallback(course, author) },
  } as const;
  try {
    const post = await reddit.submitCustomPost({
      ...base,
      title: `⛳ ${course.name} · Par ${course.par} · a Puttergeist hole`,
      runAs: 'USER',
      userGeneratedContent: { text: `${course.name}: a mini-golf hole built in Puttergeist. ${describeHole(course)}.` },
    });
    return { postId: post.id, asUser: true };
  } catch (error) {
    console.warn('[hole] user post refused, posting as app', error instanceof Error ? error.message : error);
    const post = await reddit.submitCustomPost({ ...base, title: `⛳ ${course.name} · Par ${course.par} · built by u/${author}` });
    return { postId: post.id, asUser: false };
  }
};
