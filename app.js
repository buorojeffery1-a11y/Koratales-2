import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";
import { registerExtras } from "./extras.js";

/* ---------- CONFIG (safe to be public; never put secret keys here) ---------- */
const SUPABASE_URL = "https://fhxkvkzasnutuxjnporz.supabase.co";
const SUPABASE_KEY = "sb_publishable_nK69f4IRjzPe4ld8DRQJ1Q_7IbtaRwq";
const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const view = $("#view");
const S = { user: null, profile: null, author: null, staff: false, admin: false, settings: {}, rate: 1400, paidReader: false, mode: "reader" };

function toast(msg, kind = "") {
  const el = document.createElement("div");
  el.className = "toast " + kind;
  el.textContent = msg;
  $("#toasts").appendChild(el);
  setTimeout(() => el.remove(), 4500);
}
const errMsg = (e) => (e && (e.message || e.error_description || e.error)) || "Something went wrong.";
async function busy(btn, fn) {
  if (btn.disabled) return;
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Please wait…";
  try { return await fn(); }
  catch (e) { toast(errMsg(e), "err"); }
  finally { btn.disabled = false; btn.textContent = label; }
}
/* Countries we know. Charging is always naira (Nigeria) or US dollars (everyone else);
   other currencies are shown as an approximate price based on the visitor's location. */
const COUNTRIES = [
  ["NG", "Nigeria", "NGN", "₦"], ["GH", "Ghana", "GHS", "GH₵"], ["KE", "Kenya", "KES", "KSh "], ["ZA", "South Africa", "ZAR", "R"],
  ["UG", "Uganda", "UGX", "USh "], ["TZ", "Tanzania", "TZS", "TSh "], ["RW", "Rwanda", "RWF", "RF "], ["EG", "Egypt", "EGP", "E£"],
  ["CI", "Côte d'Ivoire", "XOF", "CFA "], ["SN", "Senegal", "XOF", "CFA "], ["CM", "Cameroon", "XAF", "FCFA "],
  ["GB", "United Kingdom", "GBP", "£"], ["US", "United States", "USD", "$"], ["CA", "Canada", "CAD", "C$"], ["AU", "Australia", "AUD", "A$"],
  ["DE", "Germany", "EUR", "€"], ["FR", "France", "EUR", "€"], ["AE", "United Arab Emirates", "AED", "AED "], ["IN", "India", "INR", "₹"],
  ["OTHER", "Other country", "USD", "$"],
];
const DEFAULT_RATES = { ngn: 1400, ghs: 11, kes: 129, zar: 17.5, ugx: 3700, tzs: 2600, rwf: 1450, egp: 49, xof: 570, xaf: 570, gbp: 0.75, eur: 0.86, cad: 1.38, aud: 1.55, aed: 3.67, inr: 84 };
const BIG_CCY = new Set(["KES", "XOF", "XAF", "UGX", "TZS", "RWF", "INR"]);
const TZ_COUNTRY = { "Africa/Lagos": "NG", "Africa/Accra": "GH", "Africa/Nairobi": "KE", "Africa/Johannesburg": "ZA", "Africa/Abidjan": "CI", "Europe/London": "GB", "Europe/Berlin": "DE", "Europe/Paris": "FR", "America/Toronto": "CA", "America/Vancouver": "CA" };
function guessCountry() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (TZ_COUNTRY[tz]) return TZ_COUNTRY[tz];
    if (tz?.startsWith("America/")) return "US";
    const region = (navigator.language || "").split("-")[1]?.toUpperCase();
    if (region && COUNTRIES.some((c) => c[0] === region)) return region;
  } catch { /* ignore */ }
  return "NG";
}
const normCountry = (c) => { const u = String(c || "").trim().toUpperCase(); return u === "NIGERIA" ? "NG" : u; };
const myCountry = () => (S.profile?.country ? normCountry(S.profile.country) : guessCountry());
/* the currency we actually charge in */
const cur = () => (myCountry() === "NG" ? "NGN" : "USD");
const rateOf = (code) => { const v = Number(S.settings["usd_to_" + code.toLowerCase()]); return v > 0 ? v : DEFAULT_RATES[code.toLowerCase()] || 1; };
const ccyInfo = () => COUNTRIES.find((x) => x[0] === myCountry()) || COUNTRIES[COUNTRIES.length - 1];
/* Show any dollar amount in the reader's own currency (display only) */
function money(usdAmount) {
  const c = ccyInfo(), u = Number(usdAmount || 0);
  if (c[2] === "USD") return "$" + u.toFixed(2);
  const v = u * (c[2] === "NGN" ? Number(S.rate) || DEFAULT_RATES.ngn : rateOf(c[2]));
  if (c[2] === "NGN") return "₦" + Math.round(v).toLocaleString();
  return c[3] + (BIG_CCY.has(c[2]) ? Math.round(v).toLocaleString() : v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
}
/* the price shown on cards and book pages */
const priceOf = (b) => (cur() === "NGN" ? "₦" + Math.round(b.price_ngn ?? Math.ceil(Number(b.price_usd) * S.rate)).toLocaleString() : money(b.price_usd));
/* what the reader is really charged (Paystack takes naira and dollars) */
const chargeOf = (b) => (cur() === "NGN" ? priceOf(b) : "$" + Number(b.price_usd).toFixed(2));
const shownInOther = () => !["NGN", "USD"].includes(ccyInfo()[2]);
const localNote = (b) => (shownInOther() ? `<div class="small muted">Shown in ${esc(ccyInfo()[2])} for reference. You are charged ${chargeOf(b)} in US dollars at checkout.</div>` : "");
const convNote = () => (ccyInfo()[2] === "USD" ? "" : `<p class="small muted">Balances are kept in US dollars and shown here in ${esc(ccyInfo()[2])} at today's rate.</p>`);
const countryOptions = (selected) => COUNTRIES.map(([code, name, ccy]) => `<option value="${code}" ${normCountry(selected) === code ? "selected" : ""}>${name} (${ccy})${ccy === "NGN" ? " · pay in ₦" : ""}</option>`).join("");
const usd = (n) => "$" + Number(n || 0).toFixed(2);
const coverUrl = (p) => (p ? sb.storage.from("covers").getPublicUrl(p).data.publicUrl : null);
const authorName = (b) => b.author_profiles?.pen_name || "Unknown author";
const fdate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "");

function cardHTML(b) {
  let low = false;
  try { low = localStorage.getItem("kt_low") === "1"; } catch { /* ignore */ }
  const u = low ? null : coverUrl(b.cover_path);
  return `<a class="card" href="#/book/${esc(b.id)}">
    <div class="cover">${u ? `<img src="${esc(u)}" alt="" loading="lazy">` : esc(b.title)}</div>
    <div class="t">${esc(b.title)}</div><div class="a">${esc(authorName(b))}</div><div class="p">${esc(priceOf(b))}</div></a>`;
}
const BOOK_COLS = "id,title,subtitle,description,price_usd,price_ngn,cover_path,page_count,format,status,section,author_id,review_note,author_profiles(pen_name)";

// staff only: email a user (needs the email service to be set up; otherwise it just says so)
async function notify(userId, subject, body) {
  try {
    const { data } = await fn("notify", { user_id: userId, subject, body });
    if (data && data.sent === false) {
      const why = { not_configured: "the email service isn't set up yet", sender_not_verified: "the sender address isn't verified yet", no_email: "that user has no email" }[data.reason] || "sending failed";
      toast("Email not sent: " + why + ". Please tell them yourself.");
    }
  } catch { /* ignore */ }
}

