/* KoraTales extras: edit/delete books, audiobooks, PUBBY chat, promotions, reports, settings,
   trending, stationery section, Google sign-in, low-data mode, PWA. */
export function registerExtras(ctx) {
  const { sb, S, VIEWS, $, $$, esc, view, toast, busy, fn, route, requireAuth, usd, cardHTML, BOOK_COLS, errMsg, fdate, loadPdfJs, footerHTML } = ctx;

  const featured = (b) => `<div style="position:relative">${cardHTML(b)}<span class="badge warn" style="position:absolute;top:8px;left:8px">Featured</span></div>`;
  const today = () => new Date().toISOString().slice(0, 10);
  const safeName = (n) => n.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
  const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

  /* ---------- BROWSE (books / stationery) ---------- */
  VIEWS.browse = async (_p, q) => {
    const term = (q.get("q") || "").trim(), tag = q.get("tag"), sec = q.get("sec") === "stationery" ? "stationery" : "books";
    const link = (o) => "#/browse?" + new URLSearchParams({ sec, ...(term ? { q: term } : {}), ...(tag ? { tag } : {}), ...o }).toString();
    view.innerHTML = `<h1>Browse</h1>
    <div class="tabs"><a class="chip ${sec === "books" ? "on" : ""}" href="#/browse">Books</a><a class="chip ${sec === "stationery" ? "on" : ""}" href="#/browse?sec=stationery">Stationery &amp; Printables</a></div>
    <form id="sf" class="row" style="margin-bottom:18px"><input id="sq" style="flex:1 1 220px" placeholder="Search titles and descriptions" value="${esc(term)}"><button class="btn">Search</button></form>
    <div class="tabs" id="tagbar"></div><div id="list" class="grid"></div>`;
    $("#sf").addEventListener("submit", (e) => { e.preventDefault(); location.hash = "#/browse?" + new URLSearchParams({ sec, q: $("#sq").value.trim() }).toString(); });
    const { data: tags } = await sb.from("tags").select("id,name,kind").order("kind").order("name");
    $("#tagbar").innerHTML = (tags || []).map((t) => `<a class="chip ${tag === t.id ? "on" : ""}" href="${link({ tag: t.id, q: "" }).replace("&q=", "")}">${esc(t.name)}</a>`).join("");
    let books = [];
    const hydrate = async (ids) => {
      if (!ids.length) return [];
      const r = await sb.from("books").select(BOOK_COLS).in("id", ids).eq("status", "approved").eq("section", sec);
      return (r.data || []).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    };
    if (term) {
      const { data } = await sb.rpc("search_books", { _q: term, _limit: 50 });
      books = await hydrate((data || []).map((b) => b.id));
    } else if (tag) {
      const { data: bt } = await sb.from("book_tags").select("book_id").eq("tag_id", tag).limit(80);
      books = await hydrate((bt || []).map((r) => r.book_id));
    } else {
      books = (await sb.from("books").select(BOOK_COLS).eq("status", "approved").eq("section", sec).order("approved_at", { ascending: false }).limit(60)).data || [];
    }
    $("#list").innerHTML = books.length ? books.map(cardHTML).join("") : `<div class="empty" style="grid-column:1/-1">Nothing here yet.</div>`;
  };

  /* ---------- TRENDING (with Featured promotions) ---------- */
  VIEWS.trending = async () => {
    view.innerHTML = `<h1>Trending</h1><p class="muted">What readers are loving this week.</p><div id="tr" class="grid"><div class="loading" style="grid-column:1/-1">Loading…</div></div>`;
    const d = today();
    const [{ data: pr }, { data: t }] = await Promise.all([
      sb.from("promotions").select("slot,books(" + BOOK_COLS + ")").eq("placement", "trending").lte("starts_on", d).gte("ends_on", d).order("slot"),
      sb.rpc("trending_books", { _limit: 40 }),
    ]);
    const feat = (pr || []).map((r) => r.books).filter((b) => b && b.status === "approved" && b.section === "books");
    const fids = new Set(feat.map((b) => b.id));
    const ids = (t || []).map((r) => r.book_id).filter((i) => !fids.has(i));
    let rest = [];
    if (ids.length) {
      const r = await sb.from("books").select(BOOK_COLS).in("id", ids).eq("status", "approved").eq("section", "books");
      rest = (r.data || []).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    }
    const html = feat.map(featured).join("") + rest.map(cardHTML).join("");
    $("#tr").innerHTML = html || `<div class="empty" style="grid-column:1/-1">No books yet.</div>`;
  };

  /* ---------- ADD BOOK (ebook or audiobook, books or stationery) ---------- */
  const audioType = (f) => f.type || (/\.m4a$/i.test(f.name) ? "audio/mp4" : "audio/mpeg");

  /* upload one file with a live progress callback (bytes sent so far) */
  async function putFile(bucket, path, file, type, onBytes) {
    const { data } = await sb.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) throw new Error("Please sign in again, then retry.");
    const url = `${sb.supabaseUrl}/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
    await new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open("POST", url);
      x.setRequestHeader("Authorization", "Bearer " + token);
      x.setRequestHeader("apikey", sb.supabaseKey);
      x.setRequestHeader("x-upsert", "true");
      x.setRequestHeader("Content-Type", type || file.type || "application/octet-stream");
      x.upload.onprogress = (e) => { if (e.lengthComputable) onBytes(e.loaded); };
      x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error("Upload failed (" + x.status + "). Please try again.")));
      x.onerror = () => reject(new Error("Upload failed. Check your internet and try again."));
      x.ontimeout = x.onerror; x.timeout = 20 * 60 * 1000;
      x.send(file);
    });
  }
  /* Resize a cover to a small JPEG so pages load fast (a phone photo can be several MB) */
  async function shrinkCover(file, maxH = 1100) {
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, maxH / bmp.height);
      const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h);
      const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
      if (!blob || blob.size >= file.size) return file;
      return new File([blob], "cover.jpg", { type: "image/jpeg" });
    } catch { return file; }
  }
  const fmtMB = (n) => (n / 1048576).toFixed(n > 10485760 ? 0 : 1) + " MB";
  function progressTracker(total) {
    total = total || 1; let done = 0;
    const wrap = $("#upwrap"), bar = $("#upbar"), txt = $("#uptxt");
    const paint = (cur) => { const v = Math.min(done + cur, total); bar.style.width = (v / total * 100).toFixed(1) + "%"; txt.textContent = `Uploading ${Math.round(v / total * 100)}% (${fmtMB(v)} of ${fmtMB(total)}). Please keep this page open.`; };
    const api = {
      shrunk(n) { total = Math.max(1, total - n); },
      show() { wrap.hidden = false; $$(".stepnav button").forEach((b) => (b.disabled = true)); paint(0); },
      hide() { wrap.hidden = true; $$(".stepnav button").forEach((b) => (b.disabled = false)); },
      up: async (bucket, path, file, type) => { try { await putFile(bucket, path, file, type, paint); } catch (e) { api.hide(); throw e; } done += file.size; paint(0); },
    };
    return api;
  }

  /* ---------- KDP-style step-by-step setup: Details, Content, Pricing, Publish ---------- */
  const STEP_NAMES = ["Details", "Content", "Pricing", "Publish"];
  const stepsHead = () => `<ol class="steps" id="steps">${STEP_NAMES.map((n, i) => `<li data-s="${i + 1}"><span>${i + 1}</span>${n}</li>`).join("")}</ol><div class="stepbar"><i id="stbar"></i></div>`;
  const stepNav = (finalLabel) => `<div class="uploading" id="upwrap" hidden><div class="progress"><i id="upbar" style="width:0"></i></div><div class="small muted" id="uptxt"></div></div><div class="stepnav"><button class="btn ghost" type="button" id="stBack" hidden>Back</button><span style="flex:1"></span><button class="btn ghost" type="button" id="draft">Save as draft</button><button class="btn" type="button" id="stNext">Save and continue</button><button class="btn" id="stFinal" data-mode="in_review" hidden>${finalLabel}</button></div>`;
  const royalty = () => {
    const share = Number(S.settings?.author_share_pct ?? 80), v = Number($("#pu")?.value);
    const el = $("#roy"); if (!el) return;
    el.textContent = v >= 0.99 ? `You earn about $${(v * share / 100).toFixed(2)} from each sale (${share}%). KoraTales keeps ${100 - share}%.` : `You keep ${share}% of every sale. KoraTales keeps ${100 - share}%.`;
  };
  function wireSteps(form, onShow) {
    const panels = $$(".step", form); let cur = 1;
    const fields = (n) => $$("input,select,textarea", panels[n - 1]);
    const show = (n) => {
      cur = n;
      panels.forEach((p, i) => (p.hidden = i + 1 !== n));
      $$("#steps li").forEach((li) => { const k = Number(li.dataset.s); li.classList.toggle("on", k === n); li.classList.toggle("done", k < n); });
      $("#stbar").style.width = `${(n / panels.length) * 100}%`;
      $("#stBack").hidden = n === 1; $("#stNext").hidden = n === panels.length; $("#stFinal").hidden = n !== panels.length;
      onShow?.(n); window.scrollTo(0, 0);
    };
    const validStep = (n) => fields(n).every((el) => el.reportValidity());
    $("#stNext").addEventListener("click", () => { if (validStep(cur)) show(cur + 1); });
    $("#stBack").addEventListener("click", () => show(cur - 1));
    $$("#steps li").forEach((li) => li.addEventListener("click", () => { const k = Number(li.dataset.s); if (k < cur) show(k); }));
    show(1);
    return {
      last: () => cur === panels.length, next: () => { if (validStep(cur)) show(cur + 1); },
      validAll() { for (let n = 1; n <= panels.length; n++) if (!fields(n).every((el) => el.checkValidity())) { show(n); validStep(n); return false; } return true; },
    };
  }
  const summaryOf = (rows) => `<dl class="summary">${rows.filter(([, v]) => v).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;

  VIEWS.newbook = async () => {
    const { data: tags } = await sb.from("tags").select("id,name,kind").order("kind").order("name");
    view.innerHTML = `<div class="page-head"><h1>Create a new title</h1><a class="btn ghost sm" href="#/author">Back to Bookshelf</a></div>
    <form id="nb" class="card-box" style="max-width:760px">${stepsHead()}
      <section class="step" data-step="1"><h2>Book details</h2><p class="sub">Tell readers what your book is about. Every new book is checked by our team before it goes live.</p>
        <div class="field-row two"><div><label>Format</label><select id="fmt"><option value="ebook">E-book (PDF)</option><option value="audiobook">Audiobook (MP3 or M4A)</option></select></div>
          <div><label>Section</label><select id="sec"><option value="books">Books</option><option value="stationery">Stationery &amp; Printables</option></select></div></div>
        <p class="small muted">Planners, journals, notebooks and other low-content items belong in Stationery &amp; Printables.</p>
        <label>Title</label><input id="t" required maxlength="200">
        <label>Subtitle (optional)</label><input id="st" maxlength="200">
        <label>Description</label><textarea id="d" maxlength="4000" rows="6"></textarea>
        <label>Genre, tropes and moods (choose up to 6)</label>
        <div class="row" id="tg">${(tags || []).map((t) => `<label class="chip" style="margin:0;font-weight:500"><input type="checkbox" value="${t.id}" style="margin-right:6px">${esc(t.name)}</label>`).join("")}</div>
      </section>
      <section class="step" data-step="2" hidden><h2>Book content</h2><p class="sub">Upload your cover and your book file.</p>
        <label>Cover image (JPG, PNG or WebP, up to 10 MB. We make it smaller automatically)</label><input id="cv" type="file" accept="image/jpeg,image/png,image/webp" required>
        <div id="ebookBox"><div class="field-row two"><div><label>Book file (PDF, up to 50 MB)</label><input id="mf" type="file" accept="application/pdf" required></div>
          <div><label>Pages</label><input id="pc" type="number" min="1" required placeholder="Filled in from your PDF"></div></div>
          <label>Free sample (PDF, optional)</label><input id="sf" type="file" accept="application/pdf"></div>
        <div id="audioBox" hidden><label>Audio chapters (MP3 or M4A, up to 50 MB each, in order)</label><input id="af" type="file" accept="audio/mpeg,audio/mp4,audio/x-m4a,.mp3,.m4a" multiple>
          <p class="small muted">Files are ordered by file name, so name them 01, 02, 03… Each file becomes one chapter.</p>
          <label>Free audio sample (optional, up to 20 MB)</label><input id="as" type="file" accept="audio/mpeg,audio/mp4,audio/x-m4a,.mp3,.m4a"></div>
      </section>
      <section class="step" data-step="3" hidden><h2>Pricing</h2><p class="sub">Set your price. Readers in Nigeria pay in naira, everyone else pays in dollars.</p>
        <div class="field-row two"><div><label>Price in USD ($0.99 to $99.99)</label><input id="pu" type="number" step="0.01" min="0.99" max="99.99" required></div>
          <div><label>Price in naira (optional)</label><input id="pn" type="number" step="1" min="1" placeholder="Auto from the dollar price"></div></div>
        <div class="note" id="roy" style="margin-top:12px"></div>
      </section>
      <section class="step" data-step="4" hidden><h2>Review and publish</h2><p class="sub">Check your details. Our team reviews every book, usually within 24 hours.</p>
        <div id="sum"></div>
        <label class="check" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="own" style="width:auto;margin-top:3px"><span class="small">This book is my own work. Unedited AI-generated or copied books are not allowed.</span></label>
      </section>
      ${stepNav("Submit for review")}
    </form>`;
    const toggle = () => {
      const audio = $("#fmt").value === "audiobook";
      $("#ebookBox").hidden = audio; $("#audioBox").hidden = !audio;
      $("#mf").required = !audio; $("#pc").required = !audio; $("#af").required = audio;
    };
    $("#fmt").addEventListener("change", toggle); toggle();
    $("#mf").addEventListener("change", async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { const pdf = await (await loadPdfJs()).getDocument({ data: await f.arrayBuffer() }).promise; $("#pc").value = pdf.numPages; }
      catch { toast("Could not read the PDF page count. Type it in.", "err"); }
    });
    $("#tg").addEventListener("change", (e) => { if ($$("#tg input:checked").length > 6) { e.target.checked = false; toast("Choose up to 6 tags.", "err"); } });

    const wiz = wireSteps($("#nb"), (n) => {
      if (n === 3) royalty();
      if (n === 4) {
        const audio = $("#fmt").value === "audiobook";
        $("#sum").innerHTML = summaryOf([
          ["Title", $("#t").value.trim()], ["Subtitle", $("#st").value.trim()],
          ["Format", audio ? "Audiobook" : "E-book (PDF)"], ["Section", $("#sec").selectedOptions[0].textContent],
          ["Categories", $$("#tg input:checked").map((i) => i.parentElement.textContent.trim()).join(", ")],
          ["Cover", $("#cv").files[0]?.name], [audio ? "Audio files" : "Book file", audio ? `${$("#af").files.length} file(s)` : $("#mf").files[0]?.name],
          ["Pages", audio ? "" : $("#pc").value], ["Price", `$${$("#pu").value}${$("#pn").value ? ` / ₦${$("#pn").value}` : ""}`],
        ]);
      }
    });
    $("#pu").addEventListener("input", royalty);
    async function save(btn, submit) {
      if (!wiz.validAll()) return;
      if (submit && !$("#own").checked) { toast("Please confirm this book is your own work.", "err"); return; }
      await busy(btn, async () => {
        const uid = S.user.id, bookId = crypto.randomUUID(), audio = $("#fmt").value === "audiobook";
        let created = false;
        const prog = progressTracker([$("#cv").files[0], $("#mf").files[0], $("#sf").files[0], ...($("#af").files || []), $("#as").files[0]].filter(Boolean).reduce((a, f) => a + f.size, 0));
        const up = prog.up;
        try {
        let cvF = $("#cv").files[0];
        if (cvF.size > 10 * 1048576) throw new Error("Cover is bigger than 10 MB.");
        const cvOrig = cvF.size; cvF = await shrinkCover(cvF); prog.shrunk(cvOrig - cvF.size);
        const ext = (cvF.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
        const mfF = $("#mf").files[0], sfF = $("#sf").files[0];
        const audios = [...($("#af").files || [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const asF = $("#as").files[0];
        if (audio) {
          if (!audios.length) throw new Error("Add at least one audio file.");
          if (audios.some((f) => f.size > 50 * 1048576)) throw new Error("Each audio file must be 50 MB or smaller. Split long audio into chapters.");
          if (asF && asF.size > 20 * 1048576) throw new Error("The audio sample must be 20 MB or smaller.");
        } else {
          if (!mfF) throw new Error("Add your PDF.");
          if (mfF.size > 50 * 1048576) throw new Error("Book file is bigger than 50 MB.");
        }
        const { error: be } = await sb.from("books").insert({
          id: bookId, author_id: uid, title: $("#t").value.trim(), subtitle: $("#st").value.trim() || null, description: $("#d").value.trim() || null,
          price_usd: Number($("#pu").value), price_ngn: $("#pn").value ? Number($("#pn").value) : null,
          page_count: audio ? null : Number($("#pc").value), format: audio ? "audiobook" : "ebook", section: $("#sec").value, status: "draft",
        });
        if (be) throw be;
        created = true; prog.show();
        const coverPath = `${uid}/${bookId}/cover.${ext}`;
        await up("covers", coverPath, cvF);
        const rows = [];
        if (audio) {
          for (let i = 0; i < audios.length; i++) {
            const f = audios[i], p = `${uid}/${bookId}/${String(i + 1).padStart(2, "0")}-${safeName(f.name)}`;
            await up("audiobooks", p, f, audioType(f));
            rows.push({ book_id: bookId, kind: "audio", storage_path: p, file_type: audioType(f), size_bytes: f.size, label: f.name.replace(/\.[^.]+$/, "").slice(0, 80), sort_order: i });
          }
          if (asF) { const p = `${uid}/${bookId}/sample-${safeName(asF.name)}`; await up("samples", p, asF, audioType(asF)); rows.push({ book_id: bookId, kind: "audio_sample", storage_path: p, file_type: audioType(asF), size_bytes: asF.size }); }
        } else {
          const p = `${uid}/${bookId}/book.pdf`; await up("manuscripts", p, mfF);
          rows.push({ book_id: bookId, kind: "manuscript", storage_path: p, file_type: "pdf", size_bytes: mfF.size });
          if (sfF) { const sp = `${uid}/${bookId}/sample.pdf`; await up("samples", sp, sfF); rows.push({ book_id: bookId, kind: "sample", storage_path: sp, file_type: "pdf", size_bytes: sfF.size }); }
        }
        const { error: fe } = await sb.from("book_files").insert(rows); if (fe) throw fe;
        const tagRows = $$("#tg input:checked").map((i) => ({ book_id: bookId, tag_id: i.value }));
        if (tagRows.length) { const { error } = await sb.from("book_tags").insert(tagRows); if (error) throw error; }
        const { error: ue } = await sb.from("books").update({ cover_path: coverPath, ...(submit ? { status: "in_review" } : {}) }).eq("id", bookId); if (ue) throw ue;
        toast(submit ? "Submitted for review" : "Saved as draft", "ok");
        location.hash = "#/author";
        } catch (e) {
          prog.hide();
          if (created) { await sb.from("books").delete().eq("id", bookId); toast("The upload did not finish, so nothing was saved. Please try again.", "err"); }
          throw e;
        }
      });
    }
    $("#nb").addEventListener("submit", (e) => { e.preventDefault(); if (!wiz.last()) return wiz.next(); save($("#stFinal"), true); });
    $("#draft").addEventListener("click", (e) => save(e.target, false));
  };

  /* ---------- EDIT BOOK (draft or rejected only) ---------- */
  VIEWS.editbook = async ([id]) => {
    const { data: b } = await sb.from("books").select("*").eq("id", id).eq("author_id", S.user.id).maybeSingle();
    if (!b) { view.innerHTML = `<div class="empty"><h2>Book not found</h2><a class="btn" href="#/author">Back</a></div>`; return; }
    if (!["draft", "rejected"].includes(b.status)) { view.innerHTML = `<div class="card-box"><h2>This book can't be edited now</h2><p class="muted">Books that are live or in review can't be edited. Unpublish a live book first, or wait for the review to finish.</p><a class="btn" href="#/author">Back</a></div>`; return; }
    const [{ data: tags }, { data: bt }] = await Promise.all([sb.from("tags").select("id,name").order("name"), sb.from("book_tags").select("tag_id").eq("book_id", id)]);
    const have = new Set((bt || []).map((r) => r.tag_id));
    view.innerHTML = `<div class="page-head"><h1>Edit title</h1><a class="btn ghost sm" href="#/author">Back to Bookshelf</a></div>${b.review_note ? `<div class="note" style="margin-bottom:14px"><b>Reviewer note:</b> ${esc(b.review_note)}</div>` : ""}
    <form id="eb" class="card-box" style="max-width:760px">${stepsHead()}
      <section class="step" data-step="1"><h2>Book details</h2><p class="sub">Tell readers what your book is about.</p>
        <label>Section</label><select id="sec"><option value="books" ${b.section === "books" ? "selected" : ""}>Books</option><option value="stationery" ${b.section === "stationery" ? "selected" : ""}>Stationery &amp; Printables</option></select>
        <label>Title</label><input id="t" required maxlength="200" value="${esc(b.title)}">
        <label>Subtitle</label><input id="st" maxlength="200" value="${esc(b.subtitle)}">
        <label>Description</label><textarea id="d" maxlength="4000" rows="6">${esc(b.description)}</textarea>
        <label>Genre, tropes and moods (up to 6)</label>
        <div class="row" id="tg">${(tags || []).map((t) => `<label class="chip" style="margin:0;font-weight:500"><input type="checkbox" value="${t.id}" ${have.has(t.id) ? "checked" : ""} style="margin-right:6px">${esc(t.name)}</label>`).join("")}</div>
      </section>
      <section class="step" data-step="2" hidden><h2>Book content</h2><p class="sub">Leave these empty to keep your current files.</p>
        <label>Replace cover (optional)</label><input id="cv" type="file" accept="image/jpeg,image/png,image/webp">
        ${b.format === "ebook" ? `<label>Replace book file (PDF, optional)</label><input id="mf" type="file" accept="application/pdf"><label>Pages</label><input id="pc" type="number" min="1" value="${esc(b.page_count ?? "")}" required>`
          : `<p class="small muted">To change audio files, delete this draft and add the audiobook again.</p>`}
      </section>
      <section class="step" data-step="3" hidden><h2>Pricing</h2><p class="sub">Readers in Nigeria pay in naira, everyone else pays in dollars.</p>
        <div class="field-row two"><div><label>Price in USD ($0.99 to $99.99)</label><input id="pu" type="number" step="0.01" min="0.99" max="99.99" required value="${esc(b.price_usd)}"></div>
          <div><label>Price in naira (optional)</label><input id="pn" type="number" min="1" value="${esc(b.price_ngn ?? "")}"></div></div>
        <div class="note" id="roy" style="margin-top:12px"></div>
      </section>
      <section class="step" data-step="4" hidden><h2>Review and publish</h2><p class="sub">Save as a draft, or submit it to our team for review.</p>
        <div id="sum"></div>
        <label class="check" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="own" style="width:auto;margin-top:3px"><span class="small">This book is my own work. Unedited AI-generated or copied books are not allowed.</span></label>
      </section>
      ${stepNav("Save and submit for review")}
    </form>`;
    $("#tg").addEventListener("change", (e) => { if ($$("#tg input:checked").length > 6) { e.target.checked = false; toast("Choose up to 6 tags.", "err"); } });
    $("#mf")?.addEventListener("change", async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { const pdf = await (await loadPdfJs()).getDocument({ data: await f.arrayBuffer() }).promise; $("#pc").value = pdf.numPages; } catch { /* ignore */ }
    });
    const wiz = wireSteps($("#eb"), (n) => {
      if (n === 3) royalty();
      if (n === 4) $("#sum").innerHTML = summaryOf([
        ["Title", $("#t").value.trim()], ["Subtitle", $("#st").value.trim()], ["Section", $("#sec").selectedOptions[0].textContent],
        ["Categories", $$("#tg input:checked").map((i) => i.parentElement.textContent.trim()).join(", ")],
        ["New cover", $("#cv").files[0]?.name], ["New book file", $("#mf")?.files[0]?.name], ["Pages", $("#pc")?.value],
        ["Price", `$${$("#pu").value}${$("#pn").value ? ` / ₦${$("#pn").value}` : ""}`],
      ]);
    });
    $("#pu").addEventListener("input", royalty);
    async function save(btn, submit) {
      if (!wiz.validAll()) return;
      if (submit && !$("#own").checked) { toast("Please confirm this book is your own work.", "err"); return; }
      await busy(btn, async () => {
        const uid = S.user.id, upd = {
          title: $("#t").value.trim(), subtitle: $("#st").value.trim() || null, description: $("#d").value.trim() || null, section: $("#sec").value,
          price_usd: Number($("#pu").value), price_ngn: $("#pn").value ? Number($("#pn").value) : null,
        };
        if (b.format === "ebook") upd.page_count = Number($("#pc").value);
        const prog = progressTracker([$("#cv").files[0], $("#mf")?.files[0]].filter(Boolean).reduce((a, f) => a + f.size, 0));
        const up = prog.up; if ($("#cv").files[0] || $("#mf")?.files[0]) prog.show();
        let cvF = $("#cv").files[0];
        if (cvF) {
          if (cvF.size > 10 * 1048576) throw new Error("Cover is bigger than 10 MB.");
          const cvOrig = cvF.size; cvF = await shrinkCover(cvF); prog.shrunk(cvOrig - cvF.size);
          const ext = (cvF.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
          const p = `${uid}/${id}/cover-${Date.now()}.${ext}`;
          await up("covers", p, cvF); upd.cover_path = p;
        }
        const mfF = $("#mf")?.files[0];
        if (mfF) {
          if (mfF.size > 50 * 1048576) throw new Error("Book file is bigger than 50 MB.");
          const p = `${uid}/${id}/book.pdf`; await up("manuscripts", p, mfF);
          await sb.from("book_files").update({ size_bytes: mfF.size }).eq("book_id", id).eq("kind", "manuscript");
        }
        prog.hide();
        if (submit) upd.status = "in_review";
        const { error } = await sb.from("books").update(upd).eq("id", id); if (error) throw error;
        await sb.from("book_tags").delete().eq("book_id", id);
        const rows = $$("#tg input:checked").map((i) => ({ book_id: id, tag_id: i.value }));
        if (rows.length) { const { error: te } = await sb.from("book_tags").insert(rows); if (te) throw te; }
        toast(submit ? "Submitted for review" : "Changes saved", "ok");
        location.hash = "#/author";
      });
    }
    $("#eb").addEventListener("submit", (e) => { e.preventDefault(); if (!wiz.last()) return wiz.next(); save($("#stFinal"), true); });
    $("#draft").addEventListener("click", (e) => save(e.target, false));
  };

  /* ---------- AUDIOBOOK PLAYER ---------- */
  async function listen([id], _q, alive) {
    if (!requireAuth()) return;
    const [{ data: b }, { data: tracks }] = await Promise.all([sb.from("books").select("id,title").eq("id", id).maybeSingle(), sb.rpc("reader_audio_paths", { _book: id })]);
    if (!b || !tracks?.length) { view.innerHTML = `<div class="card-box"><h2>You can't listen to this yet</h2><p class="muted">Buy it, or subscribe to Reader Plus to listen to any book.</p><a class="btn" href="#/book/${esc(id)}">Go to book page</a></div>`; return; }
    const { data: signed, error } = await sb.storage.from("audiobooks").createSignedUrls(tracks.map((t) => t.path), 3600);
    if (error) throw error;
    if (!alive()) return;
    const urls = Object.fromEntries((signed || []).map((s) => [s.path, s.signedUrl]));
    const key = "kt_audio_" + id;
    let cur = Math.min(Number(localStorage.getItem(key) || 0), tracks.length - 1);
    view.innerHTML = `<div class="row spread"><h2 style="margin:0">${esc(b.title)}</h2><a class="btn ghost sm" href="#/book/${esc(id)}">Back</a></div>
    <div class="card-box" style="margin-top:14px"><div id="now" class="small muted"></div><audio id="au" controls preload="metadata" style="width:100%;margin-top:8px"></audio></div>
    <h3>Chapters</h3><div id="ch"></div>`;
    const au = $("#au");
    function play(i, auto) {
      cur = i; try { localStorage.setItem(key, String(i)); } catch { /* ignore */ }
      au.src = urls[tracks[i].path]; $("#now").textContent = `Now playing: ${tracks[i].label || "Chapter " + (i + 1)}`;
      $("#ch").innerHTML = tracks.map((t, k) => `<button class="chip ${k === cur ? "on" : ""}" data-i="${k}" style="display:block;width:100%;text-align:left;margin-bottom:6px;border-radius:12px;padding:10px 14px">${k + 1}. ${esc(t.label || "Chapter " + (k + 1))}</button>`).join("");
      $$("#ch [data-i]").forEach((b2) => (b2.onclick = () => play(Number(b2.dataset.i), true)));
      if (auto) au.play().catch(() => {});
    }
    au.addEventListener("ended", () => { if (cur + 1 < tracks.length) play(cur + 1, true); });
    play(cur, false);
  }
  const origRead = VIEWS.read;
  VIEWS.read = async (p, q, alive) => {
    const { data } = await sb.from("books").select("format").eq("id", p[0]).maybeSingle();
    return data?.format === "audiobook" ? listen(p, q, alive) : origRead(p, q, alive);
  };

  /* ---------- PUBBY CHAT ---------- */
  VIEWS.pubby = async () => {
    if (!requireAuth()) return;
    const paid = S.paidReader || S.author?.plan === "paid";
    if (!paid) {
      view.innerHTML = `<h1>PUBBY</h1><div class="card-box"><p>PUBBY is KoraTales' AI helper for paid members. Authors get help with descriptions, titles and marketing. Readers get reading help.</p><a class="btn" href="#/plans">See plans</a></div>`;
      return;
    }
    const msgs = [];
    view.innerHTML = `<h1>PUBBY</h1><p class="muted">Your AI helper. Ask about writing, book descriptions, marketing or reading.</p>
    <div id="chat" class="chat"></div>
    <form id="cf" class="row" style="margin-top:12px"><input id="ci" style="flex:1 1 220px" placeholder="Ask PUBBY…" maxlength="1500" autocomplete="off"><button class="btn">Send</button></form>
    <p id="cq" class="small muted"></p>`;
    const chat = $("#chat");
    const draw = () => {
      chat.innerHTML = msgs.length ? msgs.map((m) => `<div class="bubble ${m.role}">${esc(m.text).replace(/\n/g, "<br>")}</div>`).join("") : `<div class="empty">Say hello to PUBBY.</div>`;
      chat.scrollTop = chat.scrollHeight;
    };
    draw();
    $("#cf").addEventListener("submit", (e) => {
      e.preventDefault();
      const text = $("#ci").value.trim(); if (!text) return;
      busy($("button", e.target), async () => {
        msgs.push({ role: "user", text }); $("#ci").value = ""; draw();
        const { ok, data } = await fn("pubby", { messages: msgs });
        if (!ok) { msgs.pop(); draw(); $("#ci").value = text; throw new Error(data.error || "PUBBY is unavailable right now."); }
        msgs.push({ role: "assistant", text: data.reply }); draw();
        $("#cq").textContent = data.quota ? `${data.quota.used}/${data.quota.limit} messages used today` : "";
      });
    });
  };

  /* ---------- STAFF TOOLS: settings, reports, promotions ---------- */
  const LABELS = {
    author_share_pct: "Author share of each sale (%)", page_rate_usd: "Pay per page read (USD)", page_cap_per_reader_month: "Page-read cap per reader per month",
    refund_window_days: "Refund window (days)", bookfinder_daily_free: "Book-Finder searches per day (free)", bookfinder_daily_paid: "Book-Finder searches per day (paid)",
    pubby_daily_paid: "PUBBY messages per day (paid)", reader_credit_per_book_usd: "Reader credit per book bought (USD)", referral_reward_usd: "Referral reward (USD)",
    reader_plus_usd: "Reader Plus price (USD)", reader_plus_ngn: "Reader Plus price (NGN)", author_plus_usd: "Paid Author price (USD)", author_plus_ngn: "Paid Author price (NGN)",
    home_promo_slots: "Home promotion slots", trending_promo_slots: "Trending promotion slots", usd_to_ngn: "Exchange rate (NGN per USD)", usd_to_ghs: "Display rate: Ghana cedi per USD (approx.)", usd_to_ugx: "Display rate: Ugandan shilling per USD (approx.)", usd_to_tzs: "Display rate: Tanzanian shilling per USD (approx.)", usd_to_rwf: "Display rate: Rwandan franc per USD (approx.)", usd_to_egp: "Display rate: Egyptian pound per USD (approx.)", usd_to_xaf: "Display rate: Central African CFA franc per USD (approx.)", usd_to_aud: "Display rate: Australian dollar per USD (approx.)", usd_to_aed: "Display rate: UAE dirham per USD (approx.)", usd_to_inr: "Display rate: Indian rupee per USD (approx.)", usd_to_kes: "Display rate: Kenyan shilling per USD (approx.)", usd_to_zar: "Display rate: South African rand per USD (approx.)", usd_to_xof: "Display rate: CFA franc per USD (approx.)", usd_to_gbp: "Display rate: British pound per USD (approx.)", usd_to_eur: "Display rate: euro per USD (approx.)", usd_to_cad: "Display rate: Canadian dollar per USD (approx.)",
  };
  VIEWS.staff = async (_p, q) => {
    if (!requireAuth()) return;
    if (!S.staff) { view.innerHTML = `<div class="empty"><h2>Staff only</h2></div>`; return; }
    const tab = q.get("tab") || "reports";
    view.innerHTML = `<h1>Admin tools</h1><div class="tabs">${[["reports", "Reports"], ["promos", "Promotions"], ["settings", "Settings"]].map(([k, t]) => `<a class="chip ${tab === k ? "on" : ""}" href="#/staff?tab=${k}">${t}</a>`).join("")}<a class="chip" href="#/admin">Back to Admin</a></div><div id="pane"><div class="loading">Loading…</div></div>`;
    const pane = $("#pane");

    if (tab === "settings") {
      const { data } = await sb.from("platform_settings").select("key,value").order("key");
      pane.innerHTML = `${S.admin ? "" : `<div class="note">Only admins can change settings.</div>`}<form id="sf" class="card-box" style="max-width:560px">${(data || []).map((r) => `<label>${esc(LABELS[r.key] || r.key)}</label><input data-k="${esc(r.key)}" value="${esc(r.value)}" ${S.admin ? "" : "disabled"}>`).join("")}${S.admin ? `<div style="margin-top:14px"><button class="btn">Save settings</button></div>` : ""}</form>`;
      $("#sf")?.addEventListener("submit", (e) => {
        e.preventDefault();
        busy($("button", e.target), async () => {
          for (const i of $$("input[data-k]", e.target)) {
            const n = Number(i.value);
            if (!Number.isFinite(n) || i.value.trim() === "") throw new Error(`"${LABELS[i.dataset.k] || i.dataset.k}" must be a number.`);
            const { error } = await sb.from("platform_settings").update({ value: n, updated_by: S.user.id, updated_at: new Date().toISOString() }).eq("key", i.dataset.k);
            if (error) throw error;
          }
          toast("Settings saved", "ok");
        });
      });
      return;
    }

    if (tab === "reports") {
      const { data } = await sb.from("reports").select("*,books(id,title,status)").in("status", ["open", "reviewing"]).order("created_at");
      pane.innerHTML = (data || []).length ? data.map((r) => `<div class="card-box"><b><a href="#/book/${esc(r.book_id)}">${esc(r.books?.title || "Book")}</a></b> <span class="badge ${r.books?.status === "approved" ? "ok" : "warn"}">${esc(r.books?.status || "")}</span> <span class="muted small">${fdate(r.created_at)}</span><div><b>${esc(r.reason)}</b></div><div class="muted">${esc(r.details || "")}</div>
        <div class="row" style="margin-top:10px">${r.books?.status === "approved" ? `<button class="btn sm danger" data-unpub="${r.id}" data-book="${esc(r.book_id)}">Unpublish book</button>` : ""}<button class="btn sm" data-res="${r.id}">Resolved</button><button class="btn sm ghost" data-dis="${r.id}">Dismiss</button></div></div>`).join("") : `<div class="empty">No open reports.</div>`;
      const setStatus = (id, status) => sb.from("reports").update({ status, resolved_by: S.user.id }).eq("id", id).then(({ error }) => { if (error) throw error; });
      $$("[data-res]", pane).forEach((b) => (b.onclick = () => busy(b, async () => { await setStatus(b.dataset.res, "resolved"); route(); })));
      $$("[data-dis]", pane).forEach((b) => (b.onclick = () => busy(b, async () => { await setStatus(b.dataset.dis, "dismissed"); route(); })));
      $$("[data-unpub]", pane).forEach((b) => (b.onclick = () => { if (!confirm("Take this book off the store?")) return; busy(b, async () => {
        const { error } = await sb.from("books").update({ status: "unpublished" }).eq("id", b.dataset.book); if (error) throw error;
        await setStatus(b.dataset.unpub, "resolved"); toast("Book unpublished", "ok"); route(); }); }));
      return;
    }

    // promotions
    const [{ data: books }, { data: promos }, { data: s }] = await Promise.all([
      sb.from("books").select("id,title,author_profiles(pen_name)").eq("status", "approved").eq("section", "books").order("title").limit(300),
      sb.from("promotions").select("*,books(title)").gte("ends_on", today()).order("starts_on"),
      sb.from("platform_settings").select("key,value").in("key", ["home_promo_slots", "trending_promo_slots"]),
    ]);
    const slots = Object.fromEntries((s || []).map((r) => [r.key, Number(r.value)]));
    pane.innerHTML = `<p class="muted">Only books by paid authors can be promoted. Slots rotate weekly: pick the week each book is featured.</p>
    <form id="pf" class="card-box" style="max-width:640px"><div class="field-row two">
      <div><label>Book</label><select id="pb" required>${(books || []).map((b) => `<option value="${b.id}">${esc(b.title)} (${esc(b.author_profiles?.pen_name)})</option>`).join("")}</select></div>
      <div><label>Where</label><select id="pw"><option value="home">Home (${slots.home_promo_slots ?? 3} slots)</option><option value="trending">Trending (${slots.trending_promo_slots ?? 10} slots)</option></select></div>
      <div><label>Slot number</label><input id="ps" type="number" min="1" value="1" required></div>
      <div><label>Starts on</label><input id="pd" type="date" value="${today()}" required></div>
      <div><label>Weeks</label><input id="pk" type="number" min="1" max="12" value="1" required></div></div>
      <div style="margin-top:14px"><button class="btn">Add promotion</button></div></form>
    <h3>Current and upcoming</h3>${(promos || []).length ? `<div class="table-wrap"><table><tr><th>Book</th><th>Where</th><th>Slot</th><th>From</th><th>To</th><th></th></tr>${promos.map((p) => `<tr><td>${esc(p.books?.title)}</td><td>${esc(p.placement)}</td><td>${p.slot}</td><td>${fdate(p.starts_on)}</td><td>${fdate(p.ends_on)}</td><td><button class="btn sm danger" data-del="${p.id}">Remove</button></td></tr>`).join("")}</table></div>` : `<div class="empty">No promotions yet.</div>`}`;
    $("#pf").addEventListener("submit", (e) => {
      e.preventDefault();
      busy($("button", e.target), async () => {
        const start = $("#pd").value, weeks = Number($("#pk").value);
        const { error } = await sb.from("promotions").insert({ book_id: $("#pb").value, placement: $("#pw").value, slot: Number($("#ps").value), starts_on: start, ends_on: addDays(start, weeks * 7 - 1), created_by: S.user.id });
        if (error) throw error;
        toast("Promotion added", "ok"); route();
      });
    });
    $$("[data-del]", pane).forEach((b) => (b.onclick = () => busy(b, async () => { const { error } = await sb.from("promotions").delete().eq("id", b.dataset.del); if (error) throw error; route(); })));
  };

  /* ---------- Account: low-data mode ---------- */
  const origAccount = VIEWS.account;
  VIEWS.account = async (...a) => {
    await origAccount(...a);
    if (!S.user) return;
    view.insertAdjacentHTML("beforeend", `<div class="card-box" style="max-width:520px"><h3>Low-data mode</h3><label class="row" style="font-weight:500"><input type="checkbox" id="low" ${localStorage.getItem("kt_low") === "1" ? "checked" : ""}> Don't load book covers (saves mobile data)</label></div>`);
    $("#low")?.addEventListener("change", (e) => { try { localStorage.setItem("kt_low", e.target.checked ? "1" : "0"); } catch { /* ignore */ } toast(e.target.checked ? "Low-data mode on" : "Low-data mode off", "ok"); });
  };

  /* ---------- Login: Google button ---------- */
  // The Google button appears by itself once Google sign-in is switched on in Supabase
  let googleOn = null;
  async function googleEnabled() {
    if (googleOn !== null) return googleOn;
    try {
      const r = await fetch(`${sb.supabaseUrl}/auth/v1/settings`, { headers: { apikey: sb.supabaseKey } });
      const j = await r.json();
      googleOn = !!j?.external?.google;
    } catch { googleOn = false; }
    return googleOn;
  }
  const origLogin = VIEWS.login;
  VIEWS.login = async (...a) => {
    await origLogin(...a);
    const f = $("#af");
    if (!f || $("#gbtn")) return;
    if (!(await googleEnabled())) return;
    if (!$("#af") || $("#gbtn")) return;
    f.insertAdjacentHTML("afterend", `<button class="btn ghost" id="gbtn" style="width:100%;margin-bottom:14px">Continue with Google</button>`);
    $("#gbtn").addEventListener("click", async () => {
      const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
      if (error) toast("Google sign-in is not available right now. Use email.", "err");
    });
  };

  /* ---------- PWA ---------- */
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
}
