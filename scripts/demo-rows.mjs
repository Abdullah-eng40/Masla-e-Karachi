/**
 * Shared source of the SHOWCASE demo data (all FAKE). Used by:
 *   - scripts/generate-demo-seed.mjs   -> supabase/seed-demo.sql
 *   - src/lib/demo/demo-db.ts          -> the built-in read-only demo database (no Supabase needed)
 * Deterministic: the same rows every time. Dates are "days ago", turned into real dates by the caller.
 */
// ---------- tiny deterministic random ----------
let seed = 20260101;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));


export const CAT_IMAGE = {
  gutter_sewerage: "sewerage", road_pothole: "road", garbage: "garbage", water_supply: "water",
  electricity: "electricity", gas: "gas", street_light: "streetlight",
};

// ---------- places (public Karachi neighbourhoods; slight jitter on the pin) ----------
const PLACES = [
  ["Gulshan-e-Iqbal", "Gulshan Town", 24.9204, 67.0947], ["Gulistan-e-Johar", "Gulshan Town", 24.9180, 67.1300],
  ["North Nazimabad", "North Nazimabad Town", 24.9342, 67.0442], ["Nazimabad", "North Nazimabad Town", 24.9170, 67.0270],
  ["Korangi", "Korangi Town", 24.8300, 67.1300], ["Landhi", "Landhi Town", 24.8500, 67.2100],
  ["Saddar", "Saddar Town", 24.8607, 67.0099], ["Clifton", "Saddar Town", 24.8140, 67.0300],
  ["Malir", "Malir Town", 24.8933, 67.2060], ["Model Colony", "Malir Town", 24.9050, 67.1900],
  ["Lyari", "Lyari Town", 24.8672, 66.9990], ["Orangi Town", "Orangi Town", 24.9500, 66.9900],
  ["Baldia", "Baldia Town", 24.9100, 66.9700], ["Federal B Area", "Liaquatabad Town", 24.9350, 67.0780],
  ["Liaquatabad", "Liaquatabad Town", 24.9100, 67.0450], ["PECHS", "Jamshed Town", 24.8700, 67.0600],
  ["Gulberg", "Gulberg Town", 24.9300, 67.0600], ["Shah Faisal Colony", "Shah Faisal Town", 24.8700, 67.1500],
  ["Surjani Town", "New Karachi Town", 25.0300, 67.0500], ["New Karachi", "New Karachi Town", 25.0000, 67.0700],
];
export const AUTH = { gutter_sewerage: "kwsc", water_supply: "kwsc", road_pothole: "kmc", garbage: "sswmb",
  electricity: "k-electric", street_light: "k-electric", gas: "ssgc", sensitive_activity: "police" };

const TEXT = {
  gutter_sewerage: [
    "Gutter ka dhakkan gayab hai aur andar gehra gaddha khula hai. Kal raat ek bacha girte girte bacha.",
    "Sewerage line overflow ho rahi hai, ganda pani gali mein khara hai aur badboo se rehna mushkil hai.",
    "Main hole bhar gaya hai, pani sarak par aa raha hai. Teen din se kisi ne nahi dekha.",
    "گٹر ابل رہا ہے اور گندا پانی گھروں کے دروازوں تک آ گیا ہے۔",
  ],
  road_pothole: [
    "Main road par bara gaddha hai, motorcycle walon ko raat ko bohat mushkil hoti hai.",
    "Barish ke baad sarak toot gayi, gaariyan hichkole khati hain aur kai accident ho chuke hain.",
    "Marammat ke baad bhi gaddha dobara bann gaya, kaam kamzor tha.",
    "سڑک کے بیچ میں گہرا گڑھا ہے، رات کو بالکل نظر نہیں آتا۔",
  ],
  garbage: [
    "Kachra kai dinon se utha nahi, mohalle mein badboo phail rahi hai.",
    "Kachra kundi overflow ho gayi hai aur awara janwar kachra bikher rahe hain.",
    "Plot par kachra jala diya jata hai, dhuan ghar ghar pohanch raha hai.",
    "کچرا ہفتے بھر سے نہیں اٹھایا گیا، گلی میں بدبو ہے۔",
  ],
  water_supply: [
    "Pani ki pipeline toot gayi hai, saaf pani sarak par beh raha hai.",
    "Do hafton se nalke mein pani nahi aa raha, tanker se kaam chala rahe hain.",
    "Pani ka pressure bohat kam hai aur pani gandla aa raha hai.",
    "پانی کی لائن پھٹ گئی ہے اور صاف پانی ضائع ہو رہا ہے۔",
  ],
  electricity: [
    "Din mein 8-8 ghante load shedding hoti hai aur voltage bhi kam rehta hai.",
    "Bijli ke taar jhool rahe hain, barish mein current ka khatra hai.",
    "Transformer se cheekhne jaisi awaz aur chingariyan nikalti hain.",
    "بجلی کا کھمبا جھکا ہوا ہے اور تار نیچے لٹک رہے ہیں۔",
  ],
  gas: [
    "Subah aur shaam gas ka pressure bilkul nahi hota, chulha nahi jalta.",
    "Gas ki pipeline se leakage ki badboo aa rahi hai, khatra hai.",
    "Gas meter ka bill bohat zyada aa raha hai jabke gas aati hi nahi.",
    "گیس کا پریشر دو ہفتوں سے بہت کم ہے۔",
  ],
  street_light: [
    "Street light do hafton se kharab hai, gali mein andhera rehta hai.",
    "Park ke saamne ki saari lights band hain, raat ko chori ka dar rehta hai.",
    "Light din mein jalti rehti hai aur raat ko band, timer kharab lagta hai.",
    "گلی کی اسٹریٹ لائٹ خراب ہے، رات کو اندھیرا رہتا ہے۔",
  ],
  sensitive_activity: ["Sensitive report - exact location withheld from the public."],
};