async function fn(name, body) {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${session?.access_token ?? SUPABASE_KEY}` },
    body: JSON.stringify(body || {}),
  });
  let data = {};
  try { data = await res.json(); } catch { /* ignore */ }
  return { ok: res.ok, status: res.status, data };
}

/* ---------- session / profile ---------- */
async function loadSettings() {
  const { data } = await sb.from("platform_settings").select("key,value");
  (data || []).forEach((r) => (S.settings[r.key] = r.value));
  const r = Number(S.settings.usd_to_ngn);
  if (r > 0) S.rate = r;
}
async function loadUser() {
  const { data: { session } } = await sb.auth.getSession();
  S.user = session?.user ?? null;
  S.profile = S.author = null;
  S.staff = S.admin = S.paidReader = false;
  S.mode = "reader";
  if (!S.user) return renderChrome();
  const uid = S.user.id;
  const [p, a, st, ad, pr] = await Promise.all([
    sb.from("profiles").select("*").eq("id", uid).maybeSingle(),
    sb.from("author_profiles").select("*").eq("user_id", uid).maybeSingle(),
    sb.rpc("is_staff", { _user_id: uid }),
    sb.rpc("has_role", { _user_id: uid, _role: "admin" }),
    sb.rpc("is_paid_reader", { _user_id: uid }),
  ]);
  S.profile = p.data; S.author = a.data; S.staff = !!st.data; S.admin = !!ad.data; S.paidReader = !!pr.data;
  S.mode = pickMode();
  const metaCountry = S.user.user_metadata?.country;
  if (S.profile && !S.profile.country && metaCountry) {
    await sb.from("profiles").update({ country: metaCountry }).eq("id", uid);
    S.profile.country = metaCountry;
  }
  renderChrome();
}
/* ---------- modes: reader / author studio / admin ---------- */
const MODE_LABEL = { reader: "Reader", author: "Author", admin: "Admin" };
function availableModes() {
  const m = ["reader"];
  if (S.user && S.profile?.account_type === "author") m.push("author");
  if (S.staff) m.push("admin");
  return m;
}
function pickMode() {
  const avail = availableModes();
  let saved = null;
  try { saved = localStorage.getItem("kt_mode:" + S.user?.id); } catch { /* ignore */ }
  if (saved && avail.includes(saved)) return saved;
  if (S.staff) return "admin";
  return avail.includes("author") ? "author" : "reader";
}
function modeHome(m = S.mode) { return m === "admin" ? "#/admin" : m === "author" ? "#/author" : "#/"; }
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("[data-mode-btn]"); if (!b) return;
  const m = b.dataset.modeBtn;
  if (!availableModes().includes(m)) return;
  S.mode = m;
  try { localStorage.setItem("kt_mode:" + S.user.id, m); } catch { /* ignore */ }
  const target = modeHome(m);
  if (location.hash === target || (target === "#/" && !location.hash)) route(); else location.hash = target;
});
function renderChrome() {
  const here = location.hash.split("?")[0] || "#/";
  document.documentElement.dataset.mode = S.mode;
  const avail = availableModes();
  let links;
  if (S.mode === "admin") {
    links = [["#/admin", "Admin overview"], ["#/staff", "Reports, promos, settings"], ["#/browse", "View the store"], ["#/", "Home page"]];
  } else if (S.mode === "author") {
    links = [["#/author", S.author ? "Bookshelf" : "Set up author profile"]];
    if (S.author) links.push(["#/author/new", "Create a title"]);
    links.push(["#/plans", "Author plans"], ["#/pubby", "PUBBY (AI helper)"], ["#/browse", "View the store"], ["#/trending", "Trending"]);
  } else {
    links = [["#/", "Home"], ["#/browse", "Browse"], ["#/trending", "Trending"]];
    if (S.user) links.push(["#/library", "My library"]);
    links.push(["#/plans", "Plans"]);
    if (S.user) links.push(["#/pubby", "PUBBY (AI helper)"]);
  }
  $("#nav").innerHTML = links.map(([h, t]) => `<a href="${h}" class="${here === h || (h !== "#/" && here.startsWith(h + "/")) ? "active" : ""}">${t}</a>`).join("");
  const tag = S.mode === "reader" ? "" : (S.mode === "author" ? "Author studio" : "Admin");
  $("#modeTag").textContent = tag; $("#sideTag").textContent = tag;
  $("#side-bottom").innerHTML = S.user
    ? `${avail.length > 1 ? `<div class="seg" role="group" aria-label="Switch view">${avail.map((m) => `<button data-mode-btn="${m}" class="${m === S.mode ? "on" : ""}">${MODE_LABEL[m]}</button>`).join("")}</div>` : ""}
       <div class="small muted" style="word-break:break-all">${esc(S.profile?.display_name || S.user.email)}</div>
       <div class="row" style="margin-top:8px"><a class="btn ghost sm" href="#/account">Account</a><button class="btn ghost sm" id="logout" data-logout>Log out</button></div>`
    : `<a class="btn" style="width:100%" href="#/login">Log in / Sign up</a>`;
}
async function doLogout() {
  try { await Promise.race([sb.auth.signOut(), new Promise((r) => setTimeout(r, 3000))]); } catch { /* ignore */ }
  try { await sb.auth.signOut({ scope: "local" }); } catch { /* ignore */ }
  try { Object.keys(localStorage).filter((k) => k.startsWith("sb-")).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
  S.user = null; S.profile = S.author = null; S.staff = S.admin = S.paidReader = false; S.mode = "reader";
  renderChrome();
  closeNav();
  toast("Logged out", "ok");
  if (location.hash === "#/" || location.hash === "") route(); else location.hash = "#/";
}
document.addEventListener("click", (e) => {
  if (e.target.closest?.("[data-logout]")) { e.preventDefault(); doLogout(); }
});
sb.auth.onAuthStateChange((ev, session) => {
  // only react when the signed-in person actually changes (not on tab refocus or token refresh)
  if (ev === "PASSWORD_RECOVERY") { loadUser().then(() => { if (location.hash !== "#/reset") location.hash = "#/reset"; else route(); }); return; }
  if ((ev === "SIGNED_IN" || ev === "SIGNED_OUT") && (session?.user?.id ?? null) !== (S.user?.id ?? null)) loadUser().then(route);
});

function requireAuth() {
  if (S.user) return true;
  sessionStorage.setItem("kt_after", location.hash);
  location.hash = "#/login";
  return false;
}

document.addEventListener("submit", async (e) => {
  const f = e.target.closest?.("[data-nl]"); if (!f) return;
  e.preventDefault();
  const { error } = await sb.from("subscribers").insert({ email: f.querySelector("input").value.trim() });
  if (error && error.code !== "23505") return toast("Could not join. Check the email and try again.", "err");
  f.innerHTML = "<b>Thanks! You're on the list.</b>";
});

/* simple error log so we can see what breaks for real users */
let errCount = 0;
function logError(message, source) {
  if (errCount++ >= 5) return;
  sb.from("client_errors").insert({ message: String(message).slice(0, 480), source: String(source || "").slice(0, 280), page: location.hash.slice(0, 190), user_id: S.user?.id ?? null }).then(() => {}, () => {});
}
window.addEventListener("error", (e) => logError(e.message, e.filename + ":" + e.lineno));
window.addEventListener("unhandledrejection", (e) => logError(e.reason?.message || e.reason, "promise"));

/* New Google users choose reader or author once, right after their first login */
function renderTypeChoice() {
  view.innerHTML = `<div style="max-width:520px;margin:20px auto"><h1>Welcome to BUORIN BOOKS</h1><p class="muted">One quick question. This decides what your account can do, and it can't be changed later.</p>
    <div class="pick">
      <button class="pick-card" data-type="reader" style="text-align:left;font:inherit;cursor:pointer"><b>I'm a reader</b><span>Browse, buy and read e-books and audiobooks.</span><em>Continue as a reader</em></button>
      <button class="pick-card author" data-type="author" style="text-align:left;font:inherit;cursor:pointer"><b>I'm an author</b><span>Publish and sell your books, keep 80% of every sale. You can also buy and read books.</span><em>Continue as an author</em></button>
    </div></div>`;
  $$("[data-type]", view).forEach((b) => (b.onclick = () => busy(b, async () => {
    const { error } = await sb.rpc("choose_account_type", { _type: b.dataset.type });
    if (error) throw error;
    await loadUser();
    location.hash = modeHome();
    route();
  })));
}

/* ---------- router ---------- */
let routeToken = 0;
async function route() {
  const token = ++routeToken;
  let raw = location.hash.slice(1) || "/";
  // email links bring tokens or errors in the hash (e.g. #access_token=...); they are not pages
  if (!raw.startsWith("/")) raw = "/";
  const [path, qs] = raw.split("?");
  const q = new URLSearchParams(qs || "");
  const p = path.split("/").filter(Boolean);
  closeNav();
  document.title = "BUORIN BOOKS: Every Book Has a Melody";
  view.innerHTML = `<div class="loading">Loading…</div>`;
  renderChrome();
  try {
    const name = p[0] || "home";
    if (S.user && S.profile && S.profile.type_chosen === false) { renderTypeChoice(token); return; }
    if (["author", "newbook", "editbook"].includes(name) && S.user && S.profile && S.profile.account_type !== "author") {
      view.innerHTML = `<div class="card-box" style="max-width:520px;margin:30px auto"><h2>The author studio is for author accounts</h2><p class="muted">You signed up as a reader, so this area isn't part of your account. Readers can browse, buy and read books. If you want to publish books, create a separate account and choose "Publish books" when you sign up.</p><a class="btn" href="#/">Back to books</a></div>`;
      return;
    }
    const v = Object.hasOwn(VIEWS, name) ? VIEWS[name] : VIEWS.notfound;
    await v(p.slice(1), q, () => token === routeToken);
  } catch (e) {
    console.error(e);
    if (token === routeToken) view.innerHTML = `<div class="card-box"><h2>Something went wrong</h2><p class="muted">${esc(errMsg(e))}</p><a class="btn" href="#/">Back home</a></div>`;
  }
  if (token === routeToken) window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
const nav = $("#sidebar");
function closeNav() { nav.classList.remove("open"); $("#scrim").classList.remove("show"); }
$("#menuBtn").addEventListener("click", () => { nav.classList.toggle("open"); $("#scrim").classList.toggle("show"); });
$("#scrim").addEventListener("click", closeNav);

function footerHTML() {
  return `<form class="nl" data-nl><b>Get new-book news</b><div class="row"><input type="email" required placeholder="Your email" aria-label="Email" maxlength="200"><button class="btn sm">Join</button></div></form><div class="footer"><a href="#/legal/terms">Terms</a><a href="#/legal/privacy">Privacy</a><a href="#/legal/authors">Author Agreement</a><a href="#/legal/refunds">Refunds</a><a href="#/legal/takedown">Takedown</a></div>`;
}

/* ---------- VIEWS ---------- */
const VIEWS = {};

VIEWS.notfound = async () => { view.innerHTML = `<div class="empty"><h2>Page not found</h2><a class="btn" href="#/">Go home</a></div>`; };

/* HOME */
VIEWS.home = async () => {
  const recent = JSON.parse(localStorage.getItem("kt_recent") || "[]");
  view.innerHTML = `
  <section class="hero">
    <h1>Every Book Has a Melody</h1>
    <p>Describe the kind of book you're in the mood for and we'll find it on BUORIN BOOKS.</p>
    <form id="finder" class="finder">
      <input id="fq" list="recent" placeholder="e.g. a slow burn romance about starting over" maxlength="300" autocomplete="off" aria-label="Describe a book">
      <datalist id="recent">${recent.map((r) => `<option value="${esc(r)}">`).join("")}</datalist>
      <button class="btn" type="submit">Find books</button>
    </form>
    <div class="chips">${["Slow Burn", "Cozy Mystery", "Starting Over"].map((c) => `<button class="chip" data-q="${c}">${c}</button>`).join("")}</div>
    <div id="found" style="text-align:left;margin-top:22px"></div>
  </section>
  <section id="featwrap" hidden><h2>Featured</h2><div id="feat" class="grid"></div></section>
  <section><div class="row spread"><h2>Trending</h2><a href="#/trending" class="small">See all</a></div><div id="trend" class="grid"><div class="loading" style="grid-column:1/-1">Loading…</div></div></section>
  <section class="manifesto"><b>The Breath of Life Into Kora</b><div class="muted small">Our founder manifesto is coming soon.</div></section>
  ${footerHTML()}`;
  $("#finder").addEventListener("submit", (e) => { e.preventDefault(); runFinder($("#fq").value.trim()); });
  $$(".chip", view).forEach((c) => c.addEventListener("click", () => { $("#fq").value = c.dataset.q; runFinder(c.dataset.q); }));

  const day = new Date().toISOString().slice(0, 10);
  const [{ data: t }, { data: pr }] = await Promise.all([
    sb.rpc("trending_books", { _limit: 20 }),
    sb.from("promotions").select("slot,books(" + BOOK_COLS + ")").eq("placement", "home").lte("starts_on", day).gte("ends_on", day).order("slot"),
  ]);
  const feat = (pr || []).map((r) => r.books).filter((b) => b && b.status === "approved" && b.section === "books");
  if (feat.length) {
    $("#featwrap").hidden = false;
    $("#feat").innerHTML = feat.map((b) => `<div style="position:relative">${cardHTML(b)}<span class="badge warn" style="position:absolute;top:8px;left:8px">Featured</span></div>`).join("");
  }
  const ids = (t || []).map((r) => r.book_id);
  let books = [];
  if (ids.length) {
    const { data } = await sb.from("books").select(BOOK_COLS).in("id", ids).eq("status", "approved").eq("section", "books");
    books = (data || []).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).slice(0, 8);
  }
  $("#trend").innerHTML = books.length ? books.map(cardHTML).join("") : `<div class="empty" style="grid-column:1/-1">No books yet. Be the first author to publish!</div>`;
};

async function runFinder(q) {
  if (q.length < 3) return toast("Tell us a little more about the book you want.", "err");
  if (!requireAuth()) return toast("Please sign in to use the Book-Finder.");
  const box = $("#found");
  box.innerHTML = `<div class="loading">Finding books for you…</div>`;
  const { ok, status, data } = await fn("book-finder", { query: q });
  if (!ok) {
    box.innerHTML = `<div class="note">${esc(data.error || "The Book-Finder is unavailable right now.")}${status === 429 && data.reason === "limit_reached" ? ` <a href="#/plans">Upgrade for more searches</a>` : ""}</div>`;
    return;
  }
  const recent = [q, ...JSON.parse(localStorage.getItem("kt_recent") || "[]").filter((x) => x !== q)].slice(0, 6);
  try { localStorage.setItem("kt_recent", JSON.stringify(recent)); } catch { /* ignore */ }
  const u = data.understood || {};
  box.innerHTML = `<div class="small muted" style="margin-bottom:10px">${(u.tags || []).map((t) => `<span class="badge">${esc(t)}</span> `).join("")} ${data.quota ? `· ${data.quota.used}/${data.quota.limit} searches today` : ""}</div>` +
    (data.results?.length ? `<div class="grid">${data.results.map(cardHTML).join("")}</div>` : `<div class="empty">${esc(data.message || "No matching books yet.")}</div>`);
}

/* BROWSE */
VIEWS.browse = async (_p, q) => {
  const term = (q.get("q") || "").trim();
  view.innerHTML = `<h1>Browse books</h1>
  <form id="sf" class="row" style="margin-bottom:18px"><input id="sq" style="flex:1 1 220px" placeholder="Search titles and descriptions" value="${esc(term)}"><button class="btn">Search</button></form>
  <div class="tabs" id="tagbar"></div><div id="list" class="grid"></div>`;
  $("#sf").addEventListener("submit", (e) => { e.preventDefault(); location.hash = "#/browse?q=" + encodeURIComponent($("#sq").value.trim()); });
  const tag = q.get("tag");
  const { data: tags } = await sb.from("tags").select("id,name,kind").order("kind").order("name");
  $("#tagbar").innerHTML = (tags || []).map((t) => `<a class="chip ${tag === t.id ? "on" : ""}" href="#/browse?tag=${t.id}">${esc(t.name)}</a>`).join("");
  let books = [];
  if (term) {
    const { data } = await sb.rpc("search_books", { _q: term, _limit: 40 });
    const ids = (data || []).map((b) => b.id);
    if (ids.length) {
      const r = await sb.from("books").select(BOOK_COLS).in("id", ids);
      books = (r.data || []).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    }
  } else if (tag) {
    const { data: bt } = await sb.from("book_tags").select("book_id").eq("tag_id", tag).limit(60);
    const ids = (bt || []).map((r) => r.book_id);
    if (ids.length) books = (await sb.from("books").select(BOOK_COLS).in("id", ids).eq("status", "approved")).data || [];
  } else {
    books = (await sb.from("books").select(BOOK_COLS).eq("status", "approved").order("approved_at", { ascending: false }).limit(60)).data || [];
  }
  $("#list").innerHTML = books.length ? books.map(cardHTML).join("") : `<div class="empty" style="grid-column:1/-1">No books found.</div>`;
};

/* BOOK PAGE */
VIEWS.book = async ([id]) => {
  const { data: b } = await sb.from("books").select(BOOK_COLS + ",book_tags(tags(name,kind))").eq("id", id).maybeSingle();
  if (!b) { view.innerHTML = `<div class="empty"><h2>Book not found</h2><a class="btn" href="#/browse">Browse books</a></div>`; return; }
  sb.rpc("record_book_view", { _book: id }).then(() => {});
  const [{ data: files }, { data: reviews }] = await Promise.all([
    sb.from("book_files").select("kind,storage_path").eq("book_id", id).in("kind", ["sample", "audio_sample"]),
    sb.from("reviews").select("*").eq("book_id", id).order("created_at", { ascending: false }).limit(30),
  ]);
  let owns = false, credit = 0;
  const mine = S.user && S.user.id === b.author_id;
  if (S.user) {
    const [o, c] = await Promise.all([
      sb.from("purchases").select("id").eq("user_id", S.user.id).eq("book_id", id).eq("status", "paid").maybeSingle(),
      sb.rpc("reader_credit_balance", { _uid: S.user.id }),
    ]);
    owns = !!o.data; credit = Number(c.data || 0);
  }
  const u = coverUrl(b.cover_path);
  const sample = files?.[0] ? sb.storage.from("samples").getPublicUrl(files[0].storage_path).data.publicUrl : null;
  const tags = (b.book_tags || []).map((x) => x.tags).filter(Boolean);
  const canRead = owns || (S.paidReader && b.status === "approved") || mine;
  const avg = reviews?.length ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) : null;

  document.title = `${b.title} | BUORIN BOOKS`;
  view.innerHTML = `
  <div class="book-top">
    <div class="cover">${u ? `<img src="${esc(u)}" alt="Cover of ${esc(b.title)}">` : esc(b.title)}</div>
    <div>
      <h1>${esc(b.title)}</h1>
      ${b.subtitle ? `<p class="muted" style="font-size:1.1rem">${esc(b.subtitle)}</p>` : ""}
      <p>by <b>${esc(authorName(b))}</b> ${b.page_count ? `· ${b.page_count} pages` : ""} ${avg ? `· <span class="stars">★</span> ${avg} (${reviews.length})` : ""}</p>
      <div class="row">${tags.map((t) => `<span class="badge">${esc(t.name)}</span>`).join("")}${b.status !== "approved" ? `<span class="badge warn">${esc(b.status.replace("_", " "))}</span>` : ""}</div>
      <div class="price">${esc(priceOf(b))}</div>${localNote(b)}
      <div class="buybox ${!owns && !mine ? "sticky" : ""}">
        ${mine ? `<div class="note">This is your book.</div><a class="btn ghost" style="margin-top:10px;width:100%" href="#/read/${esc(id)}">${b.format === "audiobook" ? "Open player" : "Open reader"}</a>`
          : owns ? `<a class="btn cta" href="#/read/${esc(id)}">${b.format === "audiobook" ? "Listen now" : "Read now"}</a>`
          : b.status !== "approved" ? `<div class="note">Not available yet.</div>`
          : `${credit >= 0.01 ? `<label class="row small" style="margin:0 0 8px;font-weight:500"><input type="checkbox" id="useCredit"> Use my reader credit (${money(credit)})</label>` : ""}
             <button class="btn cta" id="buy">Buy for ${esc(chargeOf(b))}</button>
             <div class="small muted" style="text-align:center;margin-top:6px">No refunds after 3 days</div>`}
        <div class="row" style="margin-top:10px;justify-content:center">
          ${!owns && !mine && S.paidReader && b.status === "approved" ? `<a class="btn ghost sm" href="#/read/${esc(id)}">${b.format === "audiobook" ? "Listen with Reader Plus" : "Read with Reader Plus"}</a>` : ""}
          ${sample ? `<a class="small" href="${esc(sample)}" target="_blank" rel="noopener">Read free sample</a>` : ""}
          <button class="small" id="copyLink" style="background:none;border:0;color:var(--teal);cursor:pointer">Copy link</button>
          ${!mine ? `<button class="small" id="reportBtn" style="background:none;border:0;color:var(--muted);cursor:pointer">Report</button>` : ""}
        </div>
      </div>
      <h3>About this book</h3>
      <p style="white-space:pre-wrap">${esc(b.description || "No description yet.")}</p>
    </div>
  </div>
  <section style="margin-top:30px"><h2>Reviews</h2>
    ${(reviews || []).map((r) => `<div class="review"><div><span class="stars">${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</span> <b>${esc(r.reviewer_name || "Reader")}</b> ${r.verified ? `<span class="badge ok">Verified Reader</span>` : ""} <span class="muted small">${esc(r.format)} · ${fdate(r.created_at)}</span></div>${r.title ? `<b>${esc(r.title)}</b>` : ""}<div>${esc(r.body || "")}</div></div>`).join("") || `<p class="muted">No reviews yet.</p>`}
    ${S.user && !mine ? `<form id="rf" class="card-box" style="margin-top:16px"><h3>Write a review</h3>
      <label>Rating</label><select id="rr"><option value="5">5 stars</option><option value="4">4 stars</option><option value="3">3 stars</option><option value="2">2 stars</option><option value="1">1 star</option></select>
      <label>Title (optional)</label><input id="rt" maxlength="100"><label>Your review</label><textarea id="rb" maxlength="2000"></textarea>
      <p class="small muted">You can review a book after you buy or start reading it.</p><button class="btn">Post review</button></form>` : ""}
  </section>${footerHTML()}`;

  $("#copyLink")?.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(location.href); toast("Link copied", "ok"); } catch { toast("Copy this link from your browser bar."); }
  });
  $("#reportBtn")?.addEventListener("click", async () => {
    if (!requireAuth()) return;
    const reason = prompt("What is wrong with this book? (for example: copied work, offensive content, wrong category)");
    if (!reason || !reason.trim()) return;
    const details = prompt("Add any details that help us check it (optional):") || null;
    const { error } = await sb.from("reports").insert({ reporter_id: S.user.id, book_id: id, reason: reason.trim().slice(0, 200), details: details ? details.slice(0, 1000) : null });
    toast(error ? errMsg(error) : "Thanks. Our team will check this book.", error ? "err" : "ok");
  });
  $("#buy")?.addEventListener("click", (e) => {
    if (!requireAuth()) return;
    busy(e.target, async () => {
      const { ok, data } = await fn("paystack/initialize", {
        type: "book", book_id: id, use_credit: !!$("#useCredit")?.checked,
        callback_url: location.origin + location.pathname + "?pay=1",
      });
      if (!ok) throw new Error(data.error || "Could not start the payment.");
      if (data.paid) { toast("Purchase complete!", "ok"); location.hash = "#/library"; return; }
      location.href = data.authorization_url;
    });
  });
  $("#rf")?.addEventListener("submit", (e) => {
    e.preventDefault();
    busy($("button", e.target), async () => {
      const { error } = await sb.from("reviews").insert({ book_id: id, user_id: S.user.id, rating: Number($("#rr").value), title: $("#rt").value.trim() || null, body: $("#rb").value.trim() || null, format: b.format });
      if (error) throw error;
      toast("Review posted", "ok"); route();
    });
  });
};

