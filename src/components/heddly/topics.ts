/**
 * Scripted stand-ins for the two model roles. In the product a language model
 * writes every line and reads every answer. Here each goal carries enough
 * pre-written variants that the bot does not repeat a line in one run.
 */
import type { Priority } from './engine.ts';

export interface Need { key: string; re: RegExp; ask: string[] }
export interface TopicGoal {
  id: string;
  position: number;
  priority: Priority;
  /** The interviewer's goal, as written in the studio. */
  text: string;
  /** Column header in the record. */
  label: string;
  ask: string[];
  probe: string[];
  /** Facts that must all be present before the goal counts as answered. */
  needs?: Need[];
  /** Lets an answer to another question settle this goal too. */
  cue?: RegExp;
  /** Tappable replies: concrete ones first, then a vague one. */
  replies: string[];
}
export interface Topic {
  id: string;
  name: string;
  short: string;
  hello: string;
  goals: TopicGoal[];
  /** The watch-one-instead script, keyed by goal, in the order each goal is reached. */
  sample: Record<string, string[]>;
}

export const ACKS = [
  'Thanks, that helps.', 'That is useful, thank you.', 'Got it.', 'Thank you, that is clear.', 'Understood.',
  'That makes sense.', 'Thanks for the detail.', 'Good, I have that down.', 'Okay, noted.', 'Right, thank you.',
  'That paints the picture.', 'Clear, thanks.', 'Helpful, thank you.', 'I see.',
];
export const MOVES = [
  'Let us move on.', 'That is fine, let me ask about something else.', 'Okay, a different question.',
  'Let me ask about another part.', 'No problem, on to the next thing.', 'Alright.', 'We can come at it from another side.',
  'Fine, here is another one.', 'Let us try a different part of the story.', 'Okay.', 'Moving on, then.',
];
export const SKIP_ACKS = [
  'No problem, we can leave that one.', 'That is fine, we will skip it.', 'Of course, no need to answer that.',
  'Fair enough, moving on.',
];
export const FINAL_LEADS = [
  'We are at the time you gave me, so one last question if you have a moment:',
  'That is the time you set aside. One last thing, only if you are happy to:',
];
export const CLOSES = [
  'That is everything I wanted to ask. Here is what I took down, so you can check it.',
  'Thank you, that covers it. Before you go, here is what I recorded.',
];
export const STOP_CLOSE = 'Of course, we can stop here. Here is what I recorded so far, nothing more.';
export const NO_PROGRESS = 'I think that is everything I can usefully ask. Thank you, this was helpful.';
export const DONE_LINE = 'Thank you. Your answers are saved as shown.';

const ROLE = /\b(engineers?|developers?|devs?|designers?|backend|back-end|frontend|front-end|full[- ]?stack|data|ml|sre|devops|mobile|ios|android|platform|infra(structure)?|qa|intern|scientist|analyst|architect|cto|lead|go|rust|python|react)\b/i;
const WHEN = /\b(january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|autumn|fall|winter|last (year|month|quarter|week)|this (year|quarter|spring|summer)|\d+ (weeks?|months?|years?) ago|q[1-4]|20\d\d|weeks?|months?|years?)\b/i;
const WHO = /\b(i|we|she|he|they|cto|ceo|founders?|co-?founders?|team|panel|manager|lead|head of \w+|vp|everyone|hiring committee)\b/i;
const HOW = /\b(take[- ]home|pair(ing|ed)?|interviews?|references?|trial|exercise|tests?|portfolio|code|offer|salary|culture|gut|chemistry|system design|debrief|scorecards?|votes?|felt|because)\b/i;

