"use strict";

/*
 * Slotwise – Smart Parking System
 * -------------------------------
 * Main sections:
 * 1. CONFIG and reusable helper functions
 * 2. Store: reads, changes and saves application data
 * 3. App: creates the pages and handles user actions
 */

// -----------------------------------------------------------------------------
// 1. CONFIGURATION AND HELPERS
// -----------------------------------------------------------------------------

const CONFIG = {
  KEY: "slotwise-v2", // localStorage data key
  RATE: 10,           // rupees per 15 minutes
  BAYS: 24,
  PAL: [
    "#C23B2E",
    "#2A6FDB",
    "#6B7A86",
    "#2F8F5E",
    "#8A5CC4",
    "#D4772A",
    "#2B8A9B"
  ]
};

const MIN = 60000;    // One minute in milliseconds
const DAY = 86400000; // One day in milliseconds

// Short DOM helpers
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

// Add a leading zero: 7 becomes "07"
const pad = (number) => String(number).padStart(2, "0");

// Make text safe before inserting it into HTML
const esc = (value) => String(value).replace(/[&<>\"]/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;"
}[character]));

// Round a duration up to a 15-minute price block
const fee = (milliseconds) => {
  const chargeBlocks = Math.ceil(milliseconds / (15 * MIN));
  return Math.max(1, chargeBlocks) * CONFIG.RATE;
};

// Format a live duration as "1h 05m 30s" or "05m 30s"
const clock = (milliseconds) => {
  const seconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  if (hours) {
    return `${hours}h ${pad(minutes)}m ${pad(remainingSeconds)}s`;
  }

  return `${minutes}m ${pad(remainingSeconds)}s`;
};

// Format a duration for a table
const short = (milliseconds) => {
  const minutes = Math.round(milliseconds / MIN);

  if (minutes >= 60) {
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  }

  return `${minutes}m`;
};

// Format a date as "5 Jan"
const shortDate = (timestamp) => {
  return new Date(timestamp).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short"
  });
};

// Select a consistent colour for a number plate
const carColour = (plate) => {
  const score = [...plate].reduce((total, character) => {
    return total + character.charCodeAt(0);
  }, 0);

  return CONFIG.PAL[score % CONFIG.PAL.length];
};

// ---------- data layer ----------
class Store {
  constructor() { this.db = Store.read() ?? Store.seed(); this.save(); }
  static read() {
    try { const d = JSON.parse(localStorage.getItem(CONFIG.KEY)); return d?.users ? d : null; } catch { return null; }
  }
  static seed() {
    const now = Date.now();
    const people = [["Aarav Mehta", "aarav@mail.in"], ["Priya Nair", "priya@mail.in"], ["Rohan Iyer", "rohan@mail.in"],
      ["Sana Khan", "sana@mail.in"], ["Kabir Shah", "kabir@mail.in"], ["Isha Verma", "isha@mail.in"]];
    const plates = ["MH 02 AB 1234", "MH 01 CD 5521", "MH 04 EF 9087", "MH 03 GH 4410", "MH 12 JK 7782", "MH 05 LM 3056"];
    const users = [{ id: 1, name: "Admin", email: "admin@slotwise.in", pass: "admin123", role: "admin", created: now - 30 * DAY }];
    people.forEach(([name, email], i) => users.push({ id: i + 2, name, email, pass: "demo123", role: "user", created: now - (20 - i * 3) * DAY }));
    const sessions = []; let sid = 1;
    users.slice(1).forEach((u, i) => {
      for (let k = 0; k < 2 + (i % 3); k++) {
        const dur = (25 + ((i * 37 + k * 53) % 170)) * MIN, start = now - (k + 1) * DAY - i * 3600000;
        sessions.push({ id: sid++, userId: u.id, bay: 1 + ((i * 5 + k * 7) % CONFIG.BAYS), plate: plates[i], start, end: start + dur, fee: fee(dur) });
      }
    });
    [[2, 4, 140], [3, 9, 75], [4, 17, 32], [6, 22, 18]].forEach(([uid, bay, mins]) =>
      sessions.push({ id: sid++, userId: uid, bay, plate: plates[uid - 2], start: now - mins * MIN, end: null, fee: 0 }));
    return { users, sessions, me: null, nextUser: 100, nextSession: sid };
  }
  save() { try { localStorage.setItem(CONFIG.KEY, JSON.stringify(this.db)); } catch { /* storage unavailable */ } }
  get me() { return this.db.users.find((u) => u.id === this.db.me); }
  get active() { return this.db.sessions.filter((s) => !s.end); }
  get finished() { return this.db.sessions.filter((s) => s.end); }
  activeOf(id) { return this.active.find((s) => s.userId === id); }
  nameOf(id) { return this.db.users.find((u) => u.id === id)?.name ?? "Unknown"; }
  register(name, email, pass) {
    if (!name || !email || pass.length < 6) return "Enter your name, an email and a password of 6+ characters.";
    if (this.db.users.some((u) => u.email === email)) return "That email already has an account. Log in instead.";
    const u = { id: this.db.nextUser++, name, email, pass, role: "user", created: Date.now() };
    this.db.users.push(u); this.db.me = u.id; this.save(); return "";
  }
  login(email, pass) {
    const u = this.db.users.find((x) => x.email === email && x.pass === pass);
    if (!u) return "Email or password is wrong. Check both and try again.";
    this.db.me = u.id; this.save(); return "";
  }
  logout() { this.db.me = null; this.save(); }
  start(bay, plate) {
    if (this.active.some((s) => s.bay === bay)) return false;
    this.db.sessions.push({ id: this.db.nextSession++, userId: this.db.me, bay, plate, start: Date.now(), end: null, fee: 0 });
    this.save(); return true;
  }
  end(id) {
    const s = this.db.sessions.find((x) => x.id === id);
    if (s && !s.end) { s.end = Date.now(); s.fee = fee(s.end - s.start); this.save(); }
    return s;
  }
}

