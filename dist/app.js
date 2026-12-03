const $ = (id) => document.getElementById(id);
const key = "libsearch.reservations.v1";
const search = $("search");
const dialog = $("details");
const dateFormat = new Intl.DateTimeFormat("kk-KZ", { dateStyle: "long" });
const collator = new Intl.Collator("kk");
let category = "";
let books = [];
let reservations = {};
let stock = {};
let serverMode = false;
let currentBook;
let pending = false;
let toastTimer;

function toast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  toastTimer = setTimeout(() => { $("toast").textContent = ""; }, 3700);
}

function localReservations() {
  const value = JSON.parse(localStorage.getItem(key) || "{}");
  return Object.fromEntries(books
    .filter(({ id }) => value?.[id] && Number.isFinite(Date.parse(value[id])))
    .map(({ id }) => [id, value[id]]));
}

function updateState(data) {
  reservations = data.reservations;
  stock = data.stock ?? {};
}

function count(book) {
  return stock[book.id] ?? Math.max(0, book.copies - Number(Boolean(reservations[book.id])));
}

function cover(book) {
  return `<div class="cover motif-${(book.id - 1) % 4}" style="--cover:${book.color}" aria-hidden="true">
    <span class="cover-author">${book.author}</span><b>${book.title}</b>
    <span class="cover-art"></span><span class="cover-imprint">LIBSEARCH</span>
  </div>`;
}

function availability(book) {
  const copies = count(book);
  return `<span class="status ${copies ? "" : "unavailable"}">${copies ? `Қолда бар · ${copies} дана` : "Қолда жоқ"}</span>`;
}

function reserveButton(book) {
  const reserved = Boolean(reservations[book.id]);
  const label = reserved ? "Брондалды" : "Брондау";
  return `<button class="primary" data-action="reserve" data-id="${book.id}" ${reserved || !count(book) ? "disabled" : ""}>${label}</button>`;
}

function renderCatalog() {
  const words = search.value.trim().normalize("NFKC").toLowerCase().split(/\s+/);
  const available = $("available").value;
  const visible = books.filter((book) => {
    const haystack = `${book.title} ${book.author}`.normalize("NFKC").toLowerCase();
    return words.every((word) => haystack.includes(word)) &&
      (!category || category === book.category) &&
      (available === "all" || (available === "yes") === Boolean(count(book)));
  });
  if ($("sort").value === "title") visible.sort((a, b) => collator.compare(a.title, b.title));
  if ($("sort").value === "year") visible.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  $("result-count").textContent = `${visible.length} кітап табылды`;
  $("empty").hidden = visible.length > 0;
  $("books").innerHTML = visible.map((book) => `
    <article class="card">
      <button class="cover-stage" type="button" style="--stage:${book.stage}" data-action="details" data-id="${book.id}" aria-label="«${book.title}» кітабы туралы">${cover(book)}</button>
      <div class="card-body"><span class="tag">${book.category}${book.year ? ` · ${book.year}` : ""}</span>
        <h3>${book.title}</h3><p class="author">${book.author}</p>${availability(book)}
        <div class="card-actions"><button class="secondary" data-action="details" data-id="${book.id}">Толығырақ</button>${reserveButton(book)}</div>
      </div>
    </article>`).join("");
  for (const button of $("categories").children) {
    button.setAttribute("aria-pressed", String(button.dataset.category === category));
  }
}

function renderReservations() {
  const active = books.filter((book) => reservations[book.id])
    .sort((a, b) => Date.parse(reservations[b.id]) - Date.parse(reservations[a.id]));
  $("badge").textContent = active.length;
  $("no-reservations").hidden = active.length > 0;
  $("reservation-list").innerHTML = active.map((book) => `
    <article class="reservation-row"><div class="reservation-book">${cover(book)}<div><h3>${book.title}</h3><p>${book.author}</p>
    <span class="tag">Брондалған күні · ${dateFormat.format(new Date(reservations[book.id]))}</span></div></div>
    <button class="secondary" data-action="cancel" data-id="${book.id}">Броннан бас тарту</button></article>`).join("");
}

function renderDialog(book, action) {
  currentBook = book;
  const confirming = action === "reserve" || action === "cancel";
  const titles = { reserve: "Кітапты брондау", cancel: "Броннан бас тарту", details: book.title };
  const actions = {
    reserve: `<button class="primary" data-action="commit-reserve" data-id="${book.id}">Бронды растау</button>`,
    cancel: `<button class="primary" data-action="commit-cancel" data-id="${book.id}">Бас тартуды растау</button>`,
    details: reserveButton(book)
  };
  $("detail-content").innerHTML = `
    <div class="dialog-top"><span class="tag">${book.category} · ${book.language}</span>
    <form method="dialog"><button class="secondary" aria-label="Жабу">✕</button></form></div>
    <div class="dialog-book">${cover(book)}<div><h2 id="detail-title">${titles[action]}</h2>
    <p class="author">${confirming ? `${book.title} · ` : ""}${book.author}</p>${availability(book)}</div></div>
    <p>${book.description}</p><div class="dialog-actions">${actions[action]}
    <form method="dialog"><button class="secondary">${confirming ? "Артқа" : "Жабу"}</button></form></div>
    <p id="dialog-error" role="alert"></p>`;
  if (!dialog.open) dialog.showModal();
  else dialog.querySelector("button").focus();
}

