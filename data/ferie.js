export const SKOLEFERIER = [
  { dato: "2027-02-22", merknad: "Vinterferie uke 8" },
  { dato: "2027-02-23", merknad: "Vinterferie uke 8" },
  { dato: "2027-02-24", merknad: "Vinterferie uke 8" },
  { dato: "2027-02-25", merknad: "Vinterferie uke 8" },
  { dato: "2027-02-26", merknad: "Vinterferie uke 8" },
  { dato: "2027-03-22", merknad: "Påskeferie" },
  { dato: "2027-03-23", merknad: "Påskeferie" },
  { dato: "2027-03-24", merknad: "Påskeferie" },
  { dato: "2027-10-04", merknad: "Høstferie uke 40" },
  { dato: "2027-10-05", merknad: "Høstferie uke 40" },
  { dato: "2027-10-06", merknad: "Høstferie uke 40" },
  { dato: "2027-10-07", merknad: "Høstferie uke 40" },
  { dato: "2027-10-08", merknad: "Høstferie uke 40" },
  { dato: "2027-12-22", merknad: "Juleferie" },
  { dato: "2027-12-23", merknad: "Juleferie" },
  { dato: "2027-12-24", merknad: "Juleferie" },
  { dato: "2027-12-27", merknad: "Juleferie" },
  { dato: "2027-12-28", merknad: "Juleferie" },
  { dato: "2027-12-29", merknad: "Juleferie" },
  { dato: "2027-12-30", merknad: "Juleferie" },
  { dato: "2027-12-31", merknad: "Juleferie" }

// === 2028 (legg til når skoleruta for 2027/2028 er klar) ===
  // { dato: "2028-02-21", merknad: "Vinterferie uke 8" },
];

// Sommerferie-uker (vises som én samlet gul ukerad i kalenderen)
export const SOMMERFERIE_UKER = [
  // === 2026 ===
  { year: 2026, uke: 25, merknad: "Sommerferie uke 25" },
  { year: 2026, uke: 26, merknad: "Sommerferie uke 26" },
  { year: 2026, uke: 27, merknad: "Sommerferie uke 27" },
  { year: 2026, uke: 28, merknad: "Sommerferie uke 28" },
  { year: 2026, uke: 29, merknad: "Sommerferie uke 29" },
  { year: 2026, uke: 30, merknad: "Sommerferie uke 30" },
  { year: 2026, uke: 31, merknad: "Sommerferie uke 31" },
  { year: 2026, uke: 32, merknad: "Sommerferie uke 32" },  

// === 2027 ===
  { year: 2027, uke: 25, merknad: "Sommerferie uke 25" },
  { year: 2027, uke: 26, merknad: "Sommerferie uke 26" },
  { year: 2027, uke: 27, merknad: "Sommerferie uke 27" },
  { year: 2027, uke: 28, merknad: "Sommerferie uke 28" },
  { year: 2027, uke: 29, merknad: "Sommerferie uke 29" },
  { year: 2027, uke: 30, merknad: "Sommerferie uke 30" },
  { year: 2027, uke: 31, merknad: "Sommerferie uke 31" },
  { year: 2027, uke: 32, merknad: "Sommerferie uke 32" },

  // === 2028 (legg til / juster uker når skoleruta for 2027/2028 er klar) ===
  // { year: 2028, uke: 25, merknad: "Sommerferie uke 25" },
  // { year: 2028, uke: 26, merknad: "Sommerferie uke 26" },
];

// Beregner 1. påskedag (Meeus/Jones/Butcher) for å få riktige helligdager hvert år
function getEasterDate(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function toISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getNorskeFridager(year) {
  const easter = getEasterDate(year);
  return [
    { dato: `${year}-01-01`, merknad: "Første nyttårsdag" },
    { dato: toISO(addDays(easter, -3)), merknad: "Skjærtorsdag" },
    { dato: toISO(addDays(easter, -2)), merknad: "Langfredag" },
    { dato: toISO(addDays(easter, 1)), merknad: "2. påskedag" },
    { dato: `${year}-05-01`, merknad: "Arbeidernes dag" },
    { dato: toISO(addDays(easter, 39)), merknad: "Kristi himmelfartsdag" },
    { dato: `${year}-05-17`, merknad: "Grunnlovsdagen" },
    { dato: toISO(addDays(easter, 50)), merknad: "2. pinsedag" },
    { dato: `${year}-12-25`, merknad: "1. juledag" },
    { dato: `${year}-12-26`, merknad: "2. juledag" }
  ];
}