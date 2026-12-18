import { DEFAULT_ANSATTE } from "./data/ansatte.js";
import { DEFAULT_VIKARER } from "./data/vikarer.js";
import { PLANLEGGINGSDAGER } from "./data/planleggingsdager.js";
import { SKOLEFERIER, SOMMERFERIE_UKER, getNorskeFridager } from "./data/ferie.js";
import { USE_FIREBASE, firebaseConfig } from "./firebase-config.js";

const ARSAKER = [
  "", "Sykemelding", "Egenmelding", "Fravær svangerskap",
  "Rett til perm. m. lønn", "Perm uten lønn", "Andre permisjoner",
  "Kurs med mer", "Møter med mer", "Syk/omsorg", "Avspasering/ferie"
];

let currentYear = 2027;
let ansatte = [];
let vikarer = [];
let entries = []; // Fraværsoppføringer for valgt år
let db = null;

const ALLOWED_EMAILS = [
  "77tor@ikrs.no",
  "tor.skarprud@gmail.com"
];

let auth = null;

async function initStorage() {
  const loginScreen = document.getElementById("loginScreen");
  const loginError = document.getElementById("loginError");
  const userEmailEl = document.getElementById("userEmail");
  const btnLogout = document.getElementById("btnLogout");
  const btnGoogleLogin = document.getElementById("btnGoogleLogin");

  if (!USE_FIREBASE) {
    loginScreen.classList.add("hidden");
    await loadData();
    return;
  }

  const { initializeApp } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js");
  const { getFirestore, doc, getDoc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
  const {
    getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
  } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");

  const app = initializeApp(firebaseConfig);
  db = { fs: getFirestore(app), doc, getDoc, setDoc };
  auth = getAuth(app);

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  btnGoogleLogin.addEventListener("click", async () => {
    loginError.textContent = "";
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      loginError.textContent = "Innlogging feilet: " + err.message;
    }
  });

  btnLogout.addEventListener("click", async () => {
    await signOut(auth);
  });

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      loginScreen.classList.remove("hidden");
      btnLogout.style.display = "none";
      userEmailEl.textContent = "";
      return;
    }

    const email = (user.email || "").toLowerCase();
    if (!ALLOWED_EMAILS.includes(email)) {
      loginError.textContent = `Ingen tilgang for ${user.email}.`;
      await signOut(auth);
      return;
    }

    // Godkjent bruker
    loginError.textContent = "";
    loginScreen.classList.add("hidden");
    userEmailEl.textContent = user.email;
    btnLogout.style.display = "inline-block";
    document.getElementById("statusBadge").textContent = "Koblet til Firebase Firestore";
    await loadData();
  });
}

async function loadData() {
  if (USE_FIREBASE && db) {
    const snap = await db.getDoc(db.doc(db.fs, "config", "lists"));
    if (snap.exists()) {
      const d = snap.data();
      ansatte = d.ansatte || [...DEFAULT_ANSATTE];
      vikarer = d.vikarer || [...DEFAULT_VIKARER];
    } else {
      ansatte = [...DEFAULT_ANSATTE];
      vikarer = [...DEFAULT_VIKARER];
    }
    const eSnap = await db.getDoc(db.doc(db.fs, "years", String(currentYear)));
    entries = eSnap.exists() ? (eSnap.data().entries || []) : [];
  } else {
    ansatte = JSON.parse(localStorage.getItem("fv_ansatte")) || [...DEFAULT_ANSATTE];
    vikarer = JSON.parse(localStorage.getItem("fv_vikarer")) || [...DEFAULT_VIKARER];
    entries = JSON.parse(localStorage.getItem(`fv_entries_${currentYear}`)) || [];
  }
  renderAll();
}

async function saveLists() {
  if (USE_FIREBASE && db) {
    await db.setDoc(db.doc(db.fs, "config", "lists"), { ansatte, vikarer });
  } else {
    localStorage.setItem("fv_ansatte", JSON.stringify(ansatte));
    localStorage.setItem("fv_vikarer", JSON.stringify(vikarer));
  }
}

async function saveEntries() {
  if (USE_FIREBASE && db) {
    await db.setDoc(db.doc(db.fs, "years", String(currentYear)), { entries });
  } else {
    localStorage.setItem(`fv_entries_${currentYear}`, JSON.stringify(entries));
  }
}

