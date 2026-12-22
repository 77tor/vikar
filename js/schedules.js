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

// Henter standard 5 skoletimer for en ukedag (1=man ... 5=fre)
export function getStandardDayPeriods(weekday) {
  return STANDARD_PERIODS[weekday] || STANDARD_PERIODS.default;
}

// Ansattes standard timeplaner (minutter per time)
// 1=man, 2=tir, 3=ons, 4=tor, 5=fre
// Tallene er [1. time, 2. time, 3. time, 4. time, 5. time] (0 = fritime)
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
    2: [15, 45, 45, 45, 45],
    3: [45, 45, 45, 30, 0],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },

"Arian Nawzad Tawfiq": [
    {
      fra: "2027-01-01",
      til: "2027-03-26",
      notat: "Vikar for Markus",
      fredagPartall: "even",
      plan: {
        1: [0, 0, 0, 0, 0],
        2: [45, 45, 45, 45, 45],
        3: [0, 0, 0, 0, 0],
        4: [45, 45, 45, 45, 45],
        5: [45, 45, 45, 45, 45]
      }
    },
    {
      fra: "2027-03-27",
      til: "2027-07-31",
      notat: "70% vikar",
      plan: {
        1: [45, 45, 45, 45, 60],
        2: [45, 45, 45, 0, 0],
        3: [45, 45, 45, 45, 45],
        4: [0, 0, 0, 0, 0],
        5: [45, 45, 45, 45, 45]
      }
    }
  ],

  "Ayhan Keskin": {
    1: [15, 45, 45, 45, 60],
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
    3: [8, 45, 45, 45, 45],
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
    4: [0, 0, 0, 0, 0],
    5: [0, 0, 0, 0, 0]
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
    4: [0, 0, 0, 0, 0],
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
    2: [0, 0, 0, 0, 0],
    3: [0, 0, 0, 0, 0],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Karianne Tønnessen": {
    1: [0, 0, 0, 0, 0],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 30, 0],
    4: [0, 0, 0, 0, 0],
    5: [0, 0, 0, 0, 0]
  },
"Malin Aadnevik": [
    {
      fra: "2027-01-01",
      til: "2027-03-26",
      notat: "Permisjon",
      plan: {
        1: [0, 0, 0, 0, 0],
        2: [0, 0, 0, 0, 0],
        3: [0, 0, 0, 0, 0],
        4: [0, 0, 0, 0, 0],
        5: [0, 0, 0, 0, 0]
      }
    },
    {
      fra: "2027-03-27",
      til: "2099-12-31",
      notat: "Full jobb",
      plan: {
        1: [45, 45, 45, 45, 60],
        2: [45, 45, 45, 45, 45],
        3: [45, 45, 45, 45, 45],
        4: [45, 45, 45, 45, 45],
        5: [45, 45, 45, 45, 45]
      }
    }
  ],