/* AUTH */
VIEWS.login = async (_p, q) => {
  if (S.user) { location.hash = "#/"; return; }
  const mode = q.get("mode") === "signup" || location.hash.includes("signup") ? "signup" : "login";
  const ref = q.get("ref") || sessionStorage.getItem("kt_ref") || "";
  if (q.get("ref")) sessionStorage.setItem("kt_ref", q.get("ref"));
  const acctType = q.get("as") === "author" ? "author" : q.get("as") === "reader" ? "reader" : null;
  const refQ = ref ? "&ref=" + encodeURIComponent(ref) : "";
  if (mode === "signup" && !acctType) {
    view.innerHTML = `<div style="max-width:520px;margin:20px auto"><h1>Join BUORIN BOOKS</h1><p class="muted">Choose how you will use BUORIN BOOKS. This decides what your account can do, so pick the one that fits you.</p>
      <div class="pick">
        <a class="pick-card" href="#/login?mode=signup&as=reader${refQ}"><b>I'm a reader</b><span>Browse, buy and read e-books and audiobooks. Subscribe to Reader Plus to read more.</span><em>Create a reader account</em></a>
        <a class="pick-card author" href="#/login?mode=signup&as=author${refQ}"><b>I'm an author</b><span>Publish and sell your books, keep 80% of every sale and get paid weekly. You can also buy and read other authors' books.</span><em>Create an author account</em></a>
      </div>
      <p class="center muted" style="text-align:center;margin-top:18px">Already have an account? <a href="#/login">Log in</a></p></div>`;
    return;
  }
  view.innerHTML = `<div style="max-width:420px;margin:20px auto">
    <h1>${mode === "signup" ? (acctType === "author" ? "Create your author account" : "Create your reader account") : "Welcome back"}</h1>
    ${mode === "signup" ? `<p class="small muted" style="margin-top:-6px">${acctType === "author" ? "You will get the author studio, and you can also buy and read books." : "You will be able to browse, buy and read books."} <a href="#/login?mode=signup${refQ}">Change</a></p>` : ""}
    <form id="af" class="card-box">
      ${mode === "signup" ? `<label>Your name</label><input id="an" required maxlength="80" autocomplete="name">
      <label>Country</label><select id="ac">${countryOptions(guessCountry())}</select>` : ""}
      <label>Email</label><input id="ae" type="email" required autocomplete="email">
      <label>Password</label><input id="ap" type="password" required minlength="8" autocomplete="${mode === "signup" ? "new-password" : "current-password"}">
      <div style="margin-top:16px"><button class="btn" style="width:100%">${mode === "signup" ? "Sign up" : "Log in"}</button></div>
    </form>
    <p class="center muted" style="text-align:center">${mode === "signup" ? `Already have an account? <a href="#/login">Log in</a>` : `New here? <a href="#/login?mode=signup${ref ? "&ref=" + esc(ref) : ""}">Create an account</a>`}</p>
    ${mode === "login" ? `<p style="text-align:center"><a href="#" id="forgot" class="small">Forgot password?</a></p>` : ""}</div>`;
  $("#af").addEventListener("submit", (e) => {
    e.preventDefault();
    busy($("button", e.target), async () => {
      const email = $("#ae").value.trim(), password = $("#ap").value;
      if (mode === "signup") {
        const { data, error } = await sb.auth.signUp({
          email, password,
          options: { data: { full_name: $("#an").value.trim(), country: $("#ac").value, account_type: acctType, ...(ref ? { ref } : {}) }, emailRedirectTo: location.origin + location.pathname },
        });
        if (error) throw error;
        if (!data.session) { view.innerHTML = `<div class="card-box" style="max-width:460px;margin:30px auto"><h2>Check your email</h2><p>We sent a confirmation link to <b>${esc(email)}</b>. Open it, then come back and log in.</p></div>`; return; }
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      const after = sessionStorage.getItem("kt_after"); sessionStorage.removeItem("kt_after");
      await loadUser();
      location.hash = after && after !== "#/login" ? after : modeHome();
    });
  });
  $("#forgot")?.addEventListener("click", async (e) => {
    e.preventDefault();
    const email = $("#ae").value.trim();
    if (!email) return toast("Type your email first.", "err");
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    toast(error ? errMsg(error) : "Password reset email sent.", error ? "err" : "ok");
  });
};

/* SET NEW PASSWORD (after the reset-email link) */
VIEWS.reset = async () => {
  if (!S.user) { view.innerHTML = `<div class="card-box" style="max-width:440px;margin:30px auto"><h2>Reset link expired</h2><p class="muted">Request a new password reset email from the login page.</p><a class="btn" href="#/login">Go to login</a></div>`; return; }
  view.innerHTML = `<div style="max-width:420px;margin:20px auto"><h1>Choose a new password</h1>
    <form id="rf" class="card-box"><label>New password</label><input id="rp" type="password" required minlength="8" autocomplete="new-password"><div style="margin-top:16px"><button class="btn" style="width:100%">Save password</button></div></form></div>`;
  $("#rf").addEventListener("submit", (e) => {
    e.preventDefault();
    busy($("button", e.target), async () => {
      const { error } = await sb.auth.updateUser({ password: $("#rp").value });
      if (error) throw error;
      toast("Password updated", "ok");
      location.hash = "#/";
    });
  });
};

/* ACCOUNT */
VIEWS.account = async () => {
  if (!requireAuth()) return;
  const p = S.profile || {};
  const link = `${location.origin}${location.pathname}#/login?mode=signup&ref=${p.referral_code || ""}`;
  const { data: credit } = await sb.rpc("reader_credit_balance", { _uid: S.user.id });
  view.innerHTML = `<h1>Your account</h1>
  <form id="pf" class="card-box" style="max-width:520px">
    <label>Name</label><input id="pn" value="${esc(p.display_name)}" maxlength="80">
    <label>Country and currency</label><select id="pc">${countryOptions(S.profile?.country || guessCountry())}</select>
    <div style="margin-top:14px"><button class="btn">Save</button></div></form>
  <div class="card-box" style="max-width:520px"><h3>Reader credit: ${money(credit)}</h3><p class="muted small">Credit can only be used to buy books.</p>
    <h3>Invite a friend</h3><p class="small muted">You earn $1 of credit when a friend you invite buys a book.</p><input readonly value="${esc(link)}" onclick="this.select()"></div>
  ${S.user.email ? `<p class="muted small">Signed in as ${esc(S.user.email)} · ${S.profile?.account_type === "author" ? "Author account" : "Reader account"}</p>` : ""}<p><button class="btn ghost" data-logout>Log out</button></p>${footerHTML()}`;
  $("#pf").addEventListener("submit", (e) => {
    e.preventDefault();
    busy($("button", e.target), async () => {
      const { error } = await sb.from("profiles").update({ display_name: $("#pn").value.trim(), country: $("#pc").value }).eq("id", S.user.id);
      if (error) throw error;
      await loadUser(); toast("Saved. Prices now show in your currency.", "ok"); route();
    });
  });
};

/* PLANS */
VIEWS.plans = async () => {
  const s = S.settings, ngn = cur() === "NGN";
  const rpUsd = Number(s.reader_plus_usd || 7.99), apUsd = Number(s.author_plus_usd || 14.99);
  const rp = ngn ? "₦" + Number(s.reader_plus_ngn || 7000).toLocaleString() : money(rpUsd);
  const ap = ngn ? "₦" + Number(s.author_plus_ngn || 13000).toLocaleString() : money(apUsd);
  const rpNote = shownInOther() ? `Shown in ${ccyInfo()[2]} for reference. You are charged $${rpUsd.toFixed(2)} in US dollars.` : "";
  const apNote = shownInOther() ? `Shown in ${ccyInfo()[2]} for reference. You are charged $${apUsd.toFixed(2)} in US dollars.` : "";
  const showReader = S.mode !== "author", showAuthor = S.mode === "author" || !S.user;
  const readerCards = `<div class="card-box"><h2>Free reader</h2><p class="price">Free</p><ul><li>Buy any book you like</li><li>Free samples</li><li>${s.bookfinder_daily_free || 3} Book-Finder searches a day</li></ul></div>
    <div class="card-box"><h2>Reader Plus</h2><p class="price">${rp}<span class="muted small"> /month</span></p>${rpNote ? `<div class="small muted">${rpNote}</div>` : ""}<ul><li>Read any book on BUORIN BOOKS</li><li>Buy a book to own it</li><li>${s.bookfinder_daily_paid || 20} Book-Finder searches a day</li><li>PUBBY AI assistant</li></ul>${S.paidReader ? `<span class="badge ok">Active</span>` : `<button class="btn" data-plan="reader_plus">Subscribe</button>`}</div>`;
  const authorCards = `<div class="card-box"><h2>Free author</h2><p class="price">Free</p><ul><li>Publish e-books and audiobooks</li><li>Keep 80% of every sale</li><li>Weekly payouts</li></ul></div>
    <div class="card-box"><h2>Paid Author</h2><p class="price">${ap}<span class="muted small"> /month</span></p>${apNote ? `<div class="small muted">${apNote}</div>` : ""}<ul><li>Free promotion (Home and Trending)</li><li>PUBBY AI assistant</li><li>Same 80% royalty as free authors</li></ul>${S.admin || S.profile?.account_type === "author" || !S.user ? `<button class="btn" data-plan="paid_author">Subscribe</button>` : ""}</div>`;
  view.innerHTML = `<h1>${S.mode === "author" ? "Author plans" : "Plans"}</h1><p class="muted">Start free. Upgrade when you want more.</p>
  <div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr))">${showReader ? readerCards : ""}${showAuthor ? authorCards : ""}</div>
  <p class="small muted">${S.mode === "author" ? "Free authors also keep 80% of every sale and are paid weekly. " : ""}Subscriptions last 30 days per payment.</p>${footerHTML()}`;
  $$("[data-plan]", view).forEach((b) => b.addEventListener("click", () => {
    if (!requireAuth()) return;
    busy(b, async () => {
      const { ok, data } = await fn("paystack/initialize", { type: "subscription", plan: b.dataset.plan, callback_url: location.origin + location.pathname + "?pay=1" });
      if (!ok) throw new Error(data.error || "Could not start the payment.");
      location.href = data.authorization_url;
    });
  }));
};

/* LIBRARY */
VIEWS.library = async () => {
  if (!requireAuth()) return;
  const { data } = await sb.from("purchases").select("id,paid_at,created_at,books(" + BOOK_COLS + ")").eq("user_id", S.user.id).eq("status", "paid").order("paid_at", { ascending: false });
  const { data: prog } = await sb.from("reading_progress").select("book_id,percent,last_page").eq("user_id", S.user.id);
  const { data: rr } = await sb.from("refund_requests").select("purchase_id,status").eq("user_id", S.user.id);
  const pm = Object.fromEntries((prog || []).map((r) => [r.book_id, r]));
  const rm = Object.fromEntries((rr || []).map((r) => [r.purchase_id, r.status]));
  const rows = (data || []).filter((r) => r.books);
  const within = (r) => Date.now() - new Date(r.paid_at || r.created_at).getTime() < 3 * 864e5;
  const refundBit = (r) => rm[r.id] ? `<div class="small muted" style="margin-top:6px">Refund ${esc(rm[r.id])}</div>` : within(r) ? `<button class="btn sm ghost" style="margin-top:6px" data-refund="${r.id}">Ask for refund</button>` : "";
  view.innerHTML = `<div class="page-head"><h1>My library</h1>${S.paidReader ? `<span class="badge ok">Reader Plus active</span>` : ""}</div>` +
    (rows.length ? `<div class="grid">${rows.map((r) => { const b = r.books; return `<div>${cardHTML(b)}<div class="progress"><i style="width:${pm[b.id]?.percent || 0}%"></i></div><a class="btn sm ghost" href="#/read/${esc(b.id)}">${pm[b.id] ? "Continue" : "Read"}</a>${refundBit(r)}</div>`; }).join("")}</div>`
      : `<div class="empty">You haven't bought any books yet.<br><a class="btn" style="margin-top:12px" href="#/browse">Browse books</a></div>`);
  $$("[data-refund]", view).forEach((b) => (b.onclick = () => {
    const reason = prompt("Why do you want a refund? (refunds are possible for 3 days after buying)");
    if (reason === null) return;
    busy(b, async () => {
      const { error } = await sb.rpc("request_refund", { _purchase: b.dataset.refund, _reason: reason });
      if (error) throw error;
      toast("Refund request sent. We will review it.", "ok"); route();
    });
  }));
};

/* READER (PDF) */
let pdfLibPromise;
function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  pdfLibPromise ??= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"; res(window.pdfjsLib); };
    s.onerror = () => rej(new Error("Could not load the PDF viewer. Check your connection."));
    document.head.appendChild(s);
  });
  return pdfLibPromise;
}
VIEWS.read = async ([id], _q, alive) => {
  if (!requireAuth()) return;
  const { data: b } = await sb.from("books").select("id,title,page_count").eq("id", id).maybeSingle();
  const { data: path } = await sb.rpc("reader_file_path", { _book: id });
  if (!b || !path) { view.innerHTML = `<div class="card-box"><h2>You can't read this book yet</h2><p class="muted">Buy it, or subscribe to Reader Plus to read any book.</p><a class="btn" href="#/book/${esc(id)}">Go to book page</a></div>`; return; }
  const { data: signed, error } = await sb.storage.from("manuscripts").createSignedUrl(path, 3600);
  if (error) throw error;
  const pdfjs = await loadPdfJs();
  const pdf = await pdfjs.getDocument(signed.signedUrl).promise;
  if (!alive()) return;
  const { data: pr } = await sb.from("reading_progress").select("last_page").eq("user_id", S.user.id).eq("book_id", id).maybeSingle();
  let page = Math.min(Math.max(pr?.last_page || 1, 1), pdf.numPages);
  view.innerHTML = `<div class="row spread"><h2 style="margin:0">${esc(b.title)}</h2><a class="btn ghost sm" href="#/book/${esc(id)}">Back</a></div>
  <div class="progress"><i id="pg"></i></div>
  <div class="reader-bar"><button class="btn sm ghost" id="prev">Previous</button><span>Page <input id="pn" type="number" min="1" max="${pdf.numPages}"> of ${pdf.numPages}</span><button class="btn sm" id="next">Next</button></div>
  <div class="pdf-wrap" id="wrap"><canvas id="cv"></canvas></div>
  <div class="reader-bar"><button class="btn sm ghost" id="prev2">Previous</button><button class="btn sm" id="next2">Next</button></div>`;
  let rendering = false, saveTimer;
  async function show(n) {
    if (rendering) return;
    rendering = true;
    page = Math.min(Math.max(n, 1), pdf.numPages);
    try {
      const pg = await pdf.getPage(page);
      const w = Math.min($("#wrap").clientWidth - 16, 900), base = pg.getViewport({ scale: 1 });
      const vp = pg.getViewport({ scale: (w / base.width) * (window.devicePixelRatio || 1) });
      const cv = $("#cv"); cv.width = vp.width; cv.height = vp.height; cv.style.width = w + "px";
      await pg.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
    } finally { rendering = false; }
    $("#pn").value = page; $("#pg").style.width = (page * 100 / pdf.numPages) + "%";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const { error: e } = await sb.rpc("record_page_read", { _book: id, _page: page });
      if (e) console.warn(e.message);
    }, 900);
  }
  $("#prev").onclick = $("#prev2").onclick = () => show(page - 1);
  $("#next").onclick = $("#next2").onclick = () => show(page + 1);
  $("#pn").onchange = (e) => show(Number(e.target.value) || 1);
  await show(page);
};

