export type Puzzle = {
  subreddit: string;
  author: string;
  year: number;
  upvotes: number;
  ratio?: number;
  flair: string;
  title: string;
  body: string[];
  comment: string;
  commentVotes: number;
  reply: string;
  sourceUrl?: string;
};

// Original fictional threads. The public community directory contains no answer mapping.
export const puzzles: readonly Puzzle[] = [
  {
    subreddit: 'AmItheAsshole',
    author: 'sparekeynotes',
    year: 2024,
    upvotes: 48200,
    ratio: 96,
    flair: 'Not the Asshole',
    title: 'AITA for changing the code to my own garage?',
    body: [
      'I gave my sister a code to the garage last winter so she could borrow my snow shovel while I was at work. When the snow melted, she asked if she could keep a couple of boxes there until her apartment was painted. I said yes and cleared a shelf for her.',
      'Last Saturday I came home to find my car on the street and a folding table in its spot. My sister had listed my garage as the pickup address for a neighborhood swap. People were opening the side door and walking in whenever they wanted. I waited until the last person left, moved the boxes by the door, and changed the code.',
      'Now my sister says I embarrassed her because someone came back for a lamp and could not get inside. Our dad says I should have sent a warning. I think the warning should have come before my garage became a community center. AITA?',
      'A little more context because a few people asked how I found out. The first person I saw was carrying a chair through the side door. I thought they were a neighbor borrowing something and asked if they needed help. They showed me a message with my address and directions to let themselves in. There was even a sentence telling people which shelf to check if nobody answered. The person with the chair was very polite, put it back down, and helped me work out when the other pickups were supposed to happen.',
      'I tried calling twice before I touched anything. There was no answer, so I sent a text explaining that I was home and asking her to take care of the remaining pickups. I took my groceries inside and worked in the kitchen for a while because I wanted to be there if somebody knocked. Two people arrived in the next hour. One of them had brought exact change in an envelope. I asked both to message the person who had arranged the sale because I had no idea what had been paid for or promised.',
      'The belongings are still here, dry, and available for pickup. I did not throw anything outside or refuse to let her collect it. I sent three evening times when I would be home, plus a Saturday morning slot. She picked Sunday instead, which is fine. The argument since then has mainly been about whether I should have given her until the end of the weekend to wind things down. I would have agreed to put the items on the porch for people who had already arranged a time. I did not want my address to keep being shared as an unattended pickup spot.',
      'The reason this feels messy is that we do favors for each other all the time. Last month she drove me to a doctor appointment, and I have watched her dog more weekends than I can count. Before this, I would never have imagined having to set a precise deadline on a box or ask whether somebody I trusted was making copies of access instructions. I want to be able to say yes to normal favors in the future. That is harder if a small yes can turn into a completely different arrangement without a conversation.',
    ],
    comment: 'NTA. You offered your sister a shelf, and she offered strangers a key. There is a pretty big difference between borrowing a shovel and running a public pickup point.',
    commentVotes: 11600,
    reply: 'Exactly. The fact that she moved your car makes it sound like she knew you would say no if she asked.',
  },
  {
    subreddit: 'todayilearned',
    author: 'tidalfootnote',
    year: 2023,
    upvotes: 38900,
    ratio: 98,
    flair: 'History',
    title: 'TIL that the first webcam watched a coffee pot',
    body: [
      'At the University of Cambridge, researchers kept finding an empty coffee pot after they walked down the hall to the kitchen. In 1991, they pointed a camera at the pot so people on the local network could check it from their desks.',
      'The original image was tiny, grayscale, and refreshed a few times a minute. When the feed went onto the web in 1993, people around the world could check whether a lab in England had bothered to make coffee. It stayed online until 2001.',
      'I assumed the story would be about showing that live pictures could travel over a network, followed by a demonstration that happened to feature an object in the office. What I like is that the order is essentially reversed. The walk down the hall was just long enough to be irritating when the pot was empty. The picture had a concrete job, and a very small audience already understood exactly how to read it. You could tell immediately whether the trip was going to be worth taking, even if you could barely make out anything else in the picture.',
      'The same constraints would be strange for a modern camera. The subjects never needed to move quickly, nobody cared what color anything was, and an image a few seconds out of date was still useful. The object itself did not need to contain electronics or send a signal. If the pot moved, the solution was to point the camera in a slightly different direction. The researchers used a view of a physical object as a sort of status message. An engineer might now build a sensor with a dashboard to do the same job, but the sensor would give you less context if something unusual happened.',
      'There is also something interesting about the audience change. A researcher at a nearby desk had a reason to check whether the coffee was ready, but someone following the feed from another country could do absolutely nothing with that information. For that person, the interesting part was the connection itself. A mundane detail from an office had become something you could casually see without a photograph being mailed, published, or deliberately sent to you. I can imagine refreshing it simply to find out whether a stranger would get there before the next picture.',
      'When I told a friend about this, she immediately thought of the little camera at an animal shelter that she keeps open while answering email. She is hardly ever watching it directly. It is nice to look over and notice that the room has changed, or that there is a dog asleep in a place that was empty earlier. I am used to thinking of a live feed as something that needs a presenter, an event, or a dramatic reason to tune in. The coffee pot makes a good case for a fourth possibility: sometimes a little window onto an ordinary place is enough.',
      'There is one thing a picture could never settle, of course. You still had to walk over and pour a cup to find out whether the coffee was any good.',
    ],
    comment: 'The part that gets me is that people checked the camera from overseas. It had already solved the local problem, and the rest of the world just wanted to see if there was coffee.',
    commentVotes: 9680,
    reply: 'A surprisingly accurate preview of what most of us would do with the internet.',
  },
  {
    subreddit: 'mildlyinfuriating',
    author: 'utilitydrawer',
    year: 2025,
    upvotes: 56400,
    ratio: 94,
    flair: 'Design Fail',
    title: 'The hotel put the only outlet behind a fixed headboard',
    body: [
      'I checked into a hotel after a long train ride with three percent battery left. Both sides of the bed have a little shelf and a reading lamp, so I assumed there would be a place to plug in a charger. There is one outlet between them, behind the headboard.',
      'The headboard is bolted to the wall. I can get two fingers into the gap, and I can see the outlet perfectly well if I use my phone flashlight. The plug will not fit sideways through the opening.',
      'The front desk very kindly offered an extension cord. It has exactly the same plug.',
      'There are two more outlets near the television. One is in use, and the other is directly above the desk where it can be reached without moving anything. I would have been perfectly happy to use that one, except the phone is my alarm and the charging cable is shorter than the distance from the desk to the bed. I had an early train the next morning and was traveling through a station I did not know. I was trying to solve a very tiny problem at exactly the point in the day when I had the least patience for it.',
      'The lamps were the part that made me think I was missing something obvious. They look like the kind with a little USB socket in the base. I turned one around, checked the underside, and even pressed what looked like a small rubber cover. It turned out to be the switch. Suddenly the room was twice as bright and I was still holding a useless cable. The second lamp was the same model. I put everything back the way I found it and went down to ask if there was some other socket behind a panel.',
      'The person at reception took this more seriously than I did. She went into the office, came back with a box of adapters, and asked whether the outlet looked loose or blocked. I explained that it was perfectly visible, which was part of the frustration. We both ended up standing in the room looking down at it with the flashlight. She held the extension cord from the other side while I tried to guide it across. There was plenty of room for the wire itself once it got past the edge. The problem was getting the molded end through the gap to begin with.',
      'I eventually charged the phone at the desk for twenty minutes, made sure the alarm was enabled, and left it across the room when I went to sleep. That worked, as of course it was always going to. As I was packing in the morning, I noticed that the headboard has a little notch on the other side of the bed. The notch is wide enough to let a standard plug through, and it is at precisely the same height as the outlet. I am pretty sure somebody installed the board facing the wrong way. The furniture is otherwise symmetrical, which probably made the mistake easy to miss. Anyway, I will be carrying a longer cable from now on.',
    ],
    comment: 'I once stayed somewhere with a wireless charger built into the nightstand. It was unplugged, and the cord was stapled just short of the socket.',
    commentVotes: 8230,
    reply: 'Somebody did the difficult half of that installation and decided it was close enough.',
  },
  {
    subreddit: 'dataisbeautiful',
    author: 'axisandtea',
    year: 2025,
    upvotes: 22700,
    ratio: 97,
    flair: 'OC',
    title: 'I mapped a year of library returns by hour and weekday',
    body: [
      'Our library keeps an anonymous count of books dropped into the return slot. I exported one year of hourly totals and made a heat map, with days of the week as rows and hours as columns. I excluded holidays when comparing the regular schedule.',
      'Tuesday at five was the busiest slot, even though our branch is open until eight. The pattern repeats in nearly every month. Saturday looks quieter overall, but it has a narrow spike just before closing.',
      'I used Python to group the logs and drew the chart in Observable. Each cell shows a median instead of a sum so a single school visit could not overwhelm the usual pattern.',
      'A note on the data. The records have a timestamp and an item count. They do not include a patron name, a card number, or a book title. I converted the timestamps to the branch time zone before grouping anything because the raw export used a single global clock. The fall clock change produces one repeated hour, but it happens before the doors open and there are almost no returns in that part of the plot. I left it in the source file and kept it out of the comparisons rather than treating two different buckets as one unusually busy hour.',
      'The hardest design choice was how to show when the return slot was open but the building was closed. At first I used gray for both closed hours and cells with zero returns, which looked tidy but implied those were the same thing. The slot still gets some use overnight. I eventually added a thin outline around the open hours and kept the same color scale everywhere. A pale cell can now mean a small number of returns on an ordinary night, and the outline tells you independently whether it was possible to go inside at that time.',
      'I also tried scaling every row separately, which made it easier to see the shape of each weekday. The problem was that a quiet morning on a weekend could look equally busy as a peak on a Tuesday. I kept one scale in the main view and added small row summaries so readers can see roughly how the daily totals compare. The summaries use the same underlying counts, so a viewer can look from the edge of a row to a particularly bright cell without having to interpret a second legend.',
      'The part I still cannot explain is why the Tuesday bump sits about three hours before closing. There is a bus stop nearby and a regular group meets upstairs on Tuesdays, but I have no way to connect return activity to either. It might be several unrelated routines producing the same effect. I posted the comparison because I am more interested in the shape than in a single story about it. If you were making a followup chart, would you line every day up at closing time or show the week as seven separate hourly curves? I tried both versions and found that each makes a different part of the result easier to see.',
    ],
    comment: 'Plotting returns relative to closing time would make it easier to see whether Saturday is really different. You could align each day at zero and put the last few hours on the same axis.',
    commentVotes: 4130,
    reply: 'Good idea. We close early on Saturdays, which could explain the shape.',
  },
  {
    subreddit: 'AskReddit',
    author: 'quietplatform',
    year: 2024,
    upvotes: 31900,
    ratio: 95,
    flair: 'Discussion',
    title: 'What tiny act from a stranger has stayed with you for years?',
    body: [
      'When I was nine, I dropped my first library card between the slats of a train platform bench. A man waiting for the next train used a folded newspaper to slide it toward the edge. He missed his train and waved me off before I could even ask his name.',
      'It still comes to mind every time someone looks like they could use a little help. I am curious about the small things strangers did for other people that they probably forgot about by dinner.',
      'The odd detail is that I did not even realize the card was gone until the train was coming in. I had it in the same pocket as a paper ticket and felt the ticket there when I checked. Then I saw the corner of the card through the bench and tried reaching for it with my fingers. The man asked what color it was, looked around for a minute, and picked up the paper somebody had left on the next seat. I still remember the sound of the train going past us as he concentrated on getting the last corner over the edge.',
      'I told my mother about it later and she suggested making a thank you card for him. We did not have a name or even a good description beyond a brown jacket and the newspaper. I kept watching for him on that platform for a few weeks. I was sure he would have a routine like ours and that we had simply never noticed him before. I never saw anyone I could confidently identify, and after a while I stopped checking. That is probably why the memory still feels unfinished in a good way. Nobody ever got to turn it into a bigger occasion.',
      'The other example I think of happened in a grocery store. An older man in front of me could not read one of the tiny date stamps on a carton. The cashier pulled out her phone, turned on the camera, and showed him how to make the text bigger by moving her fingers apart. He tried it himself on a few other items before he left. She could just have checked the date for him, and that would have been helpful enough. Instead she showed him something that would work the next time when there was nobody standing beside him.',
      'I am especially interested in the details that make an otherwise forgettable moment stick. Maybe it was the fact that the person stayed until the bus arrived instead of just giving directions, or that someone explained a task without making a big deal out of a mistake. It could be a nice thing you saw someone do for another person. You do not have to remember the exact words or the place. I am interested in what the person noticed and what they did with that information. What is the little scene that still plays back in your mind whenever something reminds you of it?',
      'I would also love stories from the other side, where you did something ordinary and only found out much later that the person still thought about it.',
    ],
    comment: 'A woman in the laundromat taught me how to sew a button back on before a job interview. She kept talking about the weather the whole time, like it was the most ordinary thing in the world.',
    commentVotes: 15200,
    reply: 'There is something special about a person helping without making you feel like you needed rescuing.',
  },
  {
    subreddit: 'DIY',
    author: 'offcutsandcoffee',
    year: 2026,
    upvotes: 820,
    ratio: 97,
    flair: 'Project',
    title: 'I made a shoe bench that fits around a crooked radiator pipe',
    body: [
      'The entrance to my apartment has exactly one sensible place to sit down and tie your shoes. Unfortunately, that happens to be the place where the heating pipe comes out of the floor. I tried two benches from secondhand shops before giving up on buying one. Both fit the wall according to my tape measure. Neither fit the pipe according to the pipe. I wanted something narrow enough that the front door could open properly and sturdy enough to sit on without thinking twice about it.',
      'I made a rough version out of cardboard before buying any lumber. That caught two things I had missed. The wall slopes inward a little near the floor, and the pipe is farther from the corner at the top than it is at the bottom. I could have cut an enormous hole and called it done, but I wanted the bench to look intentional. I made a paper template that rested against the baseboard and marked the pipe from both sides. When I took the template out, I drew a generous curve around the marks so the finished seat would leave room for the pipe instead of touching it.',
      'The frame is made from plain pine. I rounded the front corners with sandpaper because the entrance is also the place where I tend to drop my bag and walk past in a hurry. I used screws from underneath to hold the seat so I could take it off if I made a mistake later. I nearly did make a mistake on the first test fit. I had measured from the wall without accounting for the baseboard where two pieces overlap. Moving the back rail forward a little solved that, and I used the gap behind it to tuck away the loose end of the doormat.',
      'I left the lower part open and added one shelf between the legs. The shelf slats came from the offcuts. I spaced them using a couple of wooden pencils, which was quick and gave the shoes enough room to drip onto a washable tray below. I considered adding hooks to the side, but anything hanging there would swing into the door. A basket on the shelf ended up being enough for gloves and the little things I always forget before leaving. It also means there is less hardware to remove if the apartment needs work.',
      'The last step was to leave the whole thing in place for a few days before finishing it. I wanted to see whether I would actually use it and whether the rough edges or the height would get annoying. I moved the basket after the first morning and sanded the front once more. Otherwise it has worked well. The bench will come out without touching the pipe, and the door clears the corner even when the mat gets bunched up. If I built it again I would spend less time fussing over the shelf spacing and make two cardboard versions from the start. The little template did more to make it fit than any of the nice tools I borrowed.',
    ],
    comment: 'The cardboard mockup was the smartest part of this. I would have found out about the baseboard after finishing the whole bench.',
    commentVotes: 96,
    reply: 'That overlapping trim is hard to see unless you get down on the floor with the template.',
  },
  {
    subreddit: 'AskCulinary',
    author: 'simmerandstir',
    year: 2026,
    upvotes: 610,
    ratio: 95,
    flair: 'Technique',
    title: 'Why does my mushroom sauce go grainy when I warm it up?',
    body: [
      'I made a mushroom sauce for dinner last Friday that looked great when I first put it on the table. It was glossy and thick enough to sit on top of the mashed potatoes for a second before spreading out. I put the rest in the fridge and warmed a small portion with lunch the next day. It turned thin around the edges and had a sandy texture, even though it smelled and tasted fine. I am trying to work out what changed because I would like to make the sauce in advance next time.',
      'Here is what I did. I sliced brown mushrooms and cooked them in a wide pan with a little oil. I left them alone for the first few minutes and waited until the liquid had evaporated before adding chopped shallot and a knob of butter. I added about half a cup of stock and scraped the browned parts off the pan. I let the stock reduce until there was just enough liquid to coat the mushrooms, then poured in cream. Once it looked a little thicker, I took the pan off the heat and stirred in a small handful of grated Parmesan. The cheese was from a wedge and I grated it just before using it.',
      'For lunch I scooped some cold sauce into a little saucepan. It was firm enough to hold the shape of the spoon. I added a splash of stock, turned the burner on, and went to pull the potatoes from the microwave. The sauce was bubbling around the edge when I came back. I turned it down and stirred it slowly for a minute, but that did not bring back the texture. A thin layer of liquid ran ahead when I tipped the pan, and the rest moved in little clumps. The mushrooms themselves were fine. It was the base around them that seemed to have changed.',
      'I still had enough to try one more experiment that evening. This time I put a spoonful in a bowl and rested the bowl over a pan of hot water. I added a little plain cream and stirred as it warmed. The change was slower and the result was much better, although it still had a few tiny grains against the back of the spoon. I cannot tell if the second try helped because the cream diluted something, because the bowl warmed evenly, or because I never let the sauce get as hot. I changed too many things at once to learn much from the comparison.',
      'For context, I am happy to do some work right before serving. I could keep the cooked mushrooms and reduced stock in one container and finish the cream and cheese part at the last minute if that is more reliable. I would also like to understand what I am seeing so I can recognize it in other sauces. How would you distinguish a sauce that has separated from one where the cheese has formed little grains? If you were testing the same batch again, which one change would you make first? I am particularly interested in anything I can see in the pan that tells me to take it off the heat sooner.',
    ],
    comment: 'Keep the mushroom reduction as your make-ahead base. Try stirring the cheese into one warm portion right before serving and compare it with a portion that already had cheese in the fridge.',
    commentVotes: 128,
    reply: 'That gives me a way to test the cheese without changing the pan or the amount of cream.',
  },
];