"Markus Sundgot Kristiansen": [
    {
      fra: "2027-01-01",
      til: "2027-03-26",
      notat: "Man/ons + annenhver fre",
      // "odd" = jobber fredag i oddetallsuker (1, 3, 5...)
      // "even" = jobber fredag i partallsuker (2, 4, 6...)
      fredagPartall: "odd",
      plan: {
        1: [45, 45, 45, 45, 60],
        2: [0, 0, 0, 0, 0],
        3: [45, 45, 45, 45, 45],
        4: [0, 0, 0, 0, 0],
        5: [45, 45, 45, 45, 45] // Gjelder bare på arbeidsfredagene
      }
    },
    {
      fra: "2027-03-27",
      til: "2099-12-31",
      notat: "100% permisjon",
      plan: {
        1: [0, 0, 0, 0, 0],
        2: [0, 0, 0, 0, 0],
        3: [0, 0, 0, 0, 0],
        4: [0, 0, 0, 0, 0],
        5: [0, 0, 0, 0, 0]
      }
    }
  ],
  "Siril Bergum": {
    1: [45, 45, 45, 45, 60],
    2: [45, 45, 45, 45, 45],
    3: [45, 45, 45, 45, 45],
    4: [45, 45, 45, 45, 45],
    5: [45, 45, 45, 45, 45]
  },
  "Susanne Kjellemo Nilsen": {
        1: [0, 0, 0, 0, 0],
        2: [0, 0, 0, 0, 0],
        3: [0, 0, 0, 0, 0],
        4: [0, 0, 0, 0, 0],
        5: [0, 0, 0, 0, 0]
  },
  "Tommy Champa Egeland": {
        1: [0, 0, 0, 0, 0],
        2: [0, 0, 0, 0, 0],
        3: [0, 0, 0, 0, 0],
        4: [0, 0, 0, 0, 0],
        5: [0, 0, 0, 0, 0]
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

// Hjelpefunksjon for å finne ISO-ukenummer for en dato
function getISOWeekNumber(dateObj) {
  const d = new Date(Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

// Aktiv timeplan som kan oppdateres fra nettsiden
let activeSchedules = EMPLOYEE_SCHEDULES;

export function setActiveSchedules(schedulesObj) {
  activeSchedules = schedulesObj || EMPLOYEE_SCHEDULES;
}

// Finner riktig plan-objekt for en ansatt på en gitt dato
export function resolveEmployeeScheduleForDate(ansattNavn, datoISO) {
  const raw = activeSchedules[ansattNavn];
  if (!raw) return null;

  // Hvis det er en liste med perioder (f.eks. Malin og Markus)
  if (Array.isArray(raw)) {
    const match = raw.find(p => (!p.fra || datoISO >= p.fra) && (!p.til || datoISO <= p.til));
    return match || null;
  }

  // Vanlig fast timeplan
  return { plan: raw };
}

// Henter timene til en ansatt på en gitt dato (YYYY-MM-DD)
export function getEmployeeDayPeriods(ansattNavn, datoISO) {
  const [y, m, day] = String(datoISO).split("-").map(Number);
  const d = new Date(y, (m || 1) - 1, day || 1);
  const weekday = d.getDay();

  const basePeriods = getStandardDayPeriods(weekday);
  const resolved = resolveEmployeeScheduleForDate(ansattNavn, datoISO);

  // Sjekk annenhver fredag hvis fredagPartall er satt ("odd" eller "even")
  let isOffFriday = false;
  if (weekday === 5 && resolved?.fredagPartall) {
    const weekNr = getISOWeekNumber(d);
    const isEven = weekNr % 2 === 0;
    if (resolved.fredagPartall === "even" && !isEven) isOffFriday = true;
    if (resolved.fredagPartall === "odd" && isEven) isOffFriday = true;
  }

  const customDay = resolved?.plan?.[weekday];

  return basePeriods.map((p, idx) => {
    let min = customDay ? Number(customDay[idx] ?? p.min) : p.min;
    if (isOffFriday) min = 0;
    return {
      nr: p.nr,
      fra: p.fra,
      til: p.til,
      min,
      hrs: min / 60
    };
  });
}

// Regner ut totalt antall 60-minutterstimer for en ansatt på en dato
export function calcEmployeeDayHours(ansattNavn, datoISO) {
  const periods = getEmployeeDayPeriods(ansattNavn, datoISO);
  return periods.reduce((sum, p) => sum + p.hrs, 0);
}

// Returnerer første starttidspunkt og siste sluttidspunkt for dagen
export function getEmployeeDayStartEnd(ansattNavn, datoISO) {
  const periods = getEmployeeDayPeriods(ansattNavn, datoISO);
  const active = periods.filter(p => p.min > 0);
  if (active.length === 0) return { fra: "", til: "" };

  const first = active[0];
  const last = active[active.length - 1];

  const [h, m] = last.fra.split(":").map(Number);
  const endTotalMin = h * 60 + m + last.min;
  const endH = String(Math.floor(endTotalMin / 60)).padStart(2, "0");
  const endM = String(endTotalMin % 60).padStart(2, "0");

  return { fra: first.fra, til: `${endH}:${endM}` };
}