/* AUTHOR */
function bindBookActions(scope, done) {
  $$("[data-submit]", scope).forEach((b) => (b.onclick = () => busy(b, async () => { const { error } = await sb.from("books").update({ status: "in_review" }).eq("id", b.dataset.submit); if (error) throw error; toast("Submitted for review", "ok"); done(); })));
  $$("[data-unpub]", scope).forEach((b) => (b.onclick = () => { if (!confirm("Take this book off the store? Readers who already own it keep it.")) return; busy(b, async () => { const { error } = await sb.from("books").update({ status: "unpublished" }).eq("id", b.dataset.unpub); if (error) throw error; toast("Book unpublished", "ok"); done(); }); }));
  $$("[data-del]", scope).forEach((b) => (b.onclick = () => {
    if (!confirm("Delete this book permanently?")) return;
    busy(b, async () => {
      const bookId = b.dataset.del;
      const [{ data: files }, { data: bk }] = await Promise.all([sb.from("book_files").select("kind,storage_path").eq("book_id", bookId), sb.from("books").select("cover_path").eq("id", bookId).maybeSingle()]);
      const { error } = await sb.from("books").delete().eq("id", bookId);
      if (error) throw error;
      const bucketOf = { manuscript: "manuscripts", sample: "samples", audio: "audiobooks", audio_sample: "samples" };
      const by = { manuscripts: [], samples: [], audiobooks: [], covers: bk?.cover_path ? [bk.cover_path] : [] };
      (files || []).forEach((f) => by[bucketOf[f.kind]]?.push(f.storage_path));
      for (const [bucket, paths] of Object.entries(by)) if (paths.length) await sb.storage.from(bucket).remove(paths);
      toast("Book deleted", "ok"); location.hash = "#/author"; route();
    });
  }));
}
async function bookPage(id) {
  const [{ data: b }, stats] = await Promise.all([
    sb.from("books").select("id,title,subtitle,format,status,price_usd,price_ngn,review_note,cover_path,page_count,section").eq("id", id).eq("author_id", S.user.id).maybeSingle(),
    sb.rpc("author_stats"),
  ]);
  if (!b) { view.innerHTML = `<div class="empty"><h2>Book not found</h2><a class="btn" href="#/author">Back to Bookshelf</a></div>`; return; }
  const x = (stats.data?.books || []).find((r) => r.book_id === id) || {};
  const editable = ["draft", "rejected"].includes(b.status);
  const badge = { approved: "ok", in_review: "warn", rejected: "bad", draft: "" }[b.status] ?? "";
  const LABEL = { approved: "Live", in_review: "In review", draft: "Draft", rejected: "Needs changes", unpublished: "Unpublished" };
  const u = coverUrl(b.cover_path);
  const msg = b.status === "in_review" ? "We are checking your book. This usually takes about 24 hours."
    : b.status === "draft" ? "This is a draft. Submit it when you are ready and we will check it." : b.status === "approved" ? "Your book is live in the store." : b.status === "unpublished" ? "Your book is not in the store. Readers who already bought it keep it." : "";
  view.innerHTML = `<div class="page-head"><div><a class="small" href="#/author">&#8249; Bookshelf</a><h1 style="margin-top:4px">${esc(b.title)}</h1><div class="muted small">${b.format === "audiobook" ? "Audiobook" : "E-book"} · ${money(b.price_usd)}${b.page_count ? " · " + b.page_count + " pages" : ""}</div></div><span class="badge ${badge}">${esc(LABEL[b.status] || b.status)}</span></div>
  <div class="bookhead">${u ? `<img src="${esc(u)}" alt="">` : `<div class="ph"></div>`}<div>
    ${msg ? `<p style="margin:0 0 8px">${msg}</p>` : ""}${b.review_note ? `<div class="note" style="margin-bottom:10px"><b>Note from our team:</b> ${esc(b.review_note)}</div>` : ""}
    <div class="row">${editable ? `<a class="btn" href="#/author/edit/${b.id}">Edit</a><button class="btn ghost" data-submit="${b.id}">Submit for review</button>` : ""}${b.status === "approved" ? `<a class="btn" href="#/book/${b.id}">View in store</a><button class="btn ghost" data-unpub="${b.id}">Take off the store</button>` : ""}${editable ? `<button class="btn ghost danger-t" data-del="${b.id}">Delete</button>` : ""}</div>
  </div></div>
  <div class="stats">
    <div class="stat"><b>${x.sales ?? 0}</b><span>Sales</span></div>
    <div class="stat"><b>${money(x.earned)}</b><span>Earned</span></div>
    <div class="stat"><b>${x.pages_read ?? 0}</b><span>Pages read</span></div>
    <div class="stat"><b>${x.views ?? 0}</b><span>Views</span></div>
  </div>`;
  bindBookActions(view, () => route());
}