// ---------- views ----------
class App {
  constructor(store) {
    this.store = store;
    this.ui = { tab: "in", err: "", msg: "", sel: null, hl: null, q: "", filter: "all", sortKey: "name", sortDir: 1 };
    document.addEventListener("click", (e) => this.onClick(e));
    document.addEventListener("input", (e) => this.onInput(e));
    document.addEventListener("submit", (e) => this.onSubmit(e));
    $("#theme").addEventListener("click", () => this.toggleTheme());
    setInterval(() => this.tick(), 1000);
    this.render();
  }

  // --- lot ---
  lot(canPick, admin = false) {
    const { store, ui } = this, mine = store.activeOf(store.db.me), act = store.active;
    const bay = (n) => {
      const s = act.find((a) => a.bay === n), num = pad(n);
      if (s) {
        const isMine = mine?.id === s.id;
        const tip = admin ? `Bay ${num} · ${store.nameOf(s.userId)} · ${s.plate}` : isMine ? `Bay ${num} · your car` : `Bay ${num} · taken`;
        return `<div class="bay busy${isMine ? " mine" : ""}${ui.hl === n ? " hl" : ""}" title="${esc(tip)}"><span class="n">${num}</span><div class="car" style="background:${carColour(s.plate)}">${esc(s.plate.split(" ").pop())}</div></div>`;
      }
      const can = canPick && !mine;
      return `<button class="bay free${can ? " can" : ""}${ui.sel === n ? " sel" : ""}" ${can ? `data-act="pick" data-bay="${n}"` : "disabled"} aria-label="Bay ${num}, free"><span class="n">${num}</span></button>`;
    };
    const range = (from) => Array.from({ length: 12 }, (_, i) => bay(from + i)).join("");
    return `<div class="lotbox"><div class="lot"><div class="row">${range(1)}</div><div class="aisle">ENTRY<i></i>EXIT</div><div class="row bot">${range(13)}</div></div></div>
      <div class="legend"><span><s></s>Free bay</span><span><s style="background:#2A6FDB"></s>Parked</span><span><s style="border-color:var(--amber)"></s>Your car</span>
      <span>${CONFIG.BAYS - act.length} of ${CONFIG.BAYS} bays free · ₹${CONFIG.RATE} per 15 min</span></div>`;
  }

  home() {
    const { tab, err } = this.ui, up = tab === "up";
    return `<section class="hero"><div><h1>Find your bay.<br>Park. Pay for time used.</h1><p>Slotwise shows every bay live. Create an account, pick a free spot and the meter starts when you park.</p></div>
      <div class="card"><div class="tabs" role="tablist"><button role="tab" aria-selected="${!up}" data-act="tab" data-t="in">Log in</button><button role="tab" aria-selected="${up}" data-act="tab" data-t="up">Create account</button></div>
      <form id="auth">${up ? `<label for="nm">Full name</label><input id="nm" autocomplete="name">` : ""}
      <label for="em">Email</label><input id="em" type="email" autocomplete="email"><label for="pw">Password</label><input id="pw" type="password" autocomplete="${up ? "new-password" : "current-password"}">
      <p class="err" role="alert">${esc(err)}</p><button class="btn" style="width:100%" type="submit">${up ? "Create account" : "Log in"}</button></form>
      <p class="hint">Admin view: admin@slotwise.in / admin123<br>Demo driver: priya@mail.in / demo123</p></div></section>
      <h2 style="margin-bottom:12px">Live lot</h2>${this.lot(false)}`;
  }