// --- Hjelpefunksjoner for dato og tid ---
function getISOWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

function toISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatDateNO(iso) {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

const DAY_NAMES = ["søn", "man", "tirs", "ons", "tors", "fre", "lør"];

// Gjør "0830" eller "830" om til "08:30"
function normalizeTime(val) {
  if (!val) return "";
  const clean = String(val).trim().replace(/[^0-9:]/g, "");
  if (/^\d{3,4}$/.test(clean)) {
    const padded = clean.padStart(4, "0");
    const h = parseInt(padded.slice(0, 2), 10);
    const m = parseInt(padded.slice(2, 4), 10);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
  }
  if (/^\d{1,2}:\d{2}$/.test(clean)) {
    const [h, m] = clean.split(":");
    return `${h.padStart(2, "0")}:${m}`;
  }
  return val;
}

function timeToMin(t) {
  if (!t || !t.includes(":")) return null;
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

// Regner ut bruttotimer (F–G) og 60-min timer (med friminuttrekk for Lærer)
function calcHours(entry) {
  if (entry.status === "Trenger ikke vikar") return { raw: null, net: null };
  const s = timeToMin(entry.fra);
  const e = timeToMin(entry.til);
  if (s === null || e === null || e <= s) return { raw: null, net: null };
  const raw = (e - s) / 60;
  let net = raw;
  if (entry.stilling === "Lærer") {
    // Trekk fra lillefri (10:00–10:15) og storefri (11:00–11:45)
    const lille = Math.max(0, Math.min(e, 10 * 60 + 15) - Math.max(s, 10 * 60));
    const store = Math.max(0, Math.min(e, 11 * 60 + 45) - Math.max(s, 11 * 60));
    net = Math.max(0, raw - (lille + store) / 60);
  }
  return { raw, net };
}

function fmtNum(n) {
  return n === null || isNaN(n) ? "" : n.toFixed(2).replace(".", ",");
}

// --- Bygg årslisten med spesialdager og én samlet rad per sommerferieuke ---
function buildCalendarRows(year) {
  const fridager = getNorskeFridager(year);
  const friMap = Object.fromEntries(fridager.map(x => [x.dato, x.merknad]));
  const plMap = Object.fromEntries(PLANLEGGINGSDAGER.map(x => [x.dato, x.merknad]));
  const ferieMap = Object.fromEntries(SKOLEFERIER.map(x => [x.dato, x.merknad]));
  const sommerMap = Object.fromEntries(SOMMERFERIE_UKER.map(x => [x.uke, x.merknad]));

  const rows = [];
  const d = new Date(year, 0, 1);
  const end = new Date(year, 11, 31);
  const seenSummerWeeks = new Set();

  while (d <= end) {
    const dow = d.getDay();
    if (dow >= 1 && dow <= 5) {
      const iso = toISO(d);
      const uke = getISOWeek(d);
      if (sommerMap[uke]) {
        if (!seenSummerWeeks.has(uke)) {
          seenSummerWeeks.add(uke);
          rows.push({
            dato: iso, uke, dag: "man–fre",
            specialClass: "row-sommer", specialNote: sommerMap[uke]
          });
        }
      } else {
        let specialClass = "", specialNote = "";
        if (friMap[iso]) { specialClass = "row-fri"; specialNote = friMap[iso]; }
        else if (plMap[iso]) { specialClass = "row-pl"; specialNote = plMap[iso]; }
        else if (ferieMap[iso]) { specialClass = "row-ferie"; specialNote = ferieMap[iso]; }
        rows.push({
          dato: iso, uke, dag: DAY_NAMES[dow],
          specialClass, specialNote
        });
      }
    }
    d.setDate(d.getDate() + 1);
  }
  return rows;
}

// --- Rendering ---
function renderAll() {
  document.getElementById("headerYear").textContent = currentYear;
  document.getElementById("sumYear").textContent = currentYear;
  renderKalender();
  renderOversikt();
  renderAnsatte();
  renderVikarer();
}

function renderKalender() {
  const tbody = document.getElementById("kalenderBody");
  tbody.innerHTML = "";
  const calRows = buildCalendarRows(currentYear);

  let totalCount = 0;
  let needCount = 0;
  let totalHours = 0;

  calRows.forEach(cal => {
    const dayEntries = entries.filter(e => e.dato === cal.dato);
    const list = dayEntries.length > 0 ? dayEntries : [{ id: null, dato: cal.dato, isEmpty: true }];

    list.forEach((entry) => {
      const { raw, net } = calcHours(entry);
      if (!entry.isEmpty && entry.ansatt) {
        totalCount++;
        if (entry.status === "Trenger vikar") needCount++;
        if (net !== null) totalHours += net;
      }

      const tr = document.createElement("tr");
      if (entry.timeplan === "Ja" || entry.timeplan === "Ikke aktuelt") {
        tr.className = "row-done";
      } else if (entry.status === "Trenger vikar") {
        tr.className = "row-need";
      } else if (cal.specialClass) {
        tr.className = cal.specialClass;
      }

      tr.innerHTML = `
        <td class="center">${cal.uke}</td>
        <td class="center" style="white-space:nowrap">${formatDateNO(cal.dato)}</td>
        <td class="center">${cal.dag}</td>
        <td>${buildSelect(ansatte.map(a => a.navn), entry.ansatt || "", "ansatt")}</td>
        <td>${buildSelect(["Lærer", "Fagarbeider"], entry.stilling || "", "stilling")}</td>
        <td><input type="text" class="f-fra" value="${entry.fra || ""}" placeholder="0830" /></td>
        <td><input type="text" class="f-til" value="${entry.til || ""}" placeholder="1315" /></td>
        <td><input type="text" class="f-trinn" value="${entry.trinn || ""}" placeholder="Trinn" /></td>
        <td>${buildSelect(ARSAKER, entry.aarsak || "", "aarsak")}</td>
        <td>${buildSelect(["Trenger vikar", "Funnet vikar", "Trenger ikke vikar", "Usikker"], entry.status || "", "status")}</td>
        <td>${buildSelect(vikarer.map(v => v.navn), entry.vikar || "", "vikar")}</td>
        <td class="num">${fmtNum(raw)}</td>
        <td class="num">${fmtNum(net)}</td>
        <td>${buildSelect(["Ja", "Nei", "Ikke aktuelt"], entry.timeplan || "", "timeplan")}</td>
        <td><input type="text" class="f-notat" value="${entry.notat || cal.specialNote || ""}" /></td>
        <td class="center" style="white-space:nowrap">
          <button class="btn-icon btn-dup" title="Legg til ny rad på samme dag">＋</button>
          ${!entry.isEmpty ? '<button class="btn-icon btn-del" title="Slett denne raden">🗑</button>' : ""}
        </td>
      `;

      // Håndter endringer
      const ensureEntry = () => {
        if (entry.isEmpty) {
          const newE = {
            id: crypto.randomUUID(), dato: cal.dato,
            ansatt: "", stilling: "", fra: "", til: "", trinn: "",
            aarsak: "", status: "", vikar: "", timeplan: "", notat: ""
          };
          entries.push(newE);
          return newE;
        }
        return entry;
      };

      tr.querySelector('[data-field="ansatt"]').addEventListener("change", (ev) => {
        const e = ensureEntry();
        e.ansatt = ev.target.value;
        const found = ansatte.find(a => a.navn === e.ansatt);
        if (found) {
          e.stilling = found.stilling || e.stilling;
          e.trinn = found.trinn || e.trinn;
        }
        saveEntries(); renderAll();
      });

      ["stilling", "aarsak", "status", "timeplan"].forEach(f => {
        tr.querySelector(`[data-field="${f}"]`).addEventListener("change", (ev) => {
          const e = ensureEntry();
          e[f] = ev.target.value;
          saveEntries(); renderAll();
        });
      });

      tr.querySelector('[data-field="vikar"]').addEventListener("change", (ev) => {
        const e = ensureEntry();
        e.vikar = ev.target.value;
        if (e.vikar) e.status = "Funnet vikar";
        else if (e.status === "Funnet vikar") e.status = "Trenger vikar";
        saveEntries(); renderAll();
      });

      tr.querySelector(".f-fra").addEventListener("change", (ev) => {
        const e = ensureEntry();
        e.fra = normalizeTime(ev.target.value);
        saveEntries(); renderAll();
      });

      tr.querySelector(".f-til").addEventListener("change", (ev) => {
        const e = ensureEntry();
        e.til = normalizeTime(ev.target.value);
        saveEntries(); renderAll();
      });

      tr.querySelector(".f-trinn").addEventListener("change", (ev) => {
        const e = ensureEntry();
        e.trinn = ev.target.value;
        saveEntries();
      });

      tr.querySelector(".f-notat").addEventListener("change", (ev) => {
        const e = ensureEntry();
        e.notat = ev.target.value;
        saveEntries();
      });

      tr.querySelector(".btn-dup").addEventListener("click", () => {
        entries.push({
          id: crypto.randomUUID(), dato: cal.dato,
          ansatt: "", stilling: "", fra: "", til: "", trinn: "",
          aarsak: "", status: "", vikar: "", timeplan: "", notat: ""
        });
        saveEntries(); renderAll();
      });

const delBtn = tr.querySelector(".btn-del");
      if (delBtn) {
        delBtn.addEventListener("click", () => {
          const desc = `${formatDateNO(cal.dato)}${entry.ansatt ? " – " + entry.ansatt : ""}`;
          if (!confirm(`Er du sikker på at du vil slette fraværsraden (${desc})?`)) return;
          entries = entries.filter(x => x.id !== entry.id);
          saveEntries(); renderAll();
        });
      }

      tbody.appendChild(tr);
    });
  });

  document.getElementById("sumCount").textContent = totalCount;
  document.getElementById("sumNeed").textContent = needCount;
  document.getElementById("sumHours").textContent = fmtNum(totalHours);
}

function buildSelect(options, selected, field) {
  const opts = ['<option value=""></option>']
    .concat(options.filter(Boolean).map(o => `<option value="${o}" ${o === selected ? "selected" : ""}>${o}</option>`));
  return `<select data-field="${field}">${opts.join("")}</select>`;
}

function renderOversikt() {
  // 1. Oppsummering per ansatt
  const ab = document.getElementById("oversiktAnsatteBody");
  ab.innerHTML = ansatte.map(a => {
    const list = entries.filter(e => e.ansatt === a.navn);
    const hrs = list.reduce((sum, e) => sum + (calcHours(e).net || 0), 0);
    return `<tr><td>${a.navn}</td><td>${a.stilling}</td><td>${a.trinn || ""}</td><td class="num">${list.length}</td><td class="num">${fmtNum(hrs)}</td></tr>`;
  }).join("");

  // 2. Full vikaroversikt med låste del-summer (perioder)
  const container = document.getElementById("oversiktVikarerContainer");
  container.innerHTML = "";

  vikarer.forEach(v => {
    const allList = entries.filter(e => e.vikar === v.navn);
    const totalHours = allList.reduce((sum, e) => sum + (calcHours(e).net || 0), 0);
    const pendingCount = allList.filter(e => e.timeplan !== "Ja" && e.timeplan !== "Ikke aktuelt").length;

    const card = document.createElement("div");
    card.className = "vikar-card";

    if (allList.length === 0) {
      card.innerHTML = `
        <div class="vikar-card-header">
          <h3>${v.navn}</h3>
          <span class="vikar-card-meta">Ingen oppdrag i ${currentYear}</span>
        </div>
      `;
      container.appendChild(card);
      return;
    }

    // Del opp i låste perioder (batch 1, 2, 3...) og nye/usummerte rader (batch = null/undefined)
    const batchNums = [...new Set(allList.filter(e => e.batch).map(e => e.batch))].sort((a, b) => a - b);
    const maxBatch = batchNums.length > 0 ? Math.max(...batchNums) : 0;
    const unbatched = allList
      .filter(e => !e.batch)
      .sort((a, b) => a.dato.localeCompare(b.dato) || (a.fra || "").localeCompare(b.fra || ""));

    card.innerHTML = `
      <div class="vikar-card-header">
        <h3>${v.navn}</h3>
        <span class="vikar-card-meta">
          ${allList.length} oppdrag · Total: ${fmtNum(totalHours)} t
          ${pendingCount > 0 ? `· <span class="text-red">${pendingCount} ikke ført i Timeplan</span>` : `· <span style="color:#1a7f37">Alt ført i Timeplan ✓</span>`}
        </span>
      </div>
      <div class="table-wrap" style="border:none;border-radius:0;">
        <table>
          <thead>
            <tr>
              <th>Dato</th>
              <th>Fra kl</th>
              <th>Til kl</th>
              <th>Total (60-min)</th>
              <th>Fraværende</th>
              <th>Stilling / Trinn</th>
              <th>Årsak</th>
              <th>Notat</th>
              <th>Lagt inn i Timeplan</th>
              <th class="center">Periode</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      </div>
    `;

    const tbody = card.querySelector("tbody");

    // Hjelper for å lage én vanlig oppdragsrad
    const appendEntryRow = (entry, isNewAfterBatch) => {
      const { net } = calcHours(entry);
      const tr = document.createElement("tr");
      if (isNewAfterBatch) {
        tr.className = "row-new-pending";
      } else if (entry.timeplan === "Ja" || entry.timeplan === "Ikke aktuelt") {
        tr.className = "row-done";
      }

      tr.innerHTML = `
        <td class="center" style="white-space:nowrap">
          ${formatDateNO(entry.dato)}${isNewAfterBatch ? '<span class="badge-new">Ny</span>' : ""}
        </td>
        <td class="center">${entry.fra || ""}</td>
        <td class="center">${entry.til || ""}</td>
        <td class="num"><strong>${fmtNum(net)}</strong></td>
        <td>${entry.ansatt || ""}</td>
        <td>${[entry.stilling, entry.trinn].filter(Boolean).join(" / ")}</td>
        <td>${entry.aarsak || ""}</td>
        <td>${entry.notat || ""}</td>
        <td>${buildSelect(["Ja", "Nei", "Ikke aktuelt"], entry.timeplan || "", "timeplan")}</td>
        <td class="center">
          ${entry.batch ? `P${entry.batch}` : '<span style="color:#888;font-size:11px;">Ikke summert</span>'}
        </td>
      `;

      tr.querySelector('[data-field="timeplan"]').addEventListener("change", (ev) => {
        entry.timeplan = ev.target.value;
        saveEntries();
        renderAll();
      });

      tbody.appendChild(tr);
    };

    // A) Tegn alle låste perioder (del-summer) først
    batchNums.forEach(bNum => {
      const bList = allList
        .filter(e => e.batch === bNum)
        .sort((a, b) => a.dato.localeCompare(b.dato) || (a.fra || "").localeCompare(b.fra || ""));

      let bHours = 0;
      bList.forEach(entry => {
        bHours += (calcHours(entry).net || 0);
        appendEntryRow(entry, false);
      });

      const subTr = document.createElement("tr");
      subTr.className = "row-subtotal";
      subTr.innerHTML = `
        <td colspan="3">Del-sum P${bNum} (${formatDateNO(bList[0].dato)} – ${formatDateNO(bList[bList.length - 1].dato)}, ${bList.length} oppdrag)</td>
        <td class="num">${fmtNum(bHours)}</td>
        <td colspan="5" style="font-weight:400; font-size:12px;">
          Låst summering (nye oppføringer med eldre dato legges under denne)
        </td>
        <td class="center">
          <button class="btn-icon btn-unlock-batch" title="Løs opp denne del-summen">✕</button>
        </td>
      `;
      subTr.querySelector(".btn-unlock-batch").addEventListener("click", () => {
        if (!confirm(`Vil du løse opp del-sum P${bNum} for ${v.navn}? (Timene blir ikke slettet.)`)) return;
        bList.forEach(e => { e.batch = null; });
        saveEntries();
        renderAll();
      });
      tbody.appendChild(subTr);
    });

    // B) Tegn alle nye / usummerte oppdrag UNDER forrige del-sum
    if (unbatched.length > 0) {
      const unbatchedHours = unbatched.reduce((s, e) => s + (calcHours(e).net || 0), 0);
      unbatched.forEach(entry => appendEntryRow(entry, batchNums.length > 0));

      const actionTr = document.createElement("tr");
      actionTr.style.background = "#f8f9fb";
      actionTr.innerHTML = `
        <td colspan="3" style="font-weight:600; color:#57606a;">
          ${batchNums.length > 0 ? "Nye / etterregistrerte oppdrag:" : "Ikke summert ennå:"} ${unbatched.length} oppdrag
        </td>
        <td class="num" style="font-weight:700;">${fmtNum(unbatchedHours)}</td>
        <td colspan="6" style="text-align:right; padding-right:8px;">
          <button class="btn-sum btn-close-batch">Σ Summer nye som P${maxBatch + 1}</button>
        </td>
      `;
      actionTr.querySelector(".btn-close-batch").addEventListener("click", () => {
        unbatched.forEach(e => { e.batch = maxBatch + 1; });
        saveEntries();
        renderAll();
      });
      tbody.appendChild(actionTr);
    }

    container.appendChild(card);
  });
}

function renderAnsatte() {
  const tbody = document.getElementById("ansatteBody");
  tbody.innerHTML = "";
  ansatte.forEach(a => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><input value="${a.navn}" data-k="navn" /></td>
      <td>${buildSelect(["Lærer", "Fagarbeider"], a.stilling, "stilling")}</td>
      <td><input value="${a.trinn || ""}" data-k="trinn" placeholder="f.eks. 2. trinn" /></td>
      <td><input value="${a.info || ""}" data-k="info" /></td>
      <td class="center"><button class="btn-icon">🗑</button></td>
    `;
    tr.querySelector('[data-k="navn"]').addEventListener("change", e => { a.navn = e.target.value; saveLists(); renderAll(); });
    tr.querySelector('[data-field="stilling"]').addEventListener("change", e => { a.stilling = e.target.value; saveLists(); });
    tr.querySelector('[data-k="trinn"]').addEventListener("change", e => { a.trinn = e.target.value; saveLists(); });
    tr.querySelector('[data-k="info"]').addEventListener("change", e => { a.info = e.target.value; saveLists(); });
    tr.querySelector(".btn-icon").addEventListener("click", () => {
      if (!confirm(`Er du sikker på at du vil slette ansatt «${a.navn}»?`)) return;
      ansatte = ansatte.filter(x => x.id !== a.id);
      saveLists(); renderAll();
    });
    tbody.appendChild(tr);
  });
}

function renderVikarer() {
  const tbody = document.getElementById("vikarerBody");
  tbody.innerHTML = "";
  vikarer.forEach(v => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><input value="${v.navn}" data-k="navn" /></td>
      <td><input value="${v.info || ""}" data-k="info" /></td>
      <td class="center"><button class="btn-icon">🗑</button></td>
    `;
    tr.querySelector('[data-k="navn"]').addEventListener("change", e => { v.navn = e.target.value; saveLists(); renderAll(); });
    tr.querySelector('[data-k="info"]').addEventListener("change", e => { v.info = e.target.value; saveLists(); });
    tr.querySelector(".btn-icon").addEventListener("click", () => {
      if (!confirm(`Er du sikker på at du vil slette vikar «${v.navn}»?`)) return;
      vikarer = vikarer.filter(x => x.id !== v.id);
      saveLists(); renderAll();
    });
    tbody.appendChild(tr);
  });
}

// --- Fanebytte & knapper ---
document.querySelectorAll(".tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
  });
});

document.getElementById("yearSelect").addEventListener("change", (e) => {
  currentYear = Number(e.target.value);
  loadData();
});

document.getElementById("btnAddAnsatt").addEventListener("click", () => {
  ansatte.push({ id: crypto.randomUUID(), navn: "Ny ansatt", stilling: "Lærer", trinn: "", info: "" });
  saveLists(); renderAll();
});

document.getElementById("btnAddVikar").addEventListener("click", () => {
  vikarer.push({ id: crypto.randomUUID(), navn: "Ny vikar", info: "Vikar" });
  saveLists(); renderAll();
});

document.getElementById("btnAddEntry").addEventListener("click", () => {
  const todayISO = toISO(new Date());
  entries.push({
    id: crypto.randomUUID(),
    dato: todayISO.startsWith(String(currentYear)) ? todayISO : `${currentYear}-01-04`,
    ansatt: "", stilling: "", fra: "", til: "", trinn: "",
    aarsak: "", status: "Trenger vikar", vikar: "", timeplan: "", notat: ""
  });
  saveEntries(); renderAll();
});

document.getElementById("btnPrintVikarer").addEventListener("click", () => {
  window.print();
});

initStorage();