VIEWS.author = async ([sub, bid]) => {
  if (!requireAuth()) return;
  if (!S.author) {
    view.innerHTML = `<h1>${S.mode === "author" ? "Set up your author profile" : "Become an author"}</h1><p class="muted">Publish your books on BUORIN BOOKS and keep 80% of every sale. Authors are paid weekly.</p>
    <form id="apf" class="card-box" style="max-width:520px"><label>Pen name</label><input id="pen" required maxlength="80"><label>Short bio</label><textarea id="bio" maxlength="800"></textarea>
    <p class="small muted">By continuing you agree to the <a href="#/legal/authors">Author Agreement</a>. Authors who break the rules get up to three strikes.</p><button class="btn">Create author profile</button></form>`;
    $("#apf").addEventListener("submit", (e) => {
      e.preventDefault();
      busy($("button", e.target), async () => {
        const { error } = await sb.from("author_profiles").insert({ user_id: S.user.id, pen_name: $("#pen").value.trim(), bio: $("#bio").value.trim() || null });
        if (error) throw error;
        await loadUser(); toast("Welcome, author!", "ok"); route();
      });
    });
    return;
  }
  if (sub === "book") return bookPage(bid);
  if (sub === "new") return VIEWS.newbook();
  if (sub === "edit") return VIEWS.editbook([bid]);
  const uid = S.user.id;
  const [stats, books, payout, wds, strikes] = await Promise.all([
    sb.rpc("author_stats"),
    sb.from("books").select("id,title,subtitle,format,status,price_usd,price_ngn,review_note,cover_path,page_count").eq("author_id", uid).order("created_at", { ascending: false }),
    sb.from("author_payout_accounts").select("*").eq("user_id", uid).maybeSingle(),
    sb.from("withdrawals").select("*").eq("user_id", uid).order("requested_at", { ascending: false }).limit(10),
    sb.from("strikes").select("*").eq("author_id", uid).order("strike_number"),
  ]);
  const st = stats.data || {}, a = S.author, sk = strikes.data || [];
  const pa = payout.data || {};
  const payoutOk = !!(pa.bank_name && pa.account_number && pa.tax_confirmed_at);
  const per = Object.fromEntries((st.books || []).map((x) => [x.book_id, x]));
  const NG_BANKS = ["Access Bank", "Citibank Nigeria", "Ecobank Nigeria", "Fidelity Bank", "First Bank of Nigeria", "First City Monument Bank", "Guaranty Trust Bank", "Keystone Bank", "Kuda Bank", "Moniepoint MFB", "OPay", "PalmPay", "Polaris Bank", "Providus Bank", "Stanbic IBTC Bank", "Standard Chartered Bank", "Sterling Bank", "Union Bank of Nigeria", "United Bank For Africa", "Unity Bank", "Wema Bank", "Zenith Bank"];
  const isNG = (S.profile?.country || "NG") === "NG";
  const knownBank = NG_BANKS.includes(pa.bank_name);
  const bankField = isNG
    ? `<select id="bn" required><option value="">Choose your bank</option>${NG_BANKS.map((n) => `<option ${pa.bank_name === n ? "selected" : ""}>${esc(n)}</option>`).join("")}<option value="__other" ${pa.bank_name && !knownBank ? "selected" : ""}>Other bank…</option></select><input id="bno" placeholder="Type your bank name" maxlength="80" style="margin-top:8px" value="${pa.bank_name && !knownBank ? esc(pa.bank_name) : ""}" ${pa.bank_name && !knownBank ? "" : "hidden"}>`
    : `<input id="bn" required value="${esc(pa.bank_name)}">`;
  const tab = S.authorTab || "shelf";
  const LABEL = { approved: "Live", in_review: "In review", draft: "Draft", rejected: "Needs changes", unpublished: "Unpublished" };
  const shelfRow = (b) => {
    const x = per[b.id] || {};
    const badge = { approved: "ok", in_review: "warn", rejected: "bad", draft: "" }[b.status] ?? "";
    const u = coverUrl(b.cover_path);
    return `<tr class="go" data-go="${b.id}"><td><div class="bk">${u ? `<img src="${esc(u)}" alt="" loading="lazy">` : `<div class="ph"></div>`}<div><b>${esc(b.title)}</b><span class="small muted">${b.format === "audiobook" ? "Audiobook" : "E-book"} · ${money(b.price_usd)}</span>${b.review_note ? `<span class="small" style="color:var(--danger)">Needs changes</span>` : ""}</div></div></td>
      <td><span class="badge ${badge}">${esc(LABEL[b.status] || b.status)}</span></td><td class="num hide-m">${x.sales ?? 0} sold</td><td class="num hide-m">${money(x.earned)}</td><td class="num arrow">&#8250;</td></tr>`;
  };
  view.innerHTML = `
  <div class="page-head"><div><h1>Author Studio</h1><div class="muted small">${esc(a.pen_name)} · <span class="badge ${a.plan === "paid" ? "ok" : ""}">${a.plan === "paid" ? "Paid author" : "Free author"}</span> <span class="badge ${sk.length ? "warn" : ""}">Strike ${sk.length}/3</span> ${a.status !== "active" ? `<span class="badge bad">${esc(a.status)}</span>` : ""}</div></div><a class="btn" href="#/author/new">+ Create</a></div>
  ${sk.map((s) => `<div class="note" style="margin-bottom:10px"><b>Strike ${s.strike_number}:</b> ${esc(s.reason)} <span class="small">(${fdate(s.issued_at)})</span><br>${s.appeal_status === "none" && s.strike_number < 3 ? `<button class="btn sm ghost" data-appeal="${s.id}" style="margin-top:6px">Appeal this strike</button>` : `Appeal: ${esc(s.appeal_status)}`}</div>`).join("")}
  ${payoutOk ? "" : `<div class="note" style="margin-bottom:16px"><b>Action needed:</b> add your bank details and tax information in the <a href="#/author" data-tab="account">Account</a> tab before you can withdraw.</div>`}
  <div class="tabbar" role="tablist"><button data-tab="shelf">Bookshelf</button><button data-tab="earn">Earnings</button><button data-tab="account">Account${payoutOk ? "" : " &#9679;"}</button></div>
  <div class="tabpane" data-pane="shelf">
    ${(books.data || []).length ? `<div class="shelf"><div class="table-wrap"><table><thead><tr><th>Title</th><th>Status</th><th class="num hide-m">Sales</th><th class="num hide-m">Earned</th><th></th></tr></thead><tbody>${books.data.map(shelfRow).join("")}</tbody></table></div><div class="shelf-foot">${books.data.length} title${books.data.length === 1 ? "" : "s"} · tap a book to see its sales and options</div></div>` : `<div class="empty card-box">Your bookshelf is empty. <a href="#/author/new">Create your first title</a>.</div>`}
  </div>
  <div class="tabpane" data-pane="earn" hidden>
  <div class="stats">
    <div class="stat"><b>${money(st.balance)}</b><span>Wallet balance</span></div>
    <div class="stat"><b>${money(st.total_earned)}</b><span>Total earned</span></div>
    <div class="stat"><b>${money(st.pending_withdrawals)}</b><span>Pending withdrawals</span></div>
  </div>${convNote()}
  <div class="card-box"><h3>Withdraw</h3>
    <p class="small muted">A withdrawal stays pending and is paid one week later on the same weekday.</p>
    <div class="row"><input id="wamt" type="number" min="0.01" step="0.01" placeholder="Amount in USD" style="max-width:200px"><button class="btn" id="wbtn">Withdraw</button></div>
    ${(wds.data || []).length ? `<div class="table-wrap" style="margin-top:12px"><table><tr><th>Requested</th><th>Amount</th><th>Pay date</th><th>Status</th><th></th></tr>${wds.data.map((w) => `<tr><td>${fdate(w.requested_at)}</td><td>${money(w.amount_usd)}</td><td>${fdate(w.payable_on)}</td><td>${esc(w.status)}</td><td>${w.status === "pending" ? `<button class="btn sm ghost" data-cw="${w.id}">Cancel</button>` : ""}</td></tr>`).join("")}</table></div>` : ""}
  </div>
  </div>
  <div class="tabpane" data-pane="account" hidden>
  <div class="card-box" id="payout-box"><h3>Payout and tax details</h3>
    <p class="small muted">Used only to pay you and for tax records. Only you and BUORIN BOOKS admins can see this.</p>
    <form id="bank">
      <h4 style="margin:6px 0">Bank account</h4>
      <div class="field-row two"><div><label>Bank name</label>${bankField}</div><div><label>Account number</label><input id="bx" required inputmode="numeric" value="${esc(pa.account_number)}"></div></div>
      <label>Account name (must match your legal name)</label><input id="bm" required value="${esc(pa.account_name)}">
      <h4 style="margin:16px 0 6px">Tax information</h4>
      <div class="field-row two"><div><label>Full legal name</label><input id="tn" required maxlength="150" value="${esc(pa.legal_name)}"></div><div><label>Country of tax residence</label><input id="tc" required maxlength="60" value="${esc(pa.tax_country || (COUNTRIES.find((c) => c[0] === S.profile?.country)?.[1] ?? ""))}"></div></div>
      <div class="field-row two"><div><label>I am earning as</label><select id="tt"><option value="individual" ${pa.tax_type !== "business" ? "selected" : ""}>An individual</option><option value="business" ${pa.tax_type === "business" ? "selected" : ""}>A registered business</option></select></div><div><label>Tax ID / TIN (if you have one)</label><input id="ti" maxlength="40" value="${esc(pa.tax_id)}"></div></div>
      <label class="check" style="display:flex;gap:8px;align-items:flex-start;margin-top:10px"><input type="checkbox" id="tk" ${pa.tax_confirmed_at ? "checked" : ""} style="width:auto;margin-top:3px"><span class="small">I confirm these details are true. I understand I am responsible for any tax on my earnings, and BUORIN BOOKS may ask me for more information.</span></label>
      <div style="margin-top:12px"><button class="btn">Save payout and tax details</button></div>
    </form>
  </div>
  </div>`;
  const showTab = (t) => {
    S.authorTab = t;
    $$(".tabbar [data-tab]", view).forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
    $$(".tabpane", view).forEach((p) => (p.hidden = p.dataset.pane !== t));
  };
  $$("[data-tab]", view).forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); showTab(b.dataset.tab); }));
  showTab(tab);
  $$("[data-go]", view).forEach((r) => r.addEventListener("click", () => { location.hash = "#/author/book/" + r.dataset.go; }));
  if (!window.__ktMenuClose) { window.__ktMenuClose = true; document.addEventListener("click", (e) => $$("details.menu[open]").forEach((d) => { if (!d.contains(e.target)) d.open = false; })); }

  $("#wbtn").onclick = (e) => busy(e.target, async () => {
    const amt = Number($("#wamt").value);
    if (!(amt > 0)) throw new Error("Enter an amount.");
    const { error } = await sb.rpc("request_withdrawal", { _amount: amt });
    if (error) throw error;
    toast("Withdrawal requested", "ok"); route();
  });
  $$("[data-cw]", view).forEach((b) => (b.onclick = () => busy(b, async () => { const { error } = await sb.rpc("cancel_withdrawal", { _id: b.dataset.cw }); if (error) throw error; route(); })));
  $$("[data-appeal]", view).forEach((b) => (b.onclick = () => {
    const note = prompt("Why should this strike be removed?");
    if (!note) return;
    busy(b, async () => { const { error } = await sb.from("strikes").update({ appeal_status: "pending", appeal_note: note }).eq("id", b.dataset.appeal); if (error) throw error; toast("Appeal sent", "ok"); route(); });
  }));
  const bankVal = () => { const v = $("#bn").value; return (v === "__other" ? $("#bno").value : v).trim(); };
  $("#bn").addEventListener("change", () => { const o = $("#bn").value === "__other" && $("#bno"); if ($("#bno")) { $("#bno").hidden = !o; $("#bno").required = !!o; } });
  $("#bank").addEventListener("submit", (e) => {
    if (!bankVal()) { e.preventDefault(); return toast("Please choose or type your bank.", "err"); }
    e.preventDefault();
    busy($("button", e.target), async () => {
      if (!$("#tk").checked) throw new Error("Please tick the box to confirm your tax details are true.");
      const { error } = await sb.from("author_payout_accounts").upsert({
        user_id: uid, country: S.profile?.country || null,
        bank_name: bankVal(), account_number: $("#bx").value.trim(), account_name: $("#bm").value.trim(),
        legal_name: $("#tn").value.trim(), tax_country: $("#tc").value.trim(), tax_type: $("#tt").value,
        tax_id: $("#ti").value.trim() || null, tax_confirmed_at: pa.tax_confirmed_at || new Date().toISOString(),
      });
      if (error) throw error;
      toast("Payout and tax details saved", "ok"); route();
    });
  });
};

