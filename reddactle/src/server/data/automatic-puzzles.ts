import type { Puzzle } from './puzzles';

type Topic = {
  subreddit: string;
  flair: string;
  title: string;
  setup: string;
  trial: string;
  surprise: string;
  detail: string;
  next: string;
  comment: string;
};

const topics: readonly Topic[] = [
  {
    subreddit: 'Breadit',
    flair: 'Sourdough',
    title: 'I kept a notebook while changing the way I proof my sandwich loaf',
    setup: 'I mix dough in the evening and bake the next morning. The loaves were all from the same bag of flour, but some had a tight stripe of crumb just under the crust. I could never tell if the dough was already too far along when I put the tin in the refrigerator. One evening I marked the side of the tin with tape and took a photo before putting it away.',
    trial: 'The first loaf went into the tin right after shaping. For the other one I gave the dough a rest on the counter before the cold proof. I used the same loaf pan, the same oven shelf, and the same amount of starter. I took a second picture at breakfast and sliced both loaves only after they had cooled.',
    surprise: 'The loaf that looked taller in the pan did not give me the slices I liked best. The other one had a slightly lower crown but more even holes, and the heel bent without breaking. Butter stayed on the toast instead of sinking through one enormous gap at the top.',
    detail: 'I cut the first slice from the middle of each loaf so I would have the widest section to compare. Then I put the two ends beside them and noticed that one end had the same tight line as the middle while the other end looked almost normal. I had rolled the shaped dough with the seam down both times, but I had not written down where the loose end landed when I put it in the tin. Next time I want to take a picture of that as well.',
    next: 'I want to keep the shaping routine steady and compare a longer room temperature rest with a slightly warmer proof. I am especially interested in what a baker can learn from looking at the dough before it goes into the oven.',
    comment: 'Take the picture from the same angle next time. The edge of the tin makes a better reference than the height of the middle of the loaf.',
  },
  {
    subreddit: 'houseplants',
    flair: 'Plant care',
    title: 'The pots on the same shelf are drying out at very different speeds',
    setup: 'I moved a pothos, a peperomia, and two cuttings onto one shelf when I rearranged my room. From across the room they get what looks like the same light. The smallest pot was still heavy several days after the pothos was dry. I used to water them together on Sunday and did not notice the difference until one of the leaves went soft.',
    trial: 'I made a little chart with the date and the weight of each pot. I weighed the bare container first where I could, and I made sure the saucers were empty. The only plant I moved was the one closest to the glass. I wanted to see what happened over a full set of ordinary watering days.',
    surprise: 'The pot that dried fastest was not the one touching the warmest part of the shelf. It was the old terracotta one with a wider opening. After I started looking at the soil instead of the calendar, the newest leaves looked steadier and I stopped finding water in the saucers.',
    detail: 'The cuttings had been a separate puzzle. The one that had been near the lamp was growing a long thin stem, and I had noticed little white roots at the bottom of its clear nursery cup. I left both cuttings in their cups while I compared the shelf positions. At the end of the week I tipped one cup slightly and could see moisture against the wall below the dry surface. That was more convincing than the color of the top layer, which looked about the same in every cup.',
    next: 'My next comparison will use two cuttings from the same vine in different pots. I would like to know whether people weigh their plants or have another quick way of getting past the top layer of soil.',
    comment: 'Compare each pot with its own dry weight. A heavy glazed planter can make two pots feel the same in your hands even when the mix inside is different.',
  },
  {
    subreddit: 'Coffee',
    flair: 'Brew methods',
    title: 'I compared my first pour with the last pour in the same filter',
    setup: 'I use a cone dripper with paper filters and a small hand grinder. A good cup usually tastes sweet by the time I get to the bottom. Lately the first sip has been pleasant and the last few have tasted sharp. I wanted to figure out whether I was stirring up the bed with the kettle or pouring too much water in one place.',
    trial: 'I kept the water and beans the same and split the brew into a few small cups as it came through. I wrote down when I changed the cup and tasted each portion after it had cooled. Then I did the same thing with a slower pour and kept the kettle closer to the filter.',
    surprise: 'The separate portions tasted nothing like the finished cup. The early one was strong enough to hide most of the fruit notes, and the last one was much lighter than I expected. Combining the cups brought back something that neither of them had on its own.',
    detail: 'I used three little cups from the same set because I wanted the rims to feel the same when I tasted them. I was surprised at how easy it was to tell which one came through early even after I moved them around. There was a dry taste at the sides of my tongue in that cup that I had been blaming on the paper. The paper came from the same packet each time. I kept the wet filters for a few minutes and looked at the grounds, but I could not see much difference between the two beds.',
    next: 'I am going to repeat the comparison with one grind setting and a fixed amount of water in each pour. I would like to know whether anyone has used this method to troubleshoot an ordinary cup without getting lost in numbers.',
    comment: 'Try tasting the combined cup first and the portions second. The portions can help explain a cup you already know you like.',
  },
  {
    subreddit: 'MechanicalKeyboards',
    flair: 'Build notes',
    title: 'The space bar sounded different after I moved the keyboard to another desk',
    setup: 'I put together a small keyboard with tactile switches, thick keycaps, and a used aluminum case. I was happy with it until I took it to a different room. The keys sounded higher and the space bar had a hollow knock I had not heard on my desk. I had been ready to take out every stabilizer and start over.',
    trial: 'Instead I recorded each side of the same board on both desks. I tried it on the bare wood, on a cloth mat, and over a thin piece of felt. I left the cable and keycaps alone and recorded the same short sentence before I moved anything again.',
    surprise: 'The large difference was under the board. The loose drawer in the second desk was acting a little like a box under a speaker. When I took the drawer out for a minute the sharp knock got much quieter. The stabilizer still moved the same way under my finger.',
    detail: 'The first recording was misleading for another reason. I had put the microphone on the same desk as the board, and it picked up a thump whenever I leaned forward. For later recordings I put it on a shelf and moved the keyboard to a pencil mark. I could still hear the upstroke of the left shift and the higher note from the number row, but the large knocks did not line up with the keys I expected. Striking the table with a knuckle made a sound that was closer to the one I wanted to investigate.',
    next: 'Now I want to compare the switches by sound without changing the surface under them. If you have a favorite way to label short recordings before listening back, I would like to know what you kept constant.',
    comment: 'Record the microphone position as well as the board position. An extra inch near the case makes it difficult to compare short sound clips.',
  },
  {
    subreddit: 'AnalogCommunity',
    flair: 'Film',
    title: 'I used one roll to compare the light in the same railway waiting room',
    setup: 'I had half a roll of color negative film in an old camera, so I took it to the little railway station near my apartment. There are tall windows on one wall and a painted bench across from them. I wanted to see how much the station changed from full sunlight to the time just before the lights inside came on.',
    trial: 'I stood on the same tile for both visits and wrote the frame numbers in a pocket notebook. I changed the exposure on a couple of consecutive pictures with the camera held in the same position. When the lab sent the scans I sorted them by frame number before I read what I had written down.',
    surprise: 'The dark frame I almost did not take had my favorite color in the window glass. The brighter scan showed more detail in the wood, but the bench looked flatter. I went back to the strip of negatives and could see where I had lost track of the exposure dial.',
    detail: 'I had written the lens and the shutter speed on separate lines, which made it harder to work out which note went with which frame. The best reference turned out to be a picture of the platform clock between the two sets of frames. I took it almost without thinking while waiting for the train. Once I recognized that picture in the strip, I could work backward through the station shots and line up the order with the notes. I will probably take a similar reference frame at the beginning of the next comparison.',
    next: 'I want to leave a few frames at the end of the next roll and try the same scene with one set of meter readings. I would like to know what other people record when making a small comparison like this.',
    comment: 'Tell the lab which frame pairs you are comparing. An automatic scan can adjust the brightness separately and hide the difference you meant to test.',
  },
  {
    subreddit: 'boardgames',
    flair: 'Rules',
    title: 'A tiny player aid made a long rules explanation much shorter',
    setup: 'Our group has a game with a shared market, little wooden workers, and a round that ends when the last player passes. I kept explaining the market first because that is the interesting part to me. New players spent the first round trying to work out whether a card could be bought before they placed a worker.',
    trial: 'I wrote a card with the order of a turn on one side and the ways to score points on the other. The first version listed every exception we could find. I removed most of them and taught the game again with a copy beside every player. I did the first turn as an example and let someone else talk through the next one.',
    surprise: 'People looked at the blank space between the steps more than they looked at the explanation under them. They put a finger on the card to show where they were and asked about a specific step. Almost nobody needed the list of rare cases that I had spent the most time writing.',
    detail: 'During the second game somebody moved the stack of coins so the player aid would fit between it and the pieces they had collected. After that, the neighboring player copied the setup. Those two people asked fewer questions about which objects belonged to them, which had never been an issue I thought to put on the card. I moved the explanation of the central market to the part of the table closest to the market. The next person to ask about it pointed at a card in the market instead of asking about the rule in general.',
    next: 'I want to see whether the second side should list scoring before or after the main actions. What is the first thing you put on a reference card when you teach a game that has a lot of pieces?',
    comment: 'Put the rule for passing right next to the last step. That is the rule players will need when they are least interested in reading the back.',
  },
  {
    subreddit: 'woodworking',
    flair: 'Project notes',
    title: 'I kept the offcuts from a drawer project and learned more from them than from the drawer',
    setup: 'I made a shallow drawer for the little bench by my door. The face is cherry and the sides are pieces of poplar I already had. I bought enough material to replace one side if I made a mistake. Instead of putting the extra wood straight in a box, I numbered the scraps and kept them on the bench.',
    trial: 'I tried the same joint on an offcut before cutting each end of the drawer. I set one pair aside without sanding. The sides looked equally smooth under the shop light, so I put them by the window and looked at them again the next morning before I chose a finish.',
    surprise: 'The marks that looked like sanding scratches on the drawer were almost all from a dull part of the plane iron. I recognized the repeating lines on the scrap, where I could see the same pattern across a different grain. After I sharpened the edge, a single pass cleaned up the worst of it.',
    detail: 'The sample I liked best was the one I had spent the least time polishing. Under the light near the window I could see a little curl in the grain that was almost invisible on the other strip. The drawer front had a similar mark near the handle. I was worried I had damaged it, but I chose to leave it alone after seeing what happened when I kept working on the spare. I saved both strips, including the one I did not like. They will be easier to compare after the finish has been on for a while.',
    next: 'I would like to make one small sample board with the same finish across differently prepared sections. I am curious how people keep track of grain direction and finish when the original project has already left the shop.',
    comment: 'Write the grit and the plane direction on the back of each scrap. It will be much quieter evidence than trying to remember which edge caught the light.',
  },
  {
    subreddit: 'Astronomy',
    flair: 'Observing',
    title: 'I started sketching the same part of the moon instead of trying to photograph it',
    setup: 'I have a small telescope and a heavy chair that I drag out onto the patio when the moon is up. I normally try to hold a phone up to the eyepiece and come away with a bright spot and a picture of my eyelashes. This time I took out a pencil and drew the shadows around one broad crater.',
    trial: 'I made a circle for the edge of the eyepiece and marked a few features that were easy to recognize. I tried holding the sketch beside a map only after the second night. The first drawings were small, and I wrote the time and the eyepiece on the top of the paper instead of trying to make the shading neat.',
    surprise: 'The second drawing was hard to line up with the first even though I was sure I had the same crater. The shadow that had seemed like a long dark ridge was much shorter. The shape of the floor was easier to recognize when I turned the page instead of turning the map.',
    detail: 'I did not try to shade the whole view. I put a small star beside the edge I wanted to find again and made a short line for the deepest part of the shadow. That was enough to orient me when I went back outside after finding my gloves. The paper looked much brighter under the little lamp than it did in the house, so on the second night I left most of the white page untouched. It made the shortest marks easier to compare and left room for a note about where I was looking.',
    next: 'I would like to pick another feature and draw it on three nights in a row. How do people show orientation on a sketch when the eyepiece view does not match the orientation of the printed chart?',
    comment: 'Mark the direction objects drift across the view before you move the telescope. Then you have a reference even if your drawing is turned sideways.',
  },
  {
    subreddit: 'learnprogramming',
    flair: 'Project question',
    title: 'I wrote a script for a pile of receipts and got stuck on the empty rows',
    setup: 'I am learning Python by writing a small program to add up the groceries from a plain text file. Each row has a store, a date, and an amount. I thought reading the file would be the simple part. It worked on the six lines I typed myself and then stopped on a blank line in the real file.',
    trial: 'I copied a few ordinary rows into a smaller file and added an empty line and a row with a missing amount. I printed the row number before I made any changes. Then I moved the conversion to a separate function so I could try the same inputs from a few short tests.',
    surprise: 'The blank line turned out to be easy to handle. The hard question was what to do when the row had two fields that looked normal and one that I could not convert. I did not want a missing amount to count as zero, because a total that looks reasonable would make the mistake harder to notice.',
    detail: 'I added a row with an extra comma after a store name because that was another thing I found in the actual export. My first version counted the fields before it did anything else and printed a message with the original row. A second attempt reported only the field that failed. That was easier to read for one file but harder to use when I had several files open. What I wanted most was to see which row the message came from and to know immediately whether I could trust the amount in the total.',
    next: 'I want to show the valid totals alongside a small list of rows that need attention. Is it clearer to return the bad rows with the results or to let the function stop and have the caller decide what to print?',
    comment: 'Keep one test for a blank line and another for a bad amount. That makes it easy to change how you report errors without accidentally counting a bad value.',
  },
  {
    subreddit: 'knitting',
    flair: 'Swatch notes',
    title: 'The smaller needles gave me the look I wanted but changed the drape',
    setup: 'I am trying to knit a plain cardigan with a bag of wool left over from a sweater that did not fit. The last time I used it I could see little gaps near the shoulders. I wanted a smoother fabric this time, so before casting on I made a few swatches and gave them all a wash.',
    trial: 'I tried three needle sizes and put the same number of knit stitches in the middle of each square. I added a simple border so the edges did not roll over the part I was measuring. The squares lay flat to dry, and I wrote the needle size on a slip of paper beside each one.',
    surprise: 'The middle swatch looked best lying on the table. When I lifted it by the top edge it felt stiffer than the fabric I remembered liking in the first sweater. The largest one hung more softly, and the holes I worried about were much less noticeable when it was hanging instead of being stretched flat.',
    detail: 'I pinned one corner of each square to a piece of cardboard and held the cardboard upright. That was a quick way to compare how the other corners fell without stretching the top. The looser fabric made a softer fold where I had expected it to look messier. I also looked at the back because I will be wearing the front edges open most of the time. The back of the firm swatch reminded me a little of a bag I made last winter. That helped me decide which qualities I was actually looking for in this project.',
    next: 'I would like to swatch one piece deep enough to hang over my hand and look at both kinds of fabric from the side. How much do people rely on a finished swatch for drape when the garment is much heavier than the square?',
    comment: 'Make a taller version of your favorite swatch and let it hang for a while. It answers a different question than counting stitches in a square.',
  },
];

