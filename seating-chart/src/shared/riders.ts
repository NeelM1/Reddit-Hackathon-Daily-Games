import type { Attr } from './layouts';
import type { RuleKind } from './rules';

/**
 * A trait is one possible rule for a passenger type. Relational traits name a tag;
 * the generator binds them to another passenger on the flight carrying that tag.
 * `{t}` in a line is replaced with the target's name.
 */
export interface Trait {
  k: RuleKind;
  attr?: Attr;
  tag?: string;
  line: string;
}

export interface RiderType {
  id: string;
  name: string;
  short: string;
  look: string;
  tags: string[];
  /** Passenger type that boards together with this one (couples, parent + kid). */
  partner?: string;
  traits: Trait[];
}

const want = (attr: Attr, line: string): Trait => ({ k: 'want', attr, line });
const hate = (attr: Attr, line: string): Trait => ({ k: 'hate', attr, line });
const rel = (k: RuleKind, tag: string, line: string): Trait => ({ k, tag, line });

export const RIDERS: RiderType[] = [
  {
    id: 'snorer', name: 'The Snorer', short: 'Snorer', look: 'buzz 2 brown beard olive', tags: ['noisy', 'sleepy'],
    traits: [want('window', 'The Snorer needs a window to lean on. And snore.'), hate('premium', 'The Snorer refuses premium. Saving for snore strips.'), want('backhalf', 'The Snorer wants the back half, where nobody can hear him. (They can.)')],
  },
  {
    id: 'sleeper', name: 'The Light Sleeper', short: 'Sleeper', look: 'long 2 grey scarf cream', tags: ['sleepy'],
    traits: [rel('avoid', 'noisy', 'The Light Sleeper won’t sit next to {t}. Needs eight hours in five.'), rel('far', 'baby', 'The Light Sleeper can’t be anywhere near {t}.'), hate('lav', 'The Light Sleeper won’t sit by the lavatory. The flushing.'), want('window', 'The Light Sleeper needs a window to lean on.')],
  },
  {
    id: 'baby', name: 'The Baby', short: 'Baby', look: 'baby 1 blond pacifier mustard', tags: ['baby', 'noisy', 'kid'], partner: 'newparent',
    traits: [rel('near', 'newparent', 'The Baby must sit right next to {t}.'), want('front', 'The Baby needs row 1. That’s where the bassinet clips on.'), hate('exit', 'The Baby can’t sit in an exit row. Regulations.')],
  },
  {
    id: 'newparent', name: 'The New Parent', short: 'New Parent', look: 'bun 3 brown earring coral', tags: ['parent', 'newparent'],
    traits: [want('aisle', 'The New Parent needs the aisle. Diaper runs.'), want('fronthalf', 'The New Parent wants the front half. Deplane first, nap later.'), hate('exit', 'The New Parent can’t take the exit row with a baby.')],
  },
  {
    id: 'toddler', name: 'The Toddler', short: 'Toddler', look: 'baby 3 ink pacifier sage', tags: ['kid', 'noisy'], partner: 'mom',
    traits: [rel('near', 'mom', 'The Toddler must sit right next to {t}.'), want('window', 'The Toddler needs a window. Clouds are the whole point.'), hate('exit', 'The Toddler is too small for the exit row.')],
  },
  {
    id: 'mom', name: 'Mom', short: 'Mom', look: 'bob 1 brown pearls rose', tags: ['parent', 'mom'],
    traits: [want('aisle', 'Mom needs the aisle. She has a whole bag of snacks to deploy.'), rel('ahead', 'kicker', 'Mom must sit ahead of {t}. She refuses to be kicked again.'), hate('premium', 'Mom won’t pay for premium. Never has.')],
  },
  {
    id: 'kicker', name: 'The Seat Kicker', short: 'Kicker', look: 'bowl 2 brown none mustard', tags: ['kid', 'kicker', 'noisy'], partner: 'dad',
    traits: [rel('behind', 'business', 'The Seat Kicker must sit directly behind {t}. He picks his targets.'), rel('near', 'dad', 'The Seat Kicker must sit next to {t}. Supervision, allegedly.'), want('window', 'The Seat Kicker needs a window. Otherwise he gets bored. You don’t want him bored.'), hate('front', 'The Seat Kicker is banned from row 1. Nobody to kick there.')],
  },
  {
    id: 'dad', name: 'Dad', short: 'Dad', look: 'part 2 brown beard slate', tags: ['parent', 'dad'],
    traits: [rel('sameRow', 'mom', 'Dad must sit in the same row as {t}. Divide and conquer.'), want('aisle', 'Dad needs the aisle so he can stand up and stretch every 4 minutes.'), hate('middle', 'Dad refuses a middle seat. He has a back thing.'), want('backhalf', 'Dad wants the back half. Closer to the snack cart’s starting point.')],
  },
  {
    id: 'recliner', name: 'The Recliner', short: 'Recliner', look: 'part 1 grey glasses rust', tags: ['recliner'],
    traits: [rel('shield', 'kicker', 'The Recliner won’t have {t} directly behind them.'), hate('back', 'The Recliner refuses the last row. It doesn’t recline.'), want('window', 'The Recliner needs a window. Full recline, full view.')],
  },
  {
    id: 'tall', name: 'Tall Guy', short: 'Tall Guy', look: 'buzz 0 blond none olive', tags: ['tall', 'big'],
    traits: [want('exit', 'Tall Guy needs the exit row. Legroom or death.'), hate('middle', 'Tall Guy can’t do a middle seat. His knees would file a complaint.'), rel('notBehind', 'recliner', 'Tall Guy won’t sit directly behind {t}. Knees matter.')],
  },
  {
    id: 'nervous', name: 'The Nervous Flyer', short: 'Nervous', look: 'curly 1 ginger glasses sage', tags: ['nervous'],
    traits: [hate('window', 'The Nervous Flyer won’t sit by a window. Clouds are a lie.'), hate('wing', 'The Nervous Flyer must not see the wing. It wobbles.'), rel('near', 'pilot', 'The Nervous Flyer must sit next to {t}. Professional reassurance.'), want('aisle', 'The Nervous Flyer needs the aisle. Escape route.')],
  },
  {
    id: 'pilot', name: 'The Off-Duty Pilot', short: 'Pilot', look: 'part 3 ink tie slate', tags: ['pilot', 'staff'],
    traits: [want('fronthalf', 'The Off-Duty Pilot wants the front half. Can’t help it.'), hate('back', 'The Off-Duty Pilot refuses the last row. Professional pride.'), want('aisle', 'The Off-Duty Pilot needs the aisle, just in case.')],
  },
  {
    id: 'nurse', name: 'The Off-Duty Nurse', short: 'Nurse', look: 'bun 3 ink none sage', tags: ['staff'],
    traits: [rel('across', '*', 'The Off-Duty Nurse must sit across the aisle from {t}. Looked a bit pale.'), want('aisle', 'The Off-Duty Nurse needs the aisle. “Is there a nurse on board?” Yes.'), rel('near', 'sick', 'The Off-Duty Nurse must sit next to {t}. Keeping an eye on that cough.'), rel('sameRow', 'elder', 'The Off-Duty Nurse must sit in the same row as {t}.')],
  },
  {
    id: 'sneezer', name: 'The Sneezer', short: 'Sneezer', look: 'curly 1 blond scarf mustard', tags: ['sick', 'noisy'],
    traits: [want('lav', 'The Sneezer needs the lavatory row. Tissue supply.'), hate('premium', 'The Sneezer won’t sit in premium. Out of respect.'), want('window', 'The Sneezer needs a window to sneeze at.')],
  },
  {
    id: 'cougher', name: 'The Cougher', short: 'Cougher', look: 'bald 1 grey mustache rust', tags: ['sick', 'noisy'],
    traits: [want('backhalf', 'The Cougher wants the back half. He’s considerate like that.'), want('aisle', 'The Cougher needs the aisle. Water runs.'), hate('front', 'The Cougher won’t sit in row 1.')],
  },
  {
    id: 'germ', name: 'The Germaphobe', short: 'Germs', look: 'part 0 brown scarf cream', tags: ['germ'],
    traits: [rel('far', 'sick', 'The Germaphobe can’t be anywhere near {t}.'), hate('lav', 'The Germaphobe will not sit by the lavatory. Absolutely not.'), want('window', 'The Germaphobe needs a window. Fewer people touch it.')],
  },
  {
    id: 'influencer', name: 'The Influencer', short: 'Influencer', look: 'long 0 blond shades cream', tags: ['influencer', 'loud'],
    traits: [want('wing', 'The Influencer needs a window over the wing. Wing shots are content.'), want('window', 'The Influencer needs a window seat. Golden hour.'), hate('back', 'The Influencer refuses the last row. Bad lighting.')],
  },
  {
    id: 'photog', name: 'The Photographer', short: 'Photog', look: 'cap 1 ginger none olive', tags: ['camera'],
    traits: [want('wing', 'The Photographer needs a window over the wing. Long exposure.'), rel('avoid', 'shade', 'The Photographer won’t sit next to {t}. Shade wars.'), want('window', 'The Photographer needs a window seat.')],
  },
  {
    id: 'shade', name: 'The Shade Closer', short: 'Shade', look: 'bob 1 ginger glasses rose', tags: ['shade'],
    traits: [want('window', 'The Shade Closer needs a window. To close it.'), rel('otherSide', 'camera', 'The Shade Closer wants the other side of the aisle from {t}.'), hate('wing', 'The Shade Closer won’t sit by the wing. Too bright.')],
  },
  {
    id: 'exec', name: 'The Executive', short: 'Exec', look: 'part 1 grey tie ink', tags: ['business'],
    traits: [rel('sameSide', 'intern', 'The Executive must sit on the same side of the aisle as {t}.'), want('premium', 'The Executive demands a premium seat. Obviously.'), rel('avoid', 'kid', 'The Executive won’t sit next to {t}.'), rel('ahead', 'intern', 'The Executive must sit ahead of {t}. Hierarchy.')],
  },
  {
    id: 'intern', name: 'The Intern', short: 'Intern', look: 'bowl 2 brown headphones mustard', tags: ['intern', 'business'],
    traits: [rel('near', 'business', 'The Intern must sit next to {t}. Taking notes.'), want('middle', 'The Intern gets the middle seat. Company policy.'), rel('behind', 'business', 'The Intern must sit directly behind {t}. For the slides.'), hate('premium', 'The Intern is not allowed in premium.')],
  },
  {
    id: 'laptop', name: 'The Remote Worker', short: 'Remote', look: 'beanie 4 ink headphones olive', tags: ['business'],
    traits: [rel('avoid', 'chatty', 'The Remote Worker won’t sit next to {t}. Deadline.'), want('aisle', 'The Remote Worker needs the aisle. Elbow room for the laptop.'), hate('middle', 'The Remote Worker can’t open a laptop in a middle seat.')],
  },
  {
    id: 'chatty', name: 'The Chatterbox', short: 'Chatty', look: 'bun 2 white pearls mustard', tags: ['chatty', 'noisy'],
    traits: [rel('near', '*', 'The Chatterbox must sit right next to {t}. {t} doesn’t know it yet.'), want('middle', 'The Chatterbox wants a middle seat. Two audiences!'), rel('near', 'introvert', 'The Chatterbox must sit next to {t}. They will be best friends.'), hate('window', 'The Chatterbox won’t take a window. Only one person to talk to.')],
  },
  {
    id: 'introvert', name: 'The Introvert', short: 'Introvert', look: 'beanie 0 brown headphones ink', tags: ['introvert'],
    traits: [rel('sameSide', 'quiet', 'The Introvert wants the same side of the aisle as {t}. The quiet side.'), want('window', 'The Introvert needs a window. To stare into.'), rel('far', 'chatty', 'The Introvert can’t be anywhere near {t}.'), hate('middle', 'The Introvert refuses the middle seat. Two neighbors is two too many.')],
  },
  {
    id: 'gamer', name: 'The Gamer', short: 'Gamer', look: 'spiky 3 ink headphones teal', tags: ['noisy', 'teen'],
    traits: [rel('sameRow', 'teen', 'The Gamer must sit in the same row as {t}. Co-op mode.'), want('window', 'The Gamer needs a window seat. Glare-free corner.'), hate('front', 'The Gamer won’t sit in row 1. No tray table.'), want('backhalf', 'The Gamer wants the back half. Less judgment.')],
  },
  {
    id: 'guitar', name: 'The Musician', short: 'Musician', look: 'mohawk 2 pink shades mustard', tags: ['noisy', 'musician'],
    traits: [want('back', 'The Musician needs the last row. The guitar is in the closet behind it.'), want('aisle', 'The Musician needs the aisle. Guitar neck.'), rel('sameSide', 'fan', 'The Musician must sit on the same side as {t}.')],
  },
  {
    id: 'lia', name: 'Lia', short: 'Lia', look: 'long 3 ink flower coral', tags: ['couple'], partner: 'sam',
    traits: [rel('near', 'sam', 'Lia must sit right next to {t}. Honeymoon.'), want('window', 'Lia needs a window. Sunset photos.'), hate('back', 'Lia refuses the last row on her honeymoon.')],
  },
  {
    id: 'sam', name: 'Sam', short: 'Sam', look: 'part 1 brown bow ink', tags: ['couple', 'sam'],
    traits: [want('fronthalf', 'Sam wants the front half. He booked it that way. He didn’t.'), want('aisle', 'Sam needs the aisle. He’ll bring Lia snacks.'), hate('exit', 'Sam won’t take the exit row. Too much responsibility for a honeymoon.')],
  },
  {
    id: 'grandma', name: 'Grandma', short: 'Grandma', look: 'bun 0 white glasses sage', tags: ['elder'], partner: 'grandpa',
    traits: [rel('ahead', 'kid', 'Grandma must sit ahead of {t}. She’s had enough kicking for one lifetime.'), want('lav', 'Grandma needs a seat by the lavatory. Every 40 minutes.'), want('aisle', 'Grandma needs the aisle. Knees.'), hate('exit', 'Grandma can’t open an exit door. She’d try, though.')],
  },
  {
    id: 'grandpa', name: 'Grandpa', short: 'Grandpa', look: 'bald 2 white glasses rust', tags: ['elder', 'grandpa'],
    traits: [rel('sameRow', 'elder', 'Grandpa must sit in the same row as {t}. 54 years and counting.'), want('window', 'Grandpa needs a window. He’ll narrate.'), hate('exit', 'Grandpa can’t sit in the exit row.')],
  },
  {
    id: 'celeb', name: 'The Celebrity', short: 'Celebrity', look: 'part 1 blond shades ink', tags: ['celeb'],
    traits: [want('premium', 'The Celebrity demands premium. Contractually.'), rel('far', 'fan', 'The Celebrity can’t be anywhere near {t}.'), want('window', 'The Celebrity needs a window. Away from the aisle’s prying eyes.')],
  },
  {
    id: 'fan', name: 'The Superfan', short: 'Superfan', look: 'pony 4 ink bow coral', tags: ['fan'],
    traits: [rel('sameRow', '*', 'The Superfan must sit in the same row as {t}. Fan club recruitment.'), rel('behind', 'celeb', 'The Superfan must sit directly behind {t}. Just to breathe the same air.'), rel('sameRow', 'musician', 'The Superfan must sit in the same row as {t}.'), want('aisle', 'The Superfan needs the aisle. Autograph access.')],
  },
  {
    id: 'paparazzo', name: 'The Paparazzo', short: 'Paparazzo', look: 'cap 2 ink none olive', tags: ['camera', 'sus'],
    traits: [rel('across', '*', 'The Paparazzo must sit across the aisle from {t}. Could be somebody.'), rel('across', 'celeb', 'The Paparazzo must sit across the aisle from {t}. Best angle.'), want('aisle', 'The Paparazzo needs the aisle. Lens clearance.'), hate('premium', 'The Paparazzo can’t afford premium.')],
  },
  {
    id: 'durian', name: 'The Durian Guy', short: 'Durian', look: 'cap 0 ginger beard olive', tags: ['smelly'],
    traits: [want('back', 'The Durian Guy wants the last row. He knows.'), hate('premium', 'The Durian Guy is banned from premium.'), want('window', 'The Durian Guy needs a window. To crack it. He can’t.')],
  },
  {
    id: 'perfume', name: 'The Perfume Cloud', short: 'Perfume', look: 'top 3 ink pearls rose', tags: ['smelly'],
    traits: [hate('lav', 'The Perfume Cloud refuses the lavatory row. Competing scents.'), want('premium', 'The Perfume Cloud needs a premium seat. Room to spritz.'), want('aisle', 'The Perfume Cloud needs the aisle. Her aura needs space.')],
  },
  {
    id: 'sommelier', name: 'The Sommelier', short: 'Sommelier', look: 'part 4 grey monocle slate', tags: ['nose'],
    traits: [rel('far', 'smelly', 'The Sommelier can’t be anywhere near {t}. His nose is insured.'), want('premium', 'The Sommelier needs premium. The wine list.'), hate('lav', 'The Sommelier won’t sit by the lavatory.')],
  },
  {
    id: 'corgi', name: 'The Corgi', short: 'Corgi', look: 'ears 0 fur collar sage', tags: ['pet'], partner: 'dogmom',
    traits: [rel('near', 'dogmom', 'The Corgi must sit next to {t}. Emotional support goes both ways.'), want('window', 'The Corgi needs a window. Clouds to bark at.'), hate('exit', 'The Corgi cannot open an exit door. Too short.')],
  },
  {
    id: 'dogmom', name: 'The Dog Mom', short: 'Dog Mom', look: 'pony 1 brown earring teal', tags: ['dogmom'],
    traits: [want('aisle', 'The Dog Mom needs the aisle. Walkies.'), hate('premium', 'The Dog Mom won’t sit in premium. No dogs allowed. Rude.'), want('backhalf', 'The Dog Mom wants the back half, near the dog-friendly crew.')],
  },
  {
    id: 'allergic', name: 'The Allergic Guy', short: 'Allergic', look: 'part 2 ink glasses teal', tags: ['allergy'],
    traits: [rel('far', 'pet', 'The Allergic Guy can’t be anywhere near {t}.'), rel('otherSide', 'pet', 'The Allergic Guy needs the other side of the aisle from {t}.'), want('front', 'The Allergic Guy needs row 1. Fresh air from the cockpit. Probably.')],
  },
  {
    id: 'goat', name: 'The Goat', short: 'Goat', look: 'goat 0 white collar cream', tags: ['pet', 'smelly'], partner: 'farmer',
    traits: [rel('near', 'farmer', 'The Goat must sit next to {t}. It’s his goat.'), hate('front', 'The Goat is banned from row 1. Previous incidents.'), want('window', 'The Goat needs a window. Mountains.')],
  },
  {
    id: 'farmer', name: 'The Farmer', short: 'Farmer', look: 'beanie 2 grey beard olive', tags: ['farmer'],
    traits: [want('aisle', 'The Farmer needs the aisle. Long legs, longer stories.'), hate('premium', 'The Farmer won’t sit in premium. Waste of money.'), want('backhalf', 'The Farmer wants the back half. The goat prefers it.')],
  },
  {
    id: 'student', name: 'The Student', short: 'Student', look: 'pony 2 brown glasses teal', tags: ['student', 'teen'],
    traits: [rel('sameRow', 'teen', 'The Student must sit in the same row as {t}. Group project.'), want('back', 'The Student wants the last row. Cheapest ticket.'), want('middle', 'The Student got the middle seat. Bought it at 2 a.m.'), rel('avoid', 'prof', 'The Student won’t sit next to {t}. Overdue essay.')],
  },
  {
    id: 'prof', name: 'The Professor', short: 'Professor', look: 'bald 3 white monocle ink', tags: ['prof'],
    traits: [want('premium', 'The Professor needs premium. Tenure has to mean something.'), rel('ahead', 'student', 'The Professor must sit ahead of {t}. Eyes front.'), want('window', 'The Professor needs a window. Grading with a view.')],
  },
  {
    id: 'runner', name: 'The Marathoner', short: 'Runner', look: 'pony 3 ink headphones coral', tags: ['sporty'],
    traits: [rel('sameRow', 'sporty', 'The Marathoner must sit in the same row as {t}. Race-day buddies.'), want('exit', 'The Marathoner needs the exit row. Stretching.'), want('aisle', 'The Marathoner needs the aisle. Hydration consequences.'), hate('window', 'The Marathoner won’t be trapped in a window seat.')],
  },
  {
    id: 'lifter', name: 'The Bodybuilder', short: 'Lifter', look: 'bald 4 ink none coral', tags: ['big', 'sporty'],
    traits: [rel('far', 'hog', 'The Bodybuilder can’t be anywhere near {t}. One of them is losing the armrest.'), want('exit', 'The Bodybuilder needs the exit row. Shoulders.'), hate('middle', 'The Bodybuilder cannot fit a middle seat. Physics.'), want('aisle', 'The Bodybuilder needs the aisle. Lateral space.')],
  },
  {
    id: 'hog', name: 'The Armrest Hog', short: 'Hog', look: 'buzz 1 brown beard olive', tags: ['big', 'hog'],
    traits: [want('middle', 'The Armrest Hog wants a middle seat. Two armrests.'), hate('front', 'The Armrest Hog refuses row 1. Fixed armrests.'), want('backhalf', 'The Armrest Hog wants the back half.')],
  },
  {
    id: 'knitter', name: 'The Knitter', short: 'Knitter', look: 'bob 2 grey glasses rose', tags: ['crafty'],
    traits: [rel('near', 'elder', 'The Knitter must sit next to {t}. Swapping patterns.'), rel('avoid', 'hog', 'The Knitter won’t sit next to {t}. Needs elbow room for needles.'), want('aisle', 'The Knitter needs the aisle. The yarn rolls.'), want('fronthalf', 'The Knitter wants the front half. Good reading light.')],
  },
  {
    id: 'conspiracy', name: 'The Theorist', short: 'Theorist', look: 'curly 0 ginger glasses olive', tags: ['chatty', 'sus'],
    traits: [want('wing', 'The Theorist needs a window over the wing. Watching the contrails.'), hate('front', 'The Theorist won’t sit in row 1. Too close to “them.”'), rel('near', 'nervous', 'The Theorist must sit next to {t}. To explain things.')],
  },
  {
    id: 'marshal', name: 'The Air Marshal', short: 'Marshal', look: 'buzz 4 ink shades ink', tags: ['marshal'],
    traits: [rel('behind', '*', 'The Air Marshal must sit directly behind {t}. Random screening.'), rel('behind', 'sus', 'The Air Marshal must sit directly behind {t}. Just watching.'), want('aisle', 'The Air Marshal needs the aisle. Response time.'), rel('across', 'sus', 'The Air Marshal must sit across the aisle from {t}.')],
  },
  {
    id: 'bride', name: 'The Bride-to-Be', short: 'Bride', look: 'long 1 blond veil rose', tags: ['bride'], partner: 'moh',
    traits: [want('premium', 'The Bride-to-Be needs premium. It’s her weekend.'), hate('back', 'The Bride-to-Be will not sit in the last row. Not this weekend.'), want('window', 'The Bride-to-Be needs a window. For the veil photos.')],
  },
  {
    id: 'moh', name: 'The Maid of Honor', short: 'Maid', look: 'pony 4 ink earring coral', tags: ['moh'],
    traits: [rel('near', 'bride', 'The Maid of Honor must sit next to {t}. Duties.'), rel('sameRow', 'bride', 'The Maid of Honor must sit in the same row as {t}.'), want('aisle', 'The Maid of Honor needs the aisle. Champagne logistics.')],
  },
  {
    id: 'richkid', name: 'The Rich Kid', short: 'Rich Kid', look: 'part 0 blond shades rust', tags: ['kid', 'loud'],
    traits: [rel('across', 'celeb', 'The Rich Kid must sit across the aisle from {t}. Selfie.'), want('premium', 'The Rich Kid needs premium. Dad’s card.'), rel('ahead', 'business', 'The Rich Kid must sit ahead of {t}. First off the plane.'), want('window', 'The Rich Kid needs a window. Is that our island?')],
  },
  {
    id: 'comedian', name: 'The Comedian', short: 'Comedian', look: 'spiky 4 ink bow mustard', tags: ['chatty', 'loud'],
    traits: [rel('near', '*', 'The Comedian must sit next to {t}. Every set needs a heckler.'), want('middle', 'The Comedian wants a middle seat. Crowd work.'), rel('near', 'nervous', 'The Comedian must sit next to {t}. Fresh material.'), hate('back', 'The Comedian refuses the last row. No room to bomb.')],
  },
  {
    id: 'monk', name: 'The Monk', short: 'Monk', look: 'bald 2 ink none mustard', tags: ['quiet'],
    traits: [rel('otherSide', 'noisy', 'The Monk needs the other side of the aisle from {t}.'), rel('far', 'loud', 'The Monk can’t be anywhere near {t}. Vow of silence.'), rel('avoid', 'chatty', 'The Monk won’t sit next to {t}.'), want('window', 'The Monk needs a window. Contemplation.')],
  },
  {
    id: 'pilotmom', name: 'The Pilot’s Mom', short: 'Pilot’s Mom', look: 'bob 2 white glasses rose', tags: ['elder'],
    traits: [rel('near', 'pilot', 'The Pilot’s Mom must sit next to {t}. Is he eating enough?'), want('front', 'The Pilot’s Mom needs row 1. Closest to her son.'), want('fronthalf', 'The Pilot’s Mom wants the front half.'), want('aisle', 'The Pilot’s Mom needs the aisle. To tell everyone.')],
  },
  {
    id: 'latecomer', name: 'The Latecomer', short: 'Late', look: 'cap 3 brown none coral', tags: ['business'],
    traits: [rel('ahead', '*', 'The Latecomer must sit ahead of {t}. First off, or misses the connection.'), want('aisle', 'The Latecomer needs the aisle. Sprinting to the connection.'), want('fronthalf', 'The Latecomer wants the front half. Off the plane first.'), hate('window', 'The Latecomer can’t be stuck in a window seat.')],
  },
  {
    id: 'firstflight', name: 'The First-Timer', short: 'First-Timer', look: 'bowl 0 blond none teal', tags: ['nervous'],
    traits: [rel('behind', 'pilot', 'The First-Timer must sit directly behind {t}. Questions incoming.'), want('window', 'The First-Timer needs a window. It’s the whole point!'), want('wing', 'The First-Timer wants to see the wing. Science!'), rel('near', 'staff', 'The First-Timer must sit next to {t}. Questions incoming.')],
  },
  {
    id: 'crossword', name: 'The Crossword Fan', short: 'Puzzler', look: 'top 1 ink glasses slate', tags: ['quiet'],
    traits: [rel('near', 'prof', 'The Crossword Fan must sit next to {t}. Needs a 14-letter word.'), rel('avoid', 'noisy', 'The Crossword Fan won’t sit next to {t}. 7 letters: silence.'), want('fronthalf', 'The Crossword Fan wants the front half. Better light.'), hate('lav', 'The Crossword Fan won’t sit by the lavatory.')],
  },
  {
    id: 'surfer', name: 'The Surfer', short: 'Surfer', look: 'long 2 blond none teal', tags: ['sporty'],
    traits: [rel('near', 'sporty', 'The Surfer must sit next to {t}. Fellow athlete. Kind of.'), want('window', 'The Surfer needs a window. Checking the swell.'), hate('premium', 'The Surfer won’t sit in premium. Not the vibe.'), want('backhalf', 'The Surfer wants the back half. Chill zone.')],
  },
  {
    id: 'twinA', name: 'Ava', short: 'Ava', look: 'pony 3 ink bow rose', tags: ['kid', 'twin'], partner: 'twinB',
    traits: [rel('across', 'twinB', 'Ava must sit across the aisle from her twin, {t}. They talk in code.'), rel('sameRow', 'twinB', 'Ava must sit in the same row as {t}.'), want('window', 'Ava needs a window.')],
  },
  {
    id: 'twinB', name: 'Ella', short: 'Ella', look: 'pony 3 ink flower coral', tags: ['kid', 'twinB'],
    traits: [want('aisle', 'Ella needs the aisle. She’s the fast twin.'), hate('exit', 'Ella can’t sit in an exit row.'), want('fronthalf', 'Ella wants the front half.')],
  },
];