  driver() {
    const { store, ui } = this, u = store.me, a = store.activeOf(u.id);
    const past = store.finished.filter((s) => s.userId === u.id).sort((x, y) => y.end - x.end);
    const now = Date.now();
    const panel = a
      ? `<h3>You’re parked in bay ${pad(a.bay)}</h3><div class="timer" data-since="${a.start}">${clock(now - a.start)}</div>
         <p style="margin:0 0 14px;color:var(--mute)">${esc(a.plate)} · fee so far <b>₹<span data-fee="${a.start}">${fee(now - a.start)}</span></b></p>
         <button class="btn amber" data-act="end" data-id="${a.id}">End parking and pay</button>`
      : `<h3>${ui.sel ? `Bay ${pad(ui.sel)} selected` : "Pick a free bay"}</h3>
         <p style="color:var(--mute);margin:8px 0 0">${ui.sel ? "Enter your number plate to start the meter." : "Tap an empty bay on the lot."}</p>
         <form id="park"><label for="pl">Number plate</label><input id="pl" placeholder="MH 02 AB 1234" ${ui.sel ? "" : "disabled"}>
         <p class="err" role="alert">${esc(ui.err)}</p><button class="btn" type="submit" ${ui.sel ? "" : "disabled"}>Start parking</button></form>`;
    const rows = past.length
      ? `<div class="tw"><table><tr><th>Bay</th><th>Plate</th><th>Date</th><th>Time</th><th>Paid</th></tr>${past.map((s) => `<tr><td>${pad(s.bay)}</td><td>${esc(s.plate)}</td><td>${shortDate(s.start)}</td><td>${short(s.end - s.start)}</td><td>₹${s.fee}</td></tr>`).join("")}</table></div>`
      : `<p class="empty">No past visits yet. Park once and it shows up here.</p>`;
    return `${ui.msg ? `<div class="toast" role="status">${esc(ui.msg)}</div>` : ""}<h1 style="font-size:clamp(36px,5vw,56px)">Hi, ${esc(u.name.split(" ")[0])}</h1>
      <div class="grid2"><div class="card">${panel}</div><div>${this.lot(true)}</div></div><div class="sec"><h2>Your visits</h2>${rows}</div>`;
  }

  userRows() {
    const { store, ui } = this, now = Date.now(), q = ui.q.trim().toLowerCase();
    const rows = store.db.users.filter((u) => u.role === "user").map((u) => {
      const ss = store.db.sessions.filter((s) => s.userId === u.id);
      return { u, visits: ss.length, total: ss.reduce((t, s) => t + ((s.end ?? now) - s.start), 0), a: store.activeOf(u.id) };
    }).filter(({ u, a }) => (!q || `${u.name} ${u.email}`.toLowerCase().includes(q)) && (ui.filter === "all" || (ui.filter === "parked") === !!a));
    const val = { name: (r) => r.u.name, joined: (r) => r.u.created, visits: (r) => r.visits, total: (r) => r.total }[ui.sortKey];
    return rows.sort((x, y) => (val(x) > val(y) ? 1 : -1) * ui.sortDir);
  }
  usersTable() {
    const rows = this.userRows(), arrow = (k) => (this.ui.sortKey === k ? (this.ui.sortDir > 0 ? " ▲" : " ▼") : "");
    if (!rows.length) return `<p class="empty">No users match. Clear the search or change the filter.</p>`;
    const th = (k, t) => `<th data-act="sort" data-k="${k}" tabindex="0">${t}${arrow(k)}</th>`;
    return `<div class="tw"><table><tr>${th("name", "User")}${th("joined", "Joined")}${th("visits", "Visits")}${th("total", "Total time parked")}<th>Status</th></tr>
      ${rows.map(({ u, visits, total, a }) => `<tr class="${a ? "pk" : ""}" ${a ? `data-act="find" data-bay="${a.bay}"` : ""}><td><b>${esc(u.name)}</b><br><span style="color:var(--mute);font-size:13px">${esc(u.email)}</span></td>
      <td>${shortDate(u.created)}</td><td>${visits}</td><td>${short(total)}</td><td>${a ? `<span class="tag on">Bay ${pad(a.bay)}</span>` : `<span class="tag">Away</span>`}</td></tr>`).join("")}</table></div>`;
  }