const openings = [
  'I started this because I had done the same thing a few times and kept coming away with a different impression. I am good at remembering the most recent result and surprisingly bad at remembering the one just before it, so I decided to write a few things down. This is a small comparison from home. I am posting it in case someone recognizes the difference I am describing and can tell me what would make the next comparison fairer.',
  'I usually figure things out as I go and only take notes if something goes wrong. That made this harder to untangle than I expected. Looking back at what I had written, I could remember what I changed much better than I could remember what I left alone. This time I tried to record a normal starting point first. I am still working it out, but I can finally describe the problem in more detail than I could last time.',
  'I made notes while the setup was still in front of me and read them back the following day. That gave me a much better sense of which parts were observations and which parts were guesses I made later. I thought I would write them up here, partly so I have something to compare with when I try again. I would rather hear how someone else checks the same sort of thing than assume one afternoon gave me a reliable answer.',
  'This began as a quick check before I put everything away. I had been about to move on to a different method, but I realized I had never tried the two versions close enough together to remember the differences. I gave myself enough time to look at both results and made a list of the details I would want another person to notice. The first thing on that list was to keep the starting point as ordinary as possible.',
];

const notes = [
  'One thing I would do differently is record more at the beginning. By the end I knew which part I wanted to look at, but the early notes were too brief to make some of the comparisons I wanted. When I tried to explain the result to somebody who was not there, their first question was whether I could show both versions side by side. I did have enough to do that once I put the notes in order. It made the little differences much easier to point out.',
  'There was also a difference between what I noticed during the comparison and what I noticed when I came back to it. The first comparison made one detail seem like it explained everything. Later, when I gave the notes the same amount of attention in reverse order, I could find several much smaller differences I had ignored. I want to make another pair before deciding which one matters. If the result changes again, it might tell me more than a perfectly clean repeat would.',
  'I had not planned to keep the first result around after I started on the second. I am glad I did. Trying to remember what the earlier one was like meant I was constantly comparing the one in front of me with a simplified version in my head. Having both there made it possible to set aside my favorite detail and look at what the two actually had in common. That is part of why I am planning a narrower comparison for the next attempt.',
  'The notes were more helpful when I stopped trying to write complete explanations and started making short records of what I could see. I put a line between each attempt and added the details I thought were worth keeping while the example was still there. There are two things in the notes that could have changed the outcome independently. For the next attempt I want to hold one of those steady so I can spend more time looking at the other.',
  'The part I am leaving out of the comparison is anything I did on a different day without taking notes. I have a memory of getting a similar result earlier, but I cannot tell whether the conditions were the same. I can at least say which observations I made before I changed anything and which ones happened after the change. I would like to keep the next round just as small so I can account for every change I make.',
];