/* ADMIN */
VIEWS.admin = async () => {
  if (!requireAuth()) return;
  if (!S.staff) { view.innerHTML = `<div class="empty"><h2>Staff only</h2></div>`; return; }
  const [stats, review, wds, authors, appeals, refunds] = await Promise.all([
    sb.rpc("admin_stats"),
    sb.from("books").select("id,title,price_usd,page_count,submitted_at,author_id,author_profiles(pen_name),book_tags(tags(name))").eq("status", "in_review").order("submitted_at"),
    sb.from("withdrawals").select("*").eq("status", "pending").order("payable_on"),
    sb.from("author_profiles").select("user_id,pen_name,status,plan").order("created_at", { ascending: false }).limit(50),
    sb.from("strikes").select("*,author_profiles(pen_name)").eq("appeal_status", "pending"),
    sb.from("refund_requests").select("id,reason,created_at,user_id,purchase_id,purchases(price_usd,amount_charged,currency,books(title))").eq("status", "pending").order("created_at"),
  ]);
  const st = stats.data || {};
  const strikeRows = (await sb.from("strikes").select("author_id")).data || [];
  const cnt = {}; strikeRows.forEach((r) => (cnt[r.author_id] = (cnt[r.author_id] || 0) + 1));
  const payouts = {};
  if ((wds.data || []).length) {
    const { data } = await sb.from("author_payout_accounts").select("*").in("user_id", wds.data.map((w) => w.user_id));
    (data || []).forEach((r) => (payouts[r.user_id] = r));
  }
  const names = Object.fromEntries((authors.data || []).map((a) => [a.user_id, a.pen_name]));
  const tile = (n, l) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`;
  const todo = [
    [(review.data || []).length, "books waiting for review"],
    [(wds.data || []).length, "withdrawals to pay"],
    [(refunds.data || []).length, "refund requests"],
    [(appeals.data || []).length, "strike appeals"],
    [Number(st.open_reports || 0), "open reports (see Admin tools)"],
  ].filter(([n]) => n > 0);
  const todoHTML = todo.length
    ? `<div class="note" style="margin-bottom:16px"><b>Needs your attention</b><br>${todo.map(([n, t]) => `${n} ${t}`).join(" · ")}</div>`
    : `<div class="note" style="margin-bottom:16px;background:var(--teal-l);border-color:var(--line);color:var(--ink)"><b>All clear.</b> Nothing is waiting for you.</div>`;
  view.innerHTML = `<div class="page-head"><h1>Admin</h1></div>${todoHTML}
  <div class="stats">${tile(st.total_users ?? 0, "Users")}${tile(st.total_authors ?? 0, "Authors")}${tile(st.paid_readers ?? 0, "Paid readers")}${tile(st.paid_authors ?? 0, "Paid authors")}${tile(st.books_approved ?? 0, "Live books")}${tile(st.books_in_review ?? 0, "In review")}${tile(st.sales_count ?? 0, "Sales")}${tile(usd(st.gross_sales_usd), "Gross sales")}${tile(usd(st.platform_share_usd), "BUORIN BOOKS 20%")}${tile(usd(st.owed_to_authors_usd), "Owed to authors")}${tile(usd(st.pending_withdrawals_usd), "Pending payouts")}${tile(st.open_reports ?? 0, "Open reports")}</div>
  <h2>Books waiting for review</h2>
  ${(review.data || []).length ? (review.data).map((b) => `<div class="card-box"><div class="row spread"><div><b>${esc(b.title)}</b> <span class="muted small">by ${esc(b.author_profiles?.pen_name)} · ${usd(b.price_usd)} · ${b.page_count} pages</span><div class="small">${(b.book_tags || []).map((t) => `<span class="badge">${esc(t.tags?.name)}</span>`).join(" ")}</div></div>
  <div class="row"><button class="btn sm ghost" data-open="${b.id}" data-author="${b.author_id}">Open file</button><button class="btn sm" data-ok="${b.id}" data-uid="${b.author_id}" data-title="${esc(b.title)}">Approve</button><button class="btn sm danger" data-no="${b.id}" data-uid="${b.author_id}" data-title="${esc(b.title)}">Reject</button></div></div></div>`).join("") : `<div class="empty">Nothing to review.</div>`}
  <h2>Withdrawals to pay</h2>
  ${(wds.data || []).length ? `<div class="shelf table-wrap"><table><tr><th>Author</th><th>Amount</th><th>Pay on</th><th>Bank</th><th></th></tr>${wds.data.map((w) => { const p = payouts[w.user_id]; return `<tr><td>${esc(names[w.user_id] || w.user_id.slice(0, 8))}</td><td>${usd(w.amount_usd)}</td><td>${fdate(w.payable_on)}</td><td class="small">${p ? `${esc(p.bank_name)}<br>${esc(p.account_number)}<br>${esc(p.account_name)}<br><span class="muted">Tax: ${esc(p.legal_name || "not given")} · ${esc(p.tax_country || "")} · ${esc(p.tax_type || "")}${p.tax_id ? " · ID " + esc(p.tax_id) : ""}</span>` : "No bank details"}</td><td><div class="row">${w.transfer_ref ? `<span class="badge warn">Transfer sent, waiting for Paystack</span>` : `<button class="btn sm cta" style="width:auto;padding:7px 12px;font-size:.88rem" data-pay="${w.id}">Pay via Paystack</button>`}${w.note ? `<div class="small muted">${esc(w.note)}</div>` : ""}<button class="btn sm" data-paid="${w.id}" data-uid="${w.user_id}" data-amt="${w.amount_usd}">Mark paid</button><button class="btn sm danger" data-rej="${w.id}" data-uid="${w.user_id}" data-amt="${w.amount_usd}">Reject</button></div></td></tr>`; }).join("")}</table></div>` : `<div class="empty">No pending withdrawals.</div>`}
  <h2>Refund requests</h2>
  ${(refunds.data || []).length ? refunds.data.map((r) => `<div class="card-box"><b>${esc(r.purchases?.books?.title || "Book")}</b> <span class="muted small">${esc(r.purchases?.currency || "")} ${Number(r.purchases?.amount_charged || 0).toLocaleString()} · ${fdate(r.created_at)}</span><br><span class="muted">${esc(r.reason || "No reason given")}</span><div class="row" style="margin-top:8px"><button class="btn sm" data-rfok="${r.id}" data-uid="${r.user_id}" data-pid="${r.purchase_id}" data-t="${esc(r.purchases?.books?.title || "your book")}">Approve and refund</button><button class="btn sm danger" data-rfno="${r.id}" data-uid="${r.user_id}" data-t="${esc(r.purchases?.books?.title || "your book")}">Decline</button></div></div>`).join("") : `<div class="empty">No refund requests.</div>`}
  <h2>Strike appeals</h2>
  ${(appeals.data || []).length ? appeals.data.map((s) => `<div class="card-box"><b>${esc(s.author_profiles?.pen_name)}</b>: strike ${s.strike_number} (${esc(s.reason)})<br><span class="muted">Appeal: ${esc(s.appeal_note)}</span><div class="row" style="margin-top:8px"><button class="btn sm" data-acc="${s.id}" data-uid="${s.author_id}">Accept appeal</button><button class="btn sm danger" data-rjc="${s.id}" data-uid="${s.author_id}">Reject appeal</button></div></div>`).join("") : `<div class="empty">No appeals.</div>`}
  <h2>Authors</h2>
  <div class="table-wrap"><table><tr><th>Author</th><th>Plan</th><th>Status</th><th>Strikes</th><th></th></tr>${(authors.data || []).map((a) => `<tr><td>${esc(a.pen_name)}</td><td>${esc(a.plan)}</td><td>${esc(a.status)}</td><td>${cnt[a.user_id] || 0}/3</td><td>${(cnt[a.user_id] || 0) < 3 ? `<button class="btn sm ghost" data-strike="${a.user_id}">Issue strike</button>` : ""}</td></tr>`).join("")}</table></div>
  <h2>Backup</h2><p class="muted small">Downloads a copy of your main data as a file. Keep it somewhere safe, do it every week.</p><button class="btn ghost" id="backup">Download backup</button>`;
  $("#backup").onclick = (e) => busy(e.currentTarget, async () => {
    const tables = ["profiles", "author_profiles", "books", "book_tags", "purchases", "subscriptions", "wallet_entries", "withdrawals", "reviews", "reports", "strikes", "refund_requests", "subscribers", "promotions", "referrals", "platform_settings"];
    const out = { exported_at: new Date().toISOString() }, failed = [];
    for (const t of tables) { const { data, error } = await sb.from(t).select("*").limit(50000); if (error) failed.push(t); else out[t] = data; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: "application/json" }));
    a.download = `koratales-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    toast(failed.length ? `Saved, but could not read: ${failed.join(", ")}` : "Backup downloaded", failed.length ? "err" : "ok");
  });

  const act = (sel, key, run) => $$(sel, view).forEach((b) => (b.onclick = () => busy(b, async () => { await run(b.dataset[key], b); route(); })));
  const upd = async (table, vals, id) => { const { error } = await sb.from(table).update(vals).eq("id", id); if (error) throw error; };
  act("[data-ok]", "ok", async (id, b) => {
    await upd("books", { status: "approved" }, id);
    await notify(b.dataset.uid, "Your book is live on BUORIN BOOKS", `Good news! "${b.dataset.title}" has been approved and is now live on BUORIN BOOKS.`);
  });
  act("[data-no]", "no", async (id, b) => {
    const note = prompt("Why is this book rejected? The author will see this."); if (!note) throw new Error("A reason is required.");
    await upd("books", { status: "rejected", review_note: note }, id);
    await notify(b.dataset.uid, "Your book needs changes", `We could not approve "${b.dataset.title}" yet.\n\nReason: ${note}\n\nYou can edit the book and submit it again from your author dashboard.`);
  });
  act("[data-paid]", "paid", async (id, b) => {
    await upd("withdrawals", { status: "paid" }, id);
    await notify(b.dataset.uid, "Your BUORIN BOOKS payout has been sent", `We have sent your withdrawal of $${Number(b.dataset.amt).toFixed(2)}. It should reach your bank account shortly.`);
  });
  act("[data-rej]", "rej", async (id, b) => {
    const note = prompt("Reason for rejecting this withdrawal?"); if (!note) throw new Error("A reason is required.");
    await upd("withdrawals", { status: "rejected", note }, id);
    await notify(b.dataset.uid, "Your withdrawal was not paid", `Your withdrawal of $${Number(b.dataset.amt).toFixed(2)} was rejected and the money is back in your wallet.\n\nReason: ${note}`);
  });
  act("[data-pay]", "pay", async (id) => {
    if (!confirm("Send this payout to the author's bank through Paystack now?")) throw new Error("Cancelled");
    const r = await fn("paystack/payout", { withdrawal_id: id });
    if (!r.ok) throw new Error(r.data?.error || "Could not start the transfer.");
    toast(`Transfer started (₦${Number(r.data.naira).toLocaleString()}). It is marked paid when Paystack confirms.`, "ok");
  });
  act("[data-rfok]", "rfok", async (id, b) => {
    const { error } = await sb.rpc("process_refund", { _request: id, _approve: true });
    if (error) throw error;
    const r = await fn("paystack/refund", { purchase_id: b.dataset.pid });
    if (!r.ok) toast("Marked refunded, but Paystack did not return the money: " + (r.data?.error || "error") + ". Refund it in the Paystack dashboard.", "err");
    await notify(b.dataset.uid, "Your BUORIN BOOKS refund was approved", `Your refund for "${b.dataset.t}" was approved. The money goes back to your original payment method; banks can take a few days.`);
  });
  act("[data-rfno]", "rfno", async (id, b) => {
    const { error } = await sb.rpc("process_refund", { _request: id, _approve: false });
    if (error) throw error;
    await notify(b.dataset.uid, "Your BUORIN BOOKS refund request", `We could not approve the refund for "${b.dataset.t}". Please read our Refund Policy or reply to this email if you think this is a mistake.`);
  });
  act("[data-acc]", "acc", async (id, b) => {
    await upd("strikes", { appeal_status: "accepted" }, id);
    await notify(b.dataset.uid, "Your strike appeal was accepted", "We reviewed your appeal and accepted it. Your author account is active again.");
  });
  act("[data-rjc]", "rjc", async (id, b) => {
    await upd("strikes", { appeal_status: "rejected" }, id);
    await notify(b.dataset.uid, "Your strike appeal was not accepted", "We reviewed your appeal and could not accept it. Please read the Author Agreement carefully. Another offense can lead to a permanent ban.");
  });
  act("[data-strike]", "strike", async (aid) => {
    const reason = prompt("Reason for this strike (the author will see it):");
    if (!reason) throw new Error("A reason is required.");
    const n = (cnt[aid] || 0) + 1;
    const { error } = await sb.from("strikes").insert({ author_id: aid, strike_number: n, reason });
    if (error) throw error;
    const msg = { 1: "This is a warning. Your account stays active.", 2: "Your author account has been deactivated. You can appeal this strike from your author dashboard.", 3: "Your author account has been permanently banned." }[n];
    toast(`Strike ${n} issued.`, "ok");
    await notify(aid, `BUORIN BOOKS strike ${n} of 3`, `We found a problem with your author account.\n\nReason: ${reason}\n\n${msg}\n\nPlease read the Author Agreement on BUORIN BOOKS.`);
  });
  $$("[data-open]", view).forEach((b) => (b.onclick = async () => {
    let bucket = "manuscripts";
    let { data: path } = await sb.rpc("reader_file_path", { _book: b.dataset.open });
    if (!path) {
      const { data: aud } = await sb.rpc("reader_audio_paths", { _book: b.dataset.open });
      const first = Array.isArray(aud) ? aud[0] : aud;
      path = typeof first === "string" ? first : first?.storage_path || first?.path || null;
      bucket = "audiobooks";
    }
    if (!path) return toast("No file found.", "err");
    const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 600);
    if (error) return toast(errMsg(error), "err");
    window.open(data.signedUrl, "_blank", "noopener");
  }));
};