export const TOPICS: Topic[] = [
  {
    id: 'hire',
    name: 'The last engineer you hired', short: 'The last engineer you hired',
    hello: 'Hi. I am an AI interviewer. I would like to hear about the last engineer you hired. You can skip any question, or stop at any time.',
    goals: [
      {
        id: 'h1', position: 1, priority: 'must_have', text: 'What role were they hiring for, and when?', label: 'Role and when',
        ask: ['To start: what role were you hiring for, and roughly when was it?', 'Let us start simple: which role was it, and when did the search happen?'],
        probe: ['Could you be a little more specific about the role, and when that was?', 'What was the job title on the posting, more or less, and which month or season?', 'If you think back to the day the role opened, what was it called and when was that?'],
        needs: [
          { key: 'role', re: ROLE, ask: ['And what was the role itself?', 'Which role was it?'] },
          { key: 'when', re: WHEN, ask: ['And roughly when was that?', 'When did that search happen, roughly?'] },
        ],
        replies: ['A senior backend engineer, in March this year.', 'We needed a mobile developer.', 'It was fine.'],
      },
      {
        id: 'h2', position: 2, priority: 'must_have', text: 'What made the search hard?', label: 'What made it hard',
        ask: ['What made that search hard?', 'What was the hardest part of finding the right person?'],
        probe: ['Could you tell me about one moment when it felt hard?', 'What happened the last time it felt stuck?', 'Was there a week when it got difficult? What was going on?'],
        replies: ['We got 400 applications in two weeks, and maybe ten could write production Go.', 'Our two best candidates took other offers while we were still scheduling.', 'Nothing much.'],
      },
      {
        id: 'h3', position: 3, priority: 'must_have', text: 'How was the final decision made?', label: 'How they decided',
        ask: ['How was the final decision made in the end?', 'When it came down to it, how did you choose?'],
        probe: ['Who was in the room for that decision, and what settled it?', 'What tipped it, the moment you knew?', 'Could you walk me through the last conversation before the offer?'],
        needs: [
          { key: 'who', re: WHO, ask: ['Who made that call in the end?', 'Who had the final say?'] },
          { key: 'how', re: HOW, ask: ['You mentioned the decision. What tipped it in the end?', 'What was it that settled the decision?'] },
        ],
        cue: /\b(made the call|decided|decision|chose|picked|went with|final say)\b/i,
        replies: ['The CTO decided after a pairing session that felt like a normal workday with us.', 'We all voted after the debrief.', 'I guess we just sort of knew.'],
      },
      {
        id: 'h4', position: 4, priority: 'must_have', text: 'What almost went wrong?', label: 'What almost went wrong',
        ask: ['Was there a point where it almost went wrong?', 'What nearly derailed the hire?'],
        probe: ['What happened just before it almost fell through?', 'Could you tell me about the moment you thought you might lose them?', 'What was the closest call?'],
        replies: ['Our offer took nine days to approve and she nearly signed somewhere else.', 'The reference check stalled for two weeks over the holidays.', "I'd rather not say."],
      },
      {
        id: 'h5', position: 5, priority: 'nice_to_have', text: 'What would they change next time?', label: 'What they would change',
        ask: ['If you ran the same search again, what would you change?', 'Looking back, what would you do differently next time?'],
        probe: ['What is the first thing you would change?', 'If you could fix one step, which one?'],
        replies: ['I would send the take-home test on day one.', 'Write the offer before the final round.', 'Not much.'],
      },
      {
        id: 'h6', position: 6, priority: 'nice_to_have', text: 'How did candidates hear about the role?', label: 'How candidates heard',
        ask: ['How did the candidates hear about the role?', 'Where did your best candidates come from?'],
        probe: ['Where did the person you hired first see it?', 'Which channel brought the strongest people?'],
        cue: /\b(referrals?|referred|linkedin|job boards?|hacker news|indeed|wellfound|angellist|recruiters?|agency|twitter|github|meetups?|careers page|word of mouth)\b/i,
        replies: ['Mostly referrals. The person we hired was referred by a friend of our CTO.', 'A Hacker News who-is-hiring post brought most of them.', 'The usual.'],
      },
    ],
    sample: {
      h1: ['We needed a senior backend engineer. We found her through a referral from an old colleague.', 'That was in March, right before we started rewriting payments.'],
      h2: ['It was fine.', 'We got about 400 applications in two weeks and maybe ten could write production Go. In the end our CTO made the call.'],
      h3: ['She picked the person whose pairing session felt like a normal workday with us.'],
      h4: ["I'd rather not say."],
      h5: ['I would send the take-home on day one.'],
      h6: ['Mostly referrals.'],
    },
  },
  {
    id: 'tool',
    name: 'The last tool you stopped using', short: 'A tool you stopped using',
    hello: 'Hi. I am an AI interviewer. I would like to hear about the last tool you stopped using. You can skip any question, or stop at any time.',
    goals: [
      {
        id: 't1', position: 1, priority: 'must_have', text: 'Which tool, and what was it used for?', label: 'Tool and its job',
        ask: ['Which tool was it, and what did you use it for?', 'To start: what was the tool, and what job did it do for you?'],
        probe: ['What did a normal week with it look like?', 'When did you last open it, and what for?', 'Could you name the tool and one thing you did with it?'],
        replies: ['Notion, for our weekly planning notes with a team of four.', 'A habit tracker app I used every morning for a year.', 'Just some app.'],
      },
      {
        id: 't2', position: 2, priority: 'must_have', text: 'When did they stop, and what happened?', label: 'When it stopped',
        ask: ['When did you stop using it, and what happened around then?', 'Can you remember when you stopped, and what was going on?'],
        probe: ['What happened the last time you opened it?', 'Was there a particular day it stopped? What happened?', 'What was different the week you stopped?'],
        needs: [{ key: 'when', re: WHEN, ask: ['And roughly when was that?', 'When was that, roughly?'] }],
        replies: ['Two months ago, after a redesign moved everything around.', 'It got slower once we had a few hundred pages.', 'It depends.'],
      },
      {
        id: 't3', position: 3, priority: 'must_have', text: 'What was the main reason?', label: 'Main reason',
        ask: ['If you had to name one reason you stopped, what would it be?', 'What was the main reason, in the end?'],
        probe: ['What did that cost you, day to day?', 'Could you give me an example of when that got in the way?', 'What made that the deciding reason?'],
        replies: ['Search took longer than asking a colleague, so the team stopped trusting it.', 'The price went up 40% at renewal.', 'Kind of a lot of things, I guess.'],
      },
      {
        id: 't4', position: 4, priority: 'must_have', text: 'What do they use instead?', label: 'What replaced it',
        ask: ['What do you use instead now?', 'What took its place?'],
        probe: ['Where does that job happen now?', 'Is there a tool doing it now, or is it a habit?', 'How do you handle it this week?'],
        cue: /\b(switched to|moved to|now use|instead|replaced it with|went back to)\b/i,
        replies: ['We moved the notes into Google Docs, one doc per week.', 'Nothing. I write it on paper now.', 'Same as always.'],
      },
      {
        id: 't5', position: 5, priority: 'nice_to_have', text: 'What would bring them back?', label: 'What would bring them back',
        ask: ['Is there anything that would bring you back?', 'What would have to change for you to try it again?'],
        probe: ['What is the one thing that would matter most?', 'If they fixed one thing, which one?'],
        replies: ['Search that finds last month’s decision in two seconds.', 'Probably nothing at this point.', 'Maybe.'],
      },
      {
        id: 't6', position: 6, priority: 'nice_to_have', text: 'Did anyone try to keep them?', label: 'Did anyone try to keep them',
        ask: ['Did anyone from the company try to keep you?', 'When you left, did they get in touch?'],
        probe: ['Did you get an email or a survey on the way out?', 'Did anyone ask why you were leaving?'],
        cue: /\b(emailed|survey|support|discount|reached out|account manager|nobody asked)\b/i,
        replies: ['They sent a survey a month later. Then they went quiet.', 'No, they did not ask.', 'Not sure.'],
      },
    ],
    sample: {
      t1: ['Notion, for weekly planning notes with my team of four.'],
      t2: ['It was fine.', 'About two months ago. Search got slow once we had a few hundred pages, so we switched to Google Docs.'],
      t3: ['Finding last month’s decisions took longer than asking someone, so we stopped trusting it.'],
      t4: ['Google Docs.'],
      t5: ["I'd rather not say."],
      t6: ['They sent a survey a month later.'],
    },
  },
  {
    id: 'form',
    name: 'The last form you gave up on', short: 'A form you gave up on',
    hello: 'Hi. I am an AI interviewer. I would like to hear about the last online form you gave up on. You can skip any question, or stop at any time.',
    goals: [
      {
        id: 'f1', position: 1, priority: 'must_have', text: 'What was the form for?', label: 'What it was for',
        ask: ['What was the form for?', 'To start: what were you trying to get done with that form?'],
        probe: ['What were you hoping would happen once you sent it?', 'Who was the form from, and what was it for?', 'What would finishing it have got you?'],
        replies: ['A council parking permit for my new flat.', 'Opening a business bank account.', 'Some sign-up thing.'],
      },
      {
        id: 'f2', position: 2, priority: 'must_have', text: 'Where in the form did they stop?', label: 'Where they stopped',
        ask: ['Where in the form did you stop?', 'Which part were you on when you gave up?'],
        probe: ['What was on the screen when you closed it?', 'Do you remember the question you were looking at?', 'Which field was it?'],
        cue: /\b(field|question|page \d|step \d|captcha|upload|password|phone number|postcode|address)\b/i,
        replies: ['Page 4, where it asked me to upload a utility bill as a PDF.', 'The password rules. It rejected six passwords in a row.', 'Somewhere near the end.'],
      },
      {
        id: 'f3', position: 3, priority: 'must_have', text: 'Why did they stop there?', label: 'Why they stopped',
        ask: ['What made you stop at that point?', 'Why there, do you think?'],
        probe: ['What did you try before giving up?', 'What would you have needed at that moment?', 'What went through your mind right then?'],
        replies: ['I only had the bill on my phone as a photo, and it wanted a PDF under 2 MB.', 'It wiped everything I had typed when I went back a page.', 'It was annoying.'],
      },
      {
        id: 'f4', position: 4, priority: 'must_have', text: 'What did they do instead?', label: 'What they did instead',
        ask: ['What did you do instead?', 'How did you get it done in the end, if you did?'],
        probe: ['Did you come back to it later, or go elsewhere?', 'What happened next?', 'Is it still not done?'],
        cue: /\b(called|phoned|emailed|gave up|went to|in person|came back|another bank|competitor)\b/i,
        replies: ['I called them and it took 40 minutes on hold.', 'I opened an account with another bank the same day.', 'Nothing much.'],
      },
      {
        id: 'f5', position: 5, priority: 'nice_to_have', text: 'What would have kept them going?', label: 'What would have helped',
        ask: ['What would have kept you going?', 'What one change would have got you to the end?'],
        probe: ['If you could change one field, which one?', 'What would a good version of that step look like?'],
        replies: ['Let me take a photo with my phone.', 'Save my progress.', 'Not sure.'],
      },
      {
        id: 'f6', position: 6, priority: 'nice_to_have', text: 'How did they find the form?', label: 'How they found it',
        ask: ['How did you find the form in the first place?', 'Where did the link come from?'],
        probe: ['Was it a search, an email, or something else?', 'Who sent you there?'],
        cue: /\b(google|searched|search|link|email|an ad|friend|website)\b/i,
        replies: ['I searched for it on Google.', 'A link in a letter from the council.', 'The usual.'],
      },
    ],
    sample: {
      f1: ['A parking permit for my new flat.'],
      f2: ['Page 4. It wanted a utility bill.', 'The upload field. It only took a PDF under 2 MB.'],
      f3: ['Maybe it was sort of my fault.', 'I only had the bill as a photo on my phone, and converting it on a phone was a mess. I gave up and called them the next day.'],
      f4: ['The call took 40 minutes on hold.'],
      f5: ['Let me take a photo instead.'],
      f6: ['A link in a letter.'],
    },
  },
];
