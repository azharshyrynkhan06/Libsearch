const get = (id) => document.getElementById(id);
const number = new Intl.NumberFormat("kk-KZ", { maximumFractionDigits: 1 });
const phases = [["Барлығы", 1, 15], ["Бастау", 1, 3], ["Жоспарлау", 4, 8], ["Іске асыру", 9, 13], ["Қорғау", 14, 15]];

function append(parent, tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  parent.append(element);
  return element;
}

function renderLabs(labs, phase) {
  const query = get("lab-search").value.trim().normalize("NFKC").toLocaleLowerCase("kk");
  const terms = query.replace(/^лз\s+/, "").split(/\s+/);
  let count = 0;
  const list = get("lab-list");
  list.replaceChildren();
  for (const [id, title, work, evidence, target] of labs) {
    if (id < phase[1] || id > phase[2]) continue;
    const paddedId = String(id).padStart(2, "0");
    const index = `лз ${id} ${paddedId} ${title} ${work} ${evidence}`.toLocaleLowerCase("kk");
    if (!terms.every((term) => /^\d+$/.test(term) ? Number(term) === id : index.includes(term))) continue;
    count++;
    const row = append(list, "article", "", "lab-row");
    const detail = append(row, "details", "");
    const label = append(detail, "summary", "");
    append(label, "span", `ЛЗ ${id}`, "lab-label");
    append(label, "span", title, "lab-title");
    const body = append(detail, "div", "", "lab-body");
    append(body, "p", work);
    append(body, "p", evidence);
    if (target) append(body, "a", "Бөлімді ашу").href = `#${target}`;
    const download = append(row, "a", "Word", "secondary word-download");
    download.href = `reports/LibSearch-LZ-${paddedId}.docx`;
    download.download = "";
    download.setAttribute("aria-label", `ЛЗ ${id} Word файлын жүктеу`);
  }
  get("lab-count").textContent = `${count} жұмыс`;
  if (!count) append(list, "p", "Жұмыс табылмады. Басқа сөз немесе кезеңді таңда.", "empty");
}

function budget() {
  const cost = get("cost");
  const volume = get("volume");
  const output = get("budget-result");
  if (!cost.value || !volume.value || !cost.validity.valid || !volume.validity.valid) {
    output.textContent = "Шығынды және оң брон санын енгіз.";
    return;
  }
  const unit = cost.valueAsNumber / volume.valueAsNumber;
  output.textContent = `Бір брон: ${number.format(unit)} ₸ · Шығын +30%: ${number.format(unit * 1.3)} ₸ · Көлем −50%: ${number.format(unit * 2)} ₸`;
}

function forecast(throughput) {
  const input = get("remaining");
  const output = get("forecast-result");
  if (!input.value || !input.validity.valid) {
    output.textContent = "1 мен 120 аралығындағы бүтін сан енгіз.";
    return;
  }
  const trials = 4000;
  let seed = 2026;
  const weeks = Array.from({ length: trials }, () => {
    let remaining = input.valueAsNumber;
    let elapsed = 0;
    while (remaining > 0) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const index = Math.floor(seed * throughput.length / 2 ** 32);
      remaining -= throughput[index];
      elapsed++;
    }
    return elapsed;
  }).sort((a, b) => a - b);
  const p50 = weeks[Math.ceil(trials * 0.5) - 1];
  const p85 = weeks[Math.ceil(trials * 0.85) - 1];
  const probability = weeks.filter((elapsed) => elapsed <= 3).length * 100 / trials;
  output.textContent = `P50: ${p50} апта · P85: ${p85} апта · 3 аптада біту ықтималдығы: ${number.format(probability)}%`;
}

async function read(path) {
  const result = await fetch(path);
  if (!result.ok) throw new Error(path);
  return result.json();
}

get("cost").addEventListener("input", budget);
get("volume").addEventListener("input", budget);
budget();

try {
  const data = await read("project.json");
  get("work-count").textContent = data.labs.length;
  let activePhase = phases[0];
  const buttons = phases.map((phase) => {
    const button = append(get("phases"), "button", phase[0], "secondary");
    button.setAttribute("aria-pressed", String(phase === phases[0]));
    button.addEventListener("click", () => {
      for (const item of buttons) item.setAttribute("aria-pressed", String(item === button));
      activePhase = phase;
      renderLabs(data.labs, activePhase);
    });
    return button;
  });
  get("lab-search").addEventListener("input", () => renderLabs(data.labs, activePhase));
  renderLabs(data.labs, activePhase);
  get("remaining").addEventListener("input", () => forecast(data.throughput));
  forecast(data.throughput);
} catch {
  get("lab-list").textContent = "Тізім жүктелмеді. Word файлдарын жоғарыдағы ZIP батырмасынан жүктеуге болады.";
}

try {
  const evidence = await read("evidence.json");
  get("book-count").textContent = evidence.books;
  get("check-count").textContent = evidence.checks.length;
  get("status-evidence").textContent = `Тексеру күні · ${evidence.date}. Сценарийлер уақытша SQLite дерекқорында орындалды.`;
  for (const check of evidence.checks) append(get("checks"), "li", check);
} catch {
  get("status-evidence").textContent = "Тексеру нәтижелерін жүктеу мүмкін болмады.";
}