/* LEGAL (placeholders until the lawyer signs the real text) */
const LEGAL = {
  terms: ["Terms of Use", "BUORIN BOOKS is a platform where authors publish and readers buy or read books. Prices are shown in naira for Nigeria and US dollars elsewhere. Authors keep 80% of each sale. No refunds are given after 3 days."],
  privacy: ["Privacy Policy", "We collect the details you give us (name, email, country, payment and bank details) to run your account and pay authors. Card payments are handled by Paystack. We do not sell your data."],
  authors: ["Author Agreement", "You must own the rights to the books you upload. Unedited AI-generated or copied work is not allowed. Rule breaks lead to up to three strikes: (1) a warning, (2) account deactivation with the right to appeal, (3) a permanent ban if you offend again after an appeal. Authors are paid weekly."],
  refunds: ["Refund Policy", "You can ask for a refund within 3 days of buying a book. After 3 days, purchases are final."],
  takedown: ["Takedown Policy", "If you believe a book on BUORIN BOOKS infringes your rights, contact us with proof and the link to the book. We review every report."],
};
VIEWS.legal = async ([slug]) => {
  const l = LEGAL[slug] || LEGAL.terms;
  view.innerHTML = `<h1>${l[0]}</h1><div class="note">Draft text. The final version will be reviewed and approved by our lawyer before launch.</div><p style="margin-top:16px">${esc(l[1])}</p>${footerHTML()}`;
};