function renderRoute() {
  const personal = location.hash === "#reservations";
  $("catalog").hidden = personal;
  $("reservations").hidden = !personal;
  $("nav-catalog").toggleAttribute("aria-current", !personal);
  $("nav-reservations").toggleAttribute("aria-current", personal);
  if (personal) $("nav-reservations").setAttribute("aria-current", "page");
  else $("nav-catalog").setAttribute("aria-current", "page");
}

async function changeReservation(book, cancel) {
  if (pending) return;
  pending = true;
  const commit = dialog.querySelector("[data-action^='commit']");
  commit.disabled = true;
  try {
    if (serverMode) {
      const response = await fetch(`/api/reservations/${book.id}`, { method: cancel ? "DELETE" : "POST" });
      const data = await response.json();
      if (data.state) updateState(data.state);
      if (!response.ok) throw new Error(data.message);
    } else {
      const next = localReservations();
      if (!cancel && (!book.copies || next[book.id])) throw new Error("Бұл кітапты қазір брондау мүмкін емес.");
      if (cancel) delete next[book.id];
      else next[book.id] = new Date().toISOString();
      localStorage.setItem(key, JSON.stringify(next));
      reservations = next;
    }
    if (dialog.open) dialog.close();
    toast(cancel ? "Брон жойылды." : `«${book.title}» брондалды.`);
  } catch (error) {
    const message = error instanceof TypeError ? "Байланыс үзілді. Қайтадан көр." : error.message;
    if (dialog.open) $("dialog-error").textContent = message;
    else toast(message);
  } finally {
    pending = false;
    commit.disabled = false;
    renderCatalog();
    renderReservations();
    if (!dialog.open) {
      const selector = cancel ? "#nav-reservations" : `#books [data-action="details"][data-id="${book.id}"]`;
      document.querySelector(selector)?.focus();
    }
  }
}

search.addEventListener("input", renderCatalog);
$("search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  renderCatalog();
  $("catalog-results").scrollIntoView({ block: "start" });
});
$("available").addEventListener("change", renderCatalog);
$("sort").addEventListener("change", renderCatalog);
$("reset").addEventListener("click", () => {
  category = "";
  search.value = "";
  $("available").value = "all";
  $("sort").value = "default";
  renderCatalog();
  search.focus();
});
$("categories").addEventListener("click", (event) => {
  const button = event.target.closest("[data-category]");
  if (button) {
    category = button.dataset.category;
    renderCatalog();
  }
});
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  const book = books.find((item) => item.id === Number(id)) ?? currentBook;
  if (action.startsWith("commit-")) changeReservation(book, action === "commit-cancel");
  else renderDialog(book, action);
});
$("skip-main").addEventListener("click", (event) => {
  event.preventDefault();
  $("main-content").focus();
});
window.addEventListener("hashchange", () => {
  renderRoute();
  window.scrollTo(0, 0);
});
window.addEventListener("storage", (event) => {
  if (!serverMode && (event.key === key || event.key === null)) {
    try { reservations = localReservations(); }
    catch { toast("Браузердегі брон деректерін ашу мүмкін болмады."); }
    renderCatalog();
    renderReservations();
  }
});

async function initialize() {
  renderRoute();
  $("result-count").textContent = "Каталог жүктеліп жатыр…";
  try {
    const response = await fetch("books.json");
    if (!response.ok) throw new Error("Catalog unavailable");
    const data = await response.json();
    books = data.map(([id, title, author, category, year, copies, description, color, stage, language]) =>
      ({ id, title, author, category, year, copies, description, color, stage, language }));
    $("categories").innerHTML = ["", ...new Set(books.map((book) => book.category))]
      .map((label) => `<button data-category="${label}">${label || "Барлығы"}</button>`).join("");
    if (document.querySelector('meta[name="libsearch-server"]')) {
      serverMode = true;
      const stateResponse = await fetch("/api/state");
      if (!stateResponse.ok) throw new Error("Database unavailable");
      updateState(await stateResponse.json());
    } else {
      $("reservation-mode").hidden = false;
      try { reservations = localReservations(); }
      catch { toast("Браузердегі брон деректерін ашу мүмкін болмады."); }
    }
    renderCatalog();
    renderReservations();
  } catch {
    $("result-count").textContent = "Каталогты жүктеу мүмкін болмады. Бетті қайта ашып көр.";
    $("empty").hidden = true;
  }
}
initialize();