  admin() {
    const { store } = this, act = store.active, now = Date.now();
    const users = store.db.users.filter((u) => u.role === "user");
    const revenue = store.finished.reduce((t, s) => t + s.fee, 0);
    const now_ = act.length
      ? `<div class="tw"><table><tr><th>Bay</th><th>User</th><th>Plate</th><th>Parked for</th><th>Fee</th><th></th></tr>${[...act].sort((a, b) => a.start - b.start).map((s) =>
        `<tr class="pk" data-act="find" data-bay="${s.bay}"><td>${pad(s.bay)}</td><td>${esc(store.nameOf(s.userId))}</td><td>${esc(s.plate)}</td><td data-since="${s.start}">${clock(now - s.start)}</td><td>₹<span data-fee="${s.start}">${fee(now - s.start)}</span></td>
        <td><button class="btn red" style="padding:6px 12px" data-act="end" data-id="${s.id}">End</button></td></tr>`).join("")}</table></div>`
      : `<p class="empty">The lot is empty.</p>`;
    const log = [...store.finished].sort((a, b) => b.end - a.end).slice(0, 8).map((s) =>
      `<tr><td>${esc(store.nameOf(s.userId))}</td><td>${pad(s.bay)}</td><td>${new Date(s.start).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td><td>${short(s.end - s.start)}</td><td>₹${s.fee}</td></tr>`).join("");
    return `<h1 style="font-size:clamp(36px,5vw,56px)">Control room</h1>
      <div class="stats"><div class="stat"><b>${users.length}</b><span>Registered users</span></div><div class="stat"><b>${act.length}</b><span>Parked right now</span></div>
      <div class="stat"><b>${Math.round((act.length / CONFIG.BAYS) * 100)}%</b><span>Lot occupancy</span></div><div class="stat"><b>₹${revenue}</b><span>Collected so far</span></div></div>
      ${this.lot(false, true)}
      <div class="sec"><h2>Parked now</h2>${now_}</div>
      <div class="sec"><h2>All users</h2><div class="tools"><input id="q" type="search" placeholder="Search by name or email" value="${esc(this.ui.q)}" aria-label="Search users">
      <select id="flt" aria-label="Filter users"><option value="all">Everyone</option><option value="parked"${this.ui.filter === "parked" ? " selected" : ""}>Parked now</option><option value="away"${this.ui.filter === "away" ? " selected" : ""}>Away</option></select></div>
      <div id="ut">${this.usersTable()}</div></div>
      <div class="sec"><h2>Recent visits</h2><div class="tw"><table><tr><th>User</th><th>Bay</th><th>Arrived</th><th>Duration</th><th>Paid</th></tr>${log}</table></div></div>`;
  }

  render() {
    const u = this.store.me;
    $("#hdr").innerHTML = u ? `<span class="who">${esc(u.name)}</span><button class="btn ghost" data-act="out">Log out</button>` : "";
    $("#app").innerHTML = !u ? this.home() : u.role === "admin" ? this.admin() : this.driver();
  }
  tick() {
    const n = Date.now();
    $$("[data-since]").forEach((el) => (el.textContent = clock(n - el.dataset.since)));
    $$("[data-fee]").forEach((el) => (el.textContent = fee(n - el.dataset.fee)));
  }
  toggleTheme() {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
  }

  // --- events ---
  onClick(e) {
    const el = e.target.closest("[data-act]"); if (!el) return;
    const { act, t, bay, id, k } = el.dataset, { ui, store } = this;
    if (e.target.closest("button") && act === "find") return;
    const actions = {
      tab: () => { ui.tab = t; ui.err = ""; this.render(); },
      pick: () => { ui.sel = +bay; ui.err = ""; this.render(); $("#pl")?.focus(); },
      out: () => { store.logout(); Object.assign(ui, { msg: "", sel: null, err: "", hl: null }); this.render(); },
      end: () => {
        const s = store.end(+id);
        ui.msg = s && store.me.role !== "admin" ? `Parking ended. You parked for ${short(s.end - s.start)} and paid ₹${s.fee}.` : "";
        this.render();
      },
      sort: () => { ui.sortDir = ui.sortKey === k ? -ui.sortDir : 1; ui.sortKey = k; $("#ut").innerHTML = this.usersTable(); },
      find: () => { ui.hl = +bay; this.render(); $(".lotbox")?.scrollIntoView({ behavior: "smooth", block: "center" }); },
    };
    actions[act]?.();
  }
  onInput(e) {
    if (e.target.id === "q") { this.ui.q = e.target.value; $("#ut").innerHTML = this.usersTable(); }
    if (e.target.id === "flt") { this.ui.filter = e.target.value; $("#ut").innerHTML = this.usersTable(); }
  }
  onSubmit(e) {
    e.preventDefault();
    const { store, ui } = this;
    if (e.target.id === "auth") {
      const email = $("#em").value.trim().toLowerCase(), pass = $("#pw").value, name = $("#nm")?.value.trim() ?? "";
      ui.err = ui.tab === "up" ? store.register(name, email, pass) : store.login(email, pass);
      Object.assign(ui, { msg: "", sel: null }); this.render();
    }
    if (e.target.id === "park") {
      const plate = $("#pl").value.trim().toUpperCase();
      if (plate.length < 4) ui.err = "Enter the full number plate.";
      else if (!store.start(ui.sel, plate)) { ui.err = "Someone just took that bay. Pick another."; ui.sel = null; }
      else { ui.err = ""; ui.sel = null; ui.msg = ""; }
      this.render();
    }
  }
}

new App(new Store());