const closings = [
  'If you have made this comparison before, I would love to hear what you kept still and what you intentionally changed. I am more interested in a small check I can repeat a few times than in a perfect setup. A description of the first thing you looked at would be especially useful. It would also help to know if there is an obvious sign that the two versions were too different to compare fairly in the first place.',
  'I can try this again with the things I already have. The aim is to learn enough to recognize the same situation if it comes up next time. I would appreciate examples where the initial explanation turned out to be wrong, because that would give me something to watch for. Even a suggestion about which result to look at first would be useful. I am trying to avoid making three changes and then wondering the whole time which one helped.',
  'I would be happy to repeat the ordinary version as a baseline before I try anything new. That seems more useful than jumping straight to an elaborate test that I will only do once. If something in the way I described the setup makes you suspect I have missed an obvious variable, please point it out. The bit that interests me most is how other people separate what they can see from what they expect to see.',
  'When I try it again, I will keep the written observations for each attempt until the end instead of trying to settle on an explanation while I am working. I can then compare them in a different order to see whether I notice the same thing. I would like to hear whether that is worth doing or whether there is a better small experiment. I am open to trying something I have missed, as long as I can describe exactly what I changed.',
  'I am going to keep the next test simple enough to tell somebody about it in a few sentences. That should make it easier to decide whether the same change is worth keeping. If you have a small habit that makes this easier to check, even something as simple as looking from one particular angle or writing down one extra detail, I would appreciate hearing it. Those little habits tend to be the things I remember when the exact instructions have faded.',
  'The reason I am asking now is that I have enough of the original setup left to go back to it without replacing anything. That gives me a chance to find out what happens when I change one detail on purpose. I would like to see what somebody with more experience would choose for that one detail. I can report back with the description and the side by side observations once I have another pair to compare.',
  'If you are reading this and wondering why I did not simply start again from scratch, that was my first thought too. I decided to keep the original example because it gives me something real to compare against. I am hoping the second set of notes can stand on its own and make sense to somebody who was not watching. What would you put at the top of those notes so you could recognize the result later?',
];

export function automaticPuzzle(slot: number, year: number): Puzzle {
  const topic = topics[slot % topics.length];
  const variant = Math.floor(slot / topics.length);
  const opening = openings[variant % openings.length];
  const note = notes[Math.floor(variant / openings.length) % notes.length];
  const closing = closings[Math.floor(variant / (openings.length * notes.length)) % closings.length];
  return {
    subreddit: topic.subreddit,
    author: 'reddactle',
    year,
    upvotes: 0,
    flair: topic.flair,
    title: topic.title,
    body: [opening, topic.setup, topic.trial, topic.surprise, topic.detail, note, topic.next, closing],
    comment: topic.comment,
    commentVotes: 0,
    reply: '',
  };
}