/* ---------- payment return (?pay=1&reference=...) ---------- */
async function handlePaymentReturn() {
  const u = new URL(location.href);
  const ref = u.searchParams.get("reference") || u.searchParams.get("trxref");
  if (!ref) return;
  u.searchParams.delete("pay"); u.searchParams.delete("reference"); u.searchParams.delete("trxref");
  history.replaceState(null, "", u.pathname + (u.search || "") + (location.hash || "#/"));
  if (!S.user) return toast("Sign in to finish checking your payment.", "err");
  toast("Confirming your payment…");
  const { ok, data } = await fn("paystack/verify", { reference: ref });
  if (ok && data.ok) {
    toast("Payment confirmed. Thank you!", "ok");
    await loadUser();
    location.hash = data.kind === "subscription" ? "#/library" : "#/library";
  } else toast(data.error || "We could not confirm that payment yet. If you were charged, contact us.", "err");
}

/* ---------- extras (audiobooks, PUBBY, promotions, etc.) ---------- */
registerExtras({ sb, S, VIEWS, $, $$, esc, view, toast, busy, fn, route, requireAuth, usd, cardHTML, BOOK_COLS, errMsg, fdate, loadPdfJs, footerHTML });

/* ---------- boot ---------- */
(async function boot() {
  await Promise.all([loadSettings(), loadUser()]);
  await handlePaymentReturn();
  await route();
})();
