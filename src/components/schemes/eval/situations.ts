/**
 * Twenty-five situations for the headless evaluation. Each lists what a careful caseworker
 * would accept in the top six: a pattern over scheme names that exist in this snapshot
 * (checked by reading the database, before tuning the search), or an honest empty answer.
 */
export interface Situation {
  text: string;
  /** a top-six scheme name must match this */
  expect?: RegExp;
  /** or the page must say it found nothing */
  empty?: boolean;
  why: string;
}

export const situations: Situation[] = [
  { text: 'I am a widow in Haryana with two children, I do tailoring', expect: /widow|destitute women/i, why: 'Haryana widow pension, sewing machine and tailoring schemes exist' },
  { text: 'Farmer in Uttar Pradesh, my wheat crop was destroyed by hailstorm', expect: /fasal bima|crop/i, why: 'crop insurance (PMFBY) is central and applies in UP' },
  { text: 'I am a student from a Scheduled Caste family in Maharashtra', expect: /scholarship|freeship|matric|hostel/i, why: 'SC scholarships, state and central' },
  { text: 'I sell vegetables on a cart in Delhi and need a small loan', expect: /svanidhi|street vendor/i, why: 'PM SVANidhi is the street vendor loan scheme' },
  { text: 'I am a person with a disability in Tamil Nadu', expect: /disab|differently abled|divyang|handicap|blind|deaf/i, why: 'Tamil Nadu has many disability schemes' },
  { text: 'I am a fisherman in Kerala, my boat was damaged in the monsoon', expect: /fish|matsya/i, why: 'central fisheries schemes apply in Kerala' },
  { text: 'I am pregnant and live in Bihar, my family has a BPL card', expect: /matru|janani|maternity|pregnan|prasuti|mother/i, why: 'PMMVY, Janani Shishu Suraksha, Bihar maternity' },
  { text: 'I am 68 years old in Rajasthan and have no pension', expect: /pension|vrdh|vridh/i, why: 'old age pensions' },
  { text: 'Construction worker in Madhya Pradesh, want help for my children education', expect: /bocw|construction work|shramik|siksha|scholarship|chatravriti|chhatravriti/i, why: 'MP building and construction workers board schemes' },
  { text: 'OBC girl studying engineering in Gujarat, family income 2 lakh a year', expect: /obc|backward|sebc|scholarship/i, why: 'Gujarat and central scholarships for OBC students' },
  { text: 'Unemployed graduate in Punjab looking for skill training', expect: /skill|training|kaushal|apprentice/i, why: 'PMKVY and other training schemes' },
  { text: 'Woman in Karnataka who wants a loan to start a small business', expect: /udyogini|loan|mudra|credit|entrepreneur/i, why: 'Udyogini, Mudra' },
  { text: 'Handloom weaver from Odisha', expect: /bunakar|weaver|handloom|hathkargha|bunkar/i, why: 'central handloom schemes' },
  { text: 'I keep two cows in Haryana and want to buy more for a dairy', expect: /dairy|cattle|murrah|pashu|livestock|cow|milch/i, why: 'Haryana dairy and animal husbandry schemes' },
  { text: 'Retired army soldier living in Uttarakhand', expect: /ex.?servicem|sainik|soldier|veteran/i, why: 'ex-servicemen schemes' },
  { text: 'I am a transgender person in West Bengal and need a place to stay', expect: /transgender|garima/i, why: 'SMILE and Garima Greh' },
  { text: 'My father has cancer, we live in Goa and cannot pay for treatment', expect: /cancer|medical|treatment|mediclaim|arogya|swasthya|health/i, why: 'medical assistance in Goa' },
  { text: 'Scheduled Tribe student in Jharkhand going to college', expect: /scheduled tribe|\(st\)|tribal|munda|scholarship/i, why: 'ST scholarships' },
  { text: 'Poor family in Himachal Pradesh, need help for daughter marriage', expect: /marriage|shagun|kanyadaan|vivah/i, why: 'Shagun Yojana' },
  { text: 'Young athlete from Assam who won a state medal', expect: /sport|athlete|player|medal|khel|playfield/i, why: 'sports schemes' },
  { text: 'PhD researcher in chemistry looking for a fellowship', expect: /fellowship|research|ph\.?d|doctoral/i, why: 'central research fellowships, no state given' },
  { text: 'Muslim student in Telangana', expect: /minorit/i, why: 'minority scholarships' },
  { text: 'Auto driver from Bihar, now I live in Delhi, need insurance', expect: /suraksha bima|jeevan jyoti|aam aadmi bima|accident/i, why: 'the state is Delhi, not Bihar; central insurance schemes' },
  { text: 'I am a man in Kerala and I need a maternity benefit', empty: true, why: 'every maternity scheme here is for women; the honest answer is none' },
  { text: 'Engineering student in Karnataka from a poor family', expect: /post.?matric|college|engineering|higher|degree|professional|vidyasiri|fee|merit|scholarship/i, why: 'college-level help, not school (pre-matric) schemes' },
  { text: 'Fisherwoman in Kerala, I sell fish and need help', expect: /fish|matsya/i, why: 'only central fisheries schemes exist for Kerala in this snapshot' },
  { text: 'asdfgh qwerty', empty: true, why: 'nonsense must give an honest empty answer' },
  { text: 'what is the best recipe for butter chicken', empty: true, why: 'off-topic must give an honest empty answer' },
];