// ---------- complaints ----------
// status plan: [status, count]
const PLAN = [
  ["published", 18], ["in_progress", 8], ["resolved_department", 5], ["resolved_community", 5],
  ["citizen_fix_pending_verification", 2], ["reopened", 2], ["pending_review", 3], ["sensitive", 2],
];
const CATS = Object.keys(CAT_IMAGE);
export const HELPERS = [
  { slug: "green-karachi-trust", en: "Green Karachi Trust", ur: "گرین کراچی ٹرسٹ", type: "ngo" },
  { slug: "karachi-care-network", en: "Karachi Care Network", ur: "کراچی کیئر نیٹ ورک", type: "ngo" },
  { slug: "ayesha-demo-volunteer", en: "Ayesha (demo volunteer)", ur: "عائشہ (ڈیمو رضاکار)", type: "individual" },
  { slug: "bilal-demo-volunteer", en: "Bilal (demo volunteer)", ur: "بلال (ڈیمو رضاکار)", type: "individual" },
];

export function buildDemoRows() {
  seed = 20260101;
  const rows = [];
  let n = 0;
for (const [status, count] of PLAN) {
  for (let i = 0; i < count; i++) {
    n++;
    const sensitive = status === "sensitive";
    const cat = sensitive ? "sensitive_activity" : CATS[(n * 3 + i) % CATS.length];
    const place = sensitive ? ["Location withheld", "Karachi", 24.87 + rnd() * 0.05, 67.03 + rnd() * 0.05] : pick(PLACES);
    const jitter = () => (rnd() - 0.5) * 0.008;
    const created = status === "pending_review" ? int(0, 1) : int(1, 40);
    let resolvedDays = null;
    if (status.startsWith("resolved")) resolvedDays = Math.max(0, created - int(2, Math.max(3, created - 1)));
    const realStatus = sensitive ? "published" : status;
    const overdue = ["published", "in_progress", "reopened"].includes(realStatus) && created >= 12 && rnd() < 0.7;
    const affected = realStatus === "pending_review" || sensitive ? 0 : int(2, 140);
    const variant = int(1, 3);
    rows.push({
      key: `d${n}`, cat, desc: pick(TEXT[cat]), area: place[0], town: place[1],
      lat: (place[2] + (sensitive ? 0 : jitter())).toFixed(5), lng: (place[3] + (sensitive ? 0 : jitter())).toFixed(5),
      auth: AUTH[cat], status: realStatus, sensitive, overdue, affected, created, resolvedDays,
      by: realStatus === "resolved_department" ? "department" : realStatus === "resolved_community" || realStatus === "citizen_fix_pending_verification" ? "community" : null,
      photo: sensitive ? null : `/images/demo/${cat}-${variant}.webp`,
      after: realStatus === "resolved_department" || realStatus === "resolved_community" || realStatus === "citizen_fix_pending_verification" ? `/images/demo/${cat}-after.webp` : null,
      helper: realStatus === "resolved_community" ? HELPERS[(n) % HELPERS.length].slug : null,
    });
  }
}

  // The three FEATURED reports (they use real-looking sample photos). Always the newest, so they open the feed.
  const featured = [
    { key: "f1", cat: "gas", status: "published", created: 0.04, affected: 86, overdue: false, area: "Gulshan-e-Iqbal", town: "Gulshan Town", lat: "24.92110", lng: "67.09320",
      desc: "Gulshan-e-Iqbal Block 13-D mein 10 din se gas nahi aa rahi. Chulha subah aur shaam dono waqt band hai, log LPG cylinder mehnge daam mein bhar rahe hain. Complaint number bhi diya, koi jawab nahi.",
      photo: "/images/demo/featured-gas.webp" },
    { key: "f2", cat: "road_pothole", status: "in_progress", created: 0.08, affected: 54, overdue: false, area: "Gulistan-e-Johar", town: "Gulshan Town", lat: "24.91850", lng: "67.13050",
      desc: "Sarak jagah jagah se toot rahi hai, daraarein gehri hoti ja rahi hain. Barish ke baad bade gaddhe ban jayenge. Motorcycle sawar roz phisal rahe hain, kisi din bara hadsa ho sakta hai.",
      photo: "/images/demo/featured-road.webp" },
    { key: "f3", cat: "garbage", status: "published", created: 0.12, affected: 121, overdue: false, area: "Saddar", town: "Saddar Town", lat: "24.86140", lng: "67.01020",
      desc: "Kachra kai hafton se nahi utha. Pura dher sarak ka aadha hissa ghair kar baitha hai, gaariyan mushkil se guzarti hain. Badboo aur makkhiyon ki wajah se bachon ka bahar niklna mushkil hai.",
      photo: "/images/demo/featured-garbage.webp" },
  ].map((f) => ({ ...f, sensitive: false, resolvedDays: null, by: null, after: null, helper: null, auth: AUTH[f.cat] }));

  return [...featured, ...rows];
}
