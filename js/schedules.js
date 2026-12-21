// Standard skoletider (i minutter per time og start/slutt)
export const STANDARD_PERIODS = {
  // Mandag = 1
  1: [
    { nr: 1, fra: "08:30", til: "09:15", min: 45 },
    { nr: 2, fra: "09:15", til: "10:00", min: 45 },
    { nr: 3, fra: "10:15", til: "11:00", min: 45 },
    { nr: 4, fra: "11:45", til: "12:30", min: 45 },
    { nr: 5, fra: "12:30", til: "13:30", min: 60 }
  ],
  // Tirsdag = 2, Onsdag = 3, Torsdag = 4, Fredag = 5
  default: [
    { nr: 1, fra: "08:30", til: "09:15", min: 45 },
    { nr: 2, fra: "09:15", til: "10:00", min: 45 },
    { nr: 3, fra: "10:15", til: "11:00", min: 45 },
    { nr: 4, fra: "11:45", til: "12:30", min: 45 },
    { nr: 5, fra: "12:30", til: "13:15", min: 45 }
  ]
};

/**
 * Hjelpefunksjon: Henter standard 5 skoletimer for en ukedag (1=man, 2=tir, 3=ons, 4=tor, 5=fre)
 */
export function getStandardDayPeriods(weekday) {
  return STANDARD_PERIODS[weekday] || STANDARD_PERIODS.default;
}

/**
 * ANSATTE SINE TIMEPLANER (i antall minutter per time)
 * ---------------------------------------------------
 * 1 = mandag, 2 = tirsdag, 3 = onsdag, 4 = torsdag, 5 = fredag
 *
 * Hver liste er de 5 timene: [1. time, 2. time, 3. time, 4. time, 5. time]
 *   - 0  = fritime
 *   - 45 = full 45-minutters time
 *   - 60 = full 60-minutters time (5. time mandag)
 *   - Valgfritt tall (f.eks. 8 for 8 minutter)
 */
export const EMPLOYEE_SCHEDULES = {
  "Anders Lossius": {
    1: [45, 45, 45, 45, 60],
    2: [45, 8, 45, 45, 0],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Andre Kopperud": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 30, 0],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Arian Nawzad Tawfiq": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Ayhan Keskin": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 30, 0],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Cecilie Wallin Frikstad": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Christine Sørli": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [8, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Daniel Rossevatn": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [8, 45, 45, 45, 45], // Eks: 8 min i 1. time på onsdag
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Eddy Elisabeth Steinfeld Hallberg": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 19, 0, 0],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Elise Mariann Helbostad Daling": {
    1: [45, 45, 45, 45, 60],
    2: [12, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [0, 0, 0, 0, 0], // Fri hele torsdag
    5: [0, 0, 0, 0, 0]  // Fri hele fredag
  },
  "Filip Madsen Tysland": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Geir Andre Birkeland": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 33, 0, 0],
    3: [0, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Hamide Haidari": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 30, 0],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Hanne Løvaas": {
    1: [30, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [0, 45, 45, 45, 45]
  },
  "Ingrid Dahle": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Ingrid Hanne Sandvar Landa": {
    1: [45, 45, 45, 45, 60],
    2: [21, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 0, 0, 0],
    5: [45, 45, 45, 45, 0]
  },
  "Janne Braadland": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "June Premak": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 30, 0],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Karianne Tønnessen": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Malin Aadnevik": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Markus Sundgot Kristiansen": {
    1: [45, 45, 45, 45, 60],
    2: [0, 8, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Siril Bergum": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Susanne Kjellemo Nilsen": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 30, 0],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Tommy Champa Egeland": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 30, 0],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Tonje Eie Nordbø": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 0, 0, 0],
    4: [45, 45, 45, 45, 45],
    5: [0, 45, 45, 0, 0]
  },
  "Tor Skarprud": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Truls Abrahamsen": {
    1: [8, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Yaser Shahada Ali": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 30, 0],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Åse Reidun Svaland Kregnes": {
    1: [45, 45, 6, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 0, 0]
  }
};

/**
 * Returnerer en liste over timene til en ansatt på en gitt dato (datoISO = "YYYY-MM-DD").
 * Hvert element inneholder { nr, fra, til, min, hrs } der hrs er i 60-minutterstimer.
 */
export function getEmployeeDayPeriods(ansattNavn, datoISO) {
  const [y, m, day] = String(datoISO).split("-").map(Number);
  const d = new Date(y, (m || 1) - 1, day || 1);
  const weekday = d.getDay(); // 1=man ... 5=fre

  const basePeriods = getStandardDayPeriods(weekday);
  const customDay = EMPLOYEE_SCHEDULES[ansattNavn]?.[weekday];

  return basePeriods.map((p, idx) => {
    const min = customDay ? Number(customDay[idx] ?? p.min) : p.min;
    return {
      nr: p.nr,
      fra: p.fra,
      til: p.til,
      min,
      hrs: min / 60
    };
  });
}

/**
 * Regner ut totalt antall 60-minutterstimer for en ansatt på en gitt dato.
 */
export function calcEmployeeDayHours(ansattNavn, datoISO) {
  const periods = getEmployeeDayPeriods(ansattNavn, datoISO);
  return periods.reduce((sum, p) => sum + p.hrs, 0);
}

/**
 * Returnerer { fra, til } for en ansatts arbeidsdag ut fra første og siste time med min > 0.
 */
export function getEmployeeDayStartEnd(ansattNavn, datoISO) {
  const periods = getEmployeeDayPeriods(ansattNavn, datoISO);
  const active = periods.filter(p => p.min > 0);
  if (active.length === 0) return { fra: "", til: "" };

  const first = active[0];
  const last = active[active.length - 1];

  // Hvis siste time er avkortet (f.eks. 19 min for Eddy), regn ut eksakt sluttidspunkt
  const [h, m] = last.fra.split(":").map(Number);
  const endTotalMin = h * 60 + m + last.min;
  const endH = String(Math.floor(endTotalMin / 60)).padStart(2, "0");
  const endM = String(endTotalMin % 60).padStart(2, "0");

  return { fra: first.fra, til: `${endH}:${endM}` };
}