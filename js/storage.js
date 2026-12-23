import { DEFAULT_ANSATTE } from "../data/ansatte.js";
import { DEFAULT_VIKARER } from "../data/vikarer.js";
import { USE_FIREBASE, firebaseConfig } from "../firebase-config.js";
import { buildCalendarRows, calcHours, formatDateNO, showToast } from "./utils.js";

const ALLOWED_EMAILS = [
  "77tor@ikrs.no",
  "tor.skarprud@gmail.com"
];

let db = null;
let auth = null;

export async function initStorage(onReady) {
  const loginScreen = document.getElementById("loginScreen");
  const loginError = document.getElementById("loginError");
  const userEmailEl = document.getElementById("userEmail");
  const btnLogout = document.getElementById("btnLogout");
  const btnGoogleLogin = document.getElementById("btnGoogleLogin");

  if (!USE_FIREBASE) {
    loginScreen?.classList.add("hidden");
    await onReady();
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

  btnGoogleLogin?.addEventListener("click", async () => {
    loginError.textContent = "";
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      loginError.textContent = "Innlogging feilet: " + err.message;
    }
  });

  btnLogout?.addEventListener("click", async () => {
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

    loginError.textContent = "";
    loginScreen.classList.add("hidden");
    userEmailEl.textContent = user.email;
    btnLogout.style.display = "inline-block";
    document.getElementById("statusBadge").textContent = "Koblet til Firebase Firestore";
    await onReady();
  });
}

export async function loadDataFromStorage(year) {
  let ansatte, vikarer, entries;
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
    const eSnap = await db.getDoc(db.doc(db.fs, "years", String(year)));
    entries = eSnap.exists() ? (eSnap.data().entries || []) : [];
  } else {
    ansatte = JSON.parse(localStorage.getItem("fv_ansatte")) || [...DEFAULT_ANSATTE];
    vikarer = JSON.parse(localStorage.getItem("fv_vikarer")) || [...DEFAULT_VIKARER];
    entries = JSON.parse(localStorage.getItem(`fv_entries_${year}`)) || [];
  }

  return { ansatte, vikarer, entries };
}

export async function saveListsToStorage(ansatte, vikarer) {
  if (USE_FIREBASE && db) {
    await db.setDoc(db.doc(db.fs, "config", "lists"), { ansatte, vikarer });
  } else {
    localStorage.setItem("fv_ansatte", JSON.stringify(ansatte));
    localStorage.setItem("fv_vikarer", JSON.stringify(vikarer));
  }
  showToast("Lagret ✓");
}

export async function saveEntriesToStorage(year, entries) {
  // Fjern eventuelle `undefined`-verdier som Firestore nekter å lagre
const cleanEntries = JSON.parse(JSON.stringify(entries));

  if (USE_FIREBASE && db) {
    try {
      await db.setDoc(db.doc(db.fs, "years", String(year)), { entries: cleanEntries });
      showToast("Lagret ✓");
    } catch (err) {
      console.error("Kunne ikke lagre til Firestore:", err);
      alert("Lagring til databasen feilet: " + err.message);
    }
  } else {
    localStorage.setItem(`fv_entries_${year}`, JSON.stringify(cleanEntries));
    showToast("Lagret ✓");
  }
}

export function initExports(getState) {
  const btnJson = document.getElementById("btnExportJson");
  const btnExcel = document.getElementById("btnExportExcel");

  btnJson?.addEventListener("click", () => {
    const { currentYear, ansatte, vikarer, entries } = getState();
    const payload = {
      exportedAt: new Date().toISOString(),
      year: currentYear,
      ansatte,
      vikarer,
      entries
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fravaer-vikar-backup-${currentYear}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  btnExcel?.addEventListener("click", () => {
    if (typeof XLSX === "undefined") {
      alert("Excel-biblioteket ble ikke lastet. Sjekk at SheetJS <script>-linjen ligger i index.html og at du har internett.");
      return;
    }

    const { currentYear, entries } = getState();
    const calRows = buildCalendarRows(currentYear);
    const rows = [];

    calRows.forEach(cal => {
      const dayEntries = entries.filter(e => e.dato === cal.dato);
      const list = dayEntries.length > 0 ? dayEntries : [{ isEmpty: true }];

      list.forEach(entry => {
        const { raw, net } = entry.isEmpty ? { raw: null, net: null } : calcHours(entry);
        rows.push({
          "Uke": cal.uke,
          "Dato": formatDateNO(cal.dato),
          "Dag": cal.dag,
          "Fraværende": entry.ansatt || "",
          "Stilling": entry.stilling || "",
          "Fra kl": entry.fra || "",
          "Til kl": entry.til || "",
          "Trinn": entry.trinn || "",
          "Årsak": entry.aarsak || "",
          "Status vikar": entry.status || "",
          "Vikar / Lønnskode": entry.vikar || "",
          "Timer (F–G)": raw !== null ? Number(raw.toFixed(2)) : "",
          "Total (60-min)": net !== null ? Number(net.toFixed(2)) : "",
          "Lagt inn i Timeplan": entry.timeplan || "",
          "Notat": entry.notat || cal.specialNote || ""
        });
      });
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = [
      { wch: 5 }, { wch: 11 }, { wch: 8 }, { wch: 24 }, { wch: 13 },
      { wch: 8 }, { wch: 8 }, { wch: 10 }, { wch: 22 }, { wch: 18 },
      { wch: 22 }, { wch: 11 }, { wch: 13 }, { wch: 16 }, { wch: 28 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Kalender ${currentYear}`);
    XLSX.writeFile(wb, `fravaer-vikar-kalender-${currentYear}.xlsx`);
  });
}

export function initImportJson(getState, onImport) {
  const btn = document.getElementById("btnImportJson");
  const fileInput = document.getElementById("importJsonFile");
  if (!btn || !fileInput) return;

  btn.addEventListener("click", () => {
    document.getElementById("dropdownMenu")?.classList.add("hidden");
    fileInput.value = "";
    fileInput.click();
  });

  fileInput.addEventListener("change", async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const importedEntries = Array.isArray(data) ? data : data.entries;

      if (!Array.isArray(importedEntries)) {
        alert("Ugyldig JSON-fil: Fant ingen liste med oppføringer.");
        return;
      }

      const { currentYear } = getState();
      const ok = confirm(
        `Fant ${importedEntries.length} oppføringer i «${file.name}».\n\nDette vil erstatte oppføringene for ${currentYear}. Vil du fortsette?`
      );
      if (!ok) return;

      await onImport(importedEntries);
      showToast(`Importerte ${importedEntries.length} oppføringer ✓`);
    } catch (err) {
      alert("Kunne ikke lese JSON-filen: " + err.message);
    }
  });
}