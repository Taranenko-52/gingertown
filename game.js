"use strict";

const TOTAL = 10;
const ANSWER_LABELS = ["А", "Б", "В", "Г"];
const MIN_ANSWERS = 2;
const LIMITS = { name: 70, question: 360, answer: 190, fragment: 75000 };
const DRAFT_KEY = "gingertown.draft.v1";
const QUIZZES_KEY = "gingertown.quizzes.v1";
const DEMO = {
  id: "gingertown-demo",
  owner: "GingerTown",
  questions: [
    ["В какое время года встречают Новый год в России?", "Зимой", "Летом", 0],
    ["Какой напиток обычно подают горячим?", "Лимонад со льдом", "Какао", 1],
    ["Чем обычно украшают пряничные домики?", "Сахарной глазурью", "Бумажным скотчем", 0],
    ["Какой праздник отмечают в ночь с 31 декабря на 1 января?", "Рождество", "Новый год", 1],
    ["Сколько лучей у классической снежинки?", "Шесть", "Восемь", 0],
    ["Кто тянет сани Санта-Клауса в сказках?", "Олени", "Медведи", 0],
    ["В каком месяце в России празднуют Рождество?", "В феврале", "В январе", 1],
    ["Что вырастает на крыше, когда талая вода замерзает?", "Сосулька", "Сугроб", 0],
    ["Что обычно кладут под новогоднюю ёлку?", "Школьные учебники", "Подарки", 1],
    ["Чем можно сделать нос снеговику?", "Морковкой", "Перчаткой", 0]
  ].map(([q, a, b, c]) => ({ q, a: [a, b], c }))
};

const app = document.querySelector("#app");
const back = document.querySelector("#back");
const scoreBadge = document.querySelector("#score");
const scoreValue = document.querySelector("#score-value");
let screen;
let quiz;
let session;
let draft;
let timer;
let draftIndex = 0;
let volatile = false;
let inMemoryQuizzes;

function readStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function cleanText(value, limit) {
  if (typeof value !== "string" || value.length > limit) return "";
  return value.trim();
}

function hasAnswerCount(answers) {
  return Array.isArray(answers) && answers.length >= MIN_ANSWERS && answers.length <= ANSWER_LABELS.length;
}

function cleanQuestion(value) {
  const answers = hasAnswerCount(value?.a) ? value.a.map(answer => cleanText(answer, LIMITS.answer)) : ["", ""];
  return {
    q: cleanText(value?.q, LIMITS.question),
    a: answers,
    c: Number.isInteger(value?.c) && value.c >= 0 && value.c < answers.length ? value.c : null
  };
}

function isComplete({ q, a, c }) {
  return Boolean(q && a.every(Boolean) && new Set(a).size === a.length && c !== null);
}

function validQuiz(value) {
  if (!value || !Array.isArray(value.questions) || value.questions.length !== TOTAL) return null;
  const id = cleanText(value.id, 80);
  const owner = cleanText(value.owner, LIMITS.name);
  if (value.questions.some(item => !hasAnswerCount(item?.a))) return null;
  const questions = value.questions.map(cleanQuestion);
  return id && owner && questions.every(isComplete) ? { id, owner, questions } : null;
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
}

function restoreDraft() {
  const value = readStorage(DRAFT_KEY, null);
  return {
    id: cleanText(value?.id, 80) || makeId(),
    owner: cleanText(value?.owner, LIMITS.name),
    questions: Array.from({ length: TOTAL }, (_, index) => cleanQuestion(value?.questions?.[index]))
  };
}

function storeDraft() {
  volatile = !writeStorage(DRAFT_KEY, draft);
}

function storedQuizzes() {
  const items = inMemoryQuizzes ?? readStorage(QUIZZES_KEY, []);
  return Array.isArray(items) ? items.map(validQuiz).filter(Boolean) : [];
}

function rememberQuiz(value) {
  const all = storedQuizzes();
  const ordered = [value, ...all.filter(item => item.id !== value.id)];
  inMemoryQuizzes = ordered;
  return writeStorage(QUIZZES_KEY, ordered);
}

function quizLink(value) {
  const url = new URL(location.href);
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join("");
  url.hash = "v1=" + btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return url.href;
}

function quizFromHash(hash) {
  if (hash.length > LIMITS.fragment) return null;
  try {
    if (hash.startsWith("#q=")) return validQuiz(JSON.parse(decodeURIComponent(hash.slice(3))));
    if (!hash.startsWith("#v1=")) return null;
    const binary = atob(hash.slice(4).replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return validQuiz(JSON.parse(json));
  } catch {
    return null;
  }
}

function setScreen(name, markup, { score = null, keepPosition = false } = {}) {
  clearTimeout(timer);
  screen = name;
  app.innerHTML = markup;
  back.hidden = name === "home";
  scoreBadge.hidden = score === null;
  if (score !== null) updateScore(score);
  if (!keepPosition) window.scrollTo(0, 0);
}

function updateScore(value) {
  scoreValue.textContent = value + " из " + TOTAL;
}

function get(selector) {
  return app.querySelector(selector);
}

function renderHouse(level, classes = "", fox = false) {
  const foxMarkup = fox ? '<img class="home-fox" alt="" width="141" height="166" src="assets/processed/fox.png">' : "";
  return '<div class="house-scene ' + classes + '"><img class="house" src="assets/processed/house-' + level +
    '.png" alt="Пряничный домик, уровень ' + level + ' из 10" width="340" height="400">' + foxMarkup + '</div>';
}

function focusHeading() {
  const heading = get("h1");
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function home(clearLink = true) {
  if (clearLink && location.hash) history.replaceState(null, "", location.href.split("#")[0]);
  quiz = null;
  session = null;
  setScreen("home", renderHouse(10, "", true) + `
    <div class="screen-body">
      <h1 class="intro home-blurb">Построй пряничный домик</h1>
      <div class="actions home-actions">
        <button class="cookie primary" type="button" id="create">Создать викторину</button>
        <button class="cookie" type="button" id="demo">Попробовать игру</button>
        <button class="cookie" type="button" id="mine">Мои викторины</button>
      </div>
    </div>`);
  get("#create").addEventListener("click", () => showBuilder(0));
  get("#demo").addEventListener("click", () => showInvite(DEMO));
  get("#mine").addEventListener("click", showQuizzes);
}

function showInvite(value, preview = false) {
  quiz = value;
  setScreen("invite", renderHouse(10) + `
    <div class="screen-body">
      <section class="frame">
        <h1>Приглашение в викторину</h1>
        <p class="intro" id="invited-by"></p>
        <img class="inline-fox" alt="" width="141" height="166" src="assets/processed/fox.png">
        <p>Ответь на 10 вопросов. Каждый правильный ответ добавит украшение твоему домику.</p>
        <form id="invite-form">
          <label class="field invite-name">
            <span class="field-label">Твоё имя</span>
            <input name="player" autocomplete="nickname" required placeholder="Введи имя" maxlength="70">
          </label>
          <p class="form-message" id="invite-message" role="status"></p>
          <div class="actions">
            <button class="cookie primary" type="submit">Начать игру</button>
          </div>
        </form>
      </section>
    </div>`);
  get("#invited-by").textContent = (preview ? "Предпросмотр приглашения. Автор: " : "Автор викторины: ") + value.owner;
  get("#invite-form").addEventListener("submit", event => {
    event.preventDefault();
    const player = cleanText(event.currentTarget.elements.player.value, LIMITS.name);
    if (!player) {
      message("#invite-message", "Введи своё имя.", true);
      return;
    }
    session = { player, avatar: "fox", index: 0, score: 0, locked: false };
    preloadHouses();
    showQuestion();
  });
}

function preloadHouses() {
  for (let level = 0; level <= TOTAL; level++) {
    const image = new Image();
    image.src = "assets/processed/house-" + level + ".png";
  }
}

function showQuestion() {
  const { index, score } = session;
  const question = quiz.questions[index];
  const extraAnswers = question.a.length > MIN_ANSWERS ? " has-extra-answers" : "";
  setScreen("play", renderHouse(score) + `
    <div class="play-content${extraAnswers}">
      <section class="frame question">
        <p class="question-count">Вопрос ${index + 1} из ${TOTAL}</p>
        <h1 id="question"></h1>
      </section>
      <div class="answers">
        ${question.a.map(() => '<button class="cookie answer" type="button"><span></span></button>').join("")}
      </div>
      <p class="reaction" role="status"></p>
    </div>`, { score });
  get("#question").textContent = question.q;
  const buttons = [...app.querySelectorAll(".answer")];
  buttons.forEach((button, choice) => {
    button.firstElementChild.textContent = question.a[choice];
    button.addEventListener("click", () => answer(choice, button, buttons));
  });
  focusHeading();
}

function answer(choice, button, buttons) {
  if (screen !== "play" || session.locked) return;
  const activeSession = session;
  const correct = quiz.questions[session.index].c === choice;
  session.locked = true;
  buttons.forEach(item => { item.disabled = true; });
  button.classList.add(correct ? "is-correct" : "is-wrong");
  get(".reaction").textContent = correct ? "Верно! Домик стал наряднее." : "В этот раз мимо. Идём дальше!";
  if (correct) {
    session.score++;
    updateScore(session.score);
    const house = get(".house");
    house.src = "assets/processed/house-" + session.score + ".png";
    house.alt = "Пряничный домик, уровень " + session.score + " из 10";
    house.classList.add("is-upgraded");
  }
  timer = setTimeout(() => {
    if (screen !== "play" || session !== activeSession) return;
    session.locked = false;
    session.index++;
    if (session.index === TOTAL) showResult();
    else showQuestion();
  }, 800);
}

function showResult() {
  const score = session.score;
  const sparks = score === TOTAL
    ? '<div class="snow-sparks" aria-hidden="true">' + Array.from({ length: 22 }, (_, i) =>
      '<i style="--x:' + (5 + i * 37 % 90) + '%;--delay:' + (i % 9) * 0.11 + 's"></i>').join("") + '</div>'
    : "";
  setScreen("result", renderHouse(score) + sparks + `
    <div class="screen-body">
      <section class="frame">
        <h1>Домик готов!</h1>
        <div class="result-layout">
          <img src="assets/processed/fox.png" alt="" width="141" height="166">
          <div class="result-summary">
            <p class="result-player" id="result-player"></p>
            <p class="big-score" id="result-score"></p>
            <p id="result-owner"></p>
          </div>
        </div>
        <p class="intro" id="result-note"></p>
        <div class="actions">
          <button class="cookie primary" type="button" id="share-result">Поделиться результатом</button>
          <button class="cookie" type="button" id="create">Создать свою викторину</button>
          <button class="button-lite" type="button" id="home">Главное меню</button>
        </div>
        <p class="form-message" id="result-message" role="status"></p>
        <label class="field copy-box" id="result-copy-box" hidden>
          <span>Текст результата</span><textarea readonly rows="3" id="result-copy"></textarea>
        </label>
      </section>
    </div>`);
  get("#result-player").textContent = session.player;
  get("#result-score").textContent = score + " из " + TOTAL;
  get("#result-owner").textContent = "Автор: " + quiz.owner;
  get("#result-note").textContent = score === TOTAL ? "Все украшения на месте. С праздником!" :
    score === 0 ? "Даже первый домик хорош. Спасибо, что сыграл!" : "У тебя получился свой праздничный домик!";
  get("#share-result").addEventListener("click", shareResult);
  get("#create").addEventListener("click", () => showBuilder(0));
  get("#home").addEventListener("click", () => home());
  focusHeading();
}

async function copyText(input) {
  try {
    await navigator.clipboard.writeText(input.value);
    return true;
  } catch {
    input.focus();
    input.select();
    try { return document.execCommand("copy"); } catch { return false; }
  }
}

async function shareResult() {
  const text = session.player + " — " + session.score + " из " + TOTAL + " в викторине «GingerTown» от " + quiz.owner + "!";
  if (navigator.share) {
    try {
      await navigator.share({ title: "Мой домик в GingerTown", text });
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }
  if (screen !== "result") return;
  const box = get("#result-copy-box");
  const input = get("#result-copy");
  box.hidden = false;
  input.value = text;
  const copied = await copyText(input);
  if (screen !== "result") return;
  box.hidden = copied;
  message("#result-message", copied ? "Результат скопирован." : "Скопируй текст из поля.");
}

function message(selector, text, error = false) {
  const element = get(selector);
  element.textContent = text;
  element.classList.toggle("error", error);
}

function clearInviteLink() {
  if (location.hash) history.replaceState(null, "", location.href.split("#")[0]);
}

function showBuilder(index, invalid = "", preserveFocus = false) {
  clearInviteLink();
  draftIndex = index;
  const current = draft.questions[index];
  setScreen("builder", renderHouse(7, "compact-house") + `
    <div class="screen-body builder">
      <section class="frame">
        <h1>Конструктор викторины</h1>
        <form id="builder" novalidate>
          <label class="field"><span class="field-label">Имя автора</span>
            <input name="owner" autocomplete="nickname" placeholder="Имя, которое увидят друзья" maxlength="70">
          </label>
          <div class="question-nav">
            <button class="button-lite" type="button" id="previous-question" aria-label="Предыдущий вопрос">←</button>
            <output id="builder-position">Вопрос ${index + 1} из ${TOTAL}</output>
            <button class="button-lite" type="button" id="next-question" aria-label="Следующий вопрос">→</button>
          </div>
          <nav class="question-index" aria-label="Перейти к вопросу">
            ${Array.from({ length: TOTAL }, (_, i) => '<button type="button" class="button-lite" aria-label="Вопрос ' +
              (i + 1) + '" data-index="' + i + '"' + (i === index ? ' aria-current="step"' : '') + '>' + (i + 1) + '</button>').join("")}
          </nav>
          <div class="progress">
            <progress aria-label="Заполнено вопросов" max="${TOTAL}"></progress><span id="progress-fill"></span>
          </div>
          <label class="field"><span class="field-label">Текст вопроса</span>
            <textarea name="question" rows="2" maxlength="360" placeholder="Напиши свой вопрос"></textarea>
          </label>
          <fieldset>
            <legend>Варианты ответа</legend>
            ${current.a.map((_, i) => {
              const label = ANSWER_LABELS[i];
              return `
              <div class="answer-field">
                <div class="answer-field-header">
                  <label class="answer-label" for="builder-answer-${i}">Ответ ${label}</label>
                  ${current.a.length > MIN_ANSWERS ? `<button class="remove-answer" type="button" data-remove-answer="${i}" aria-label="Удалить ответ ${label}">Удалить</button>` : ""}
                </div>
                <textarea id="builder-answer-${i}" name="answer${i}" rows="1" maxlength="190"></textarea>
                <label class="radio-label"><input type="radio" name="correct" value="${i}">Ответ ${label} правильный</label>
              </div>`;
            }).join("")}
            ${current.a.length < ANSWER_LABELS.length ? '<button class="button-lite add-answer" type="button" id="add-answer">+ Добавить ответ</button>' : ""}
          </fieldset>
          <p class="form-message" id="builder-message" role="status"></p>
          <div class="actions">
            <button class="cookie primary" type="submit">Сохранить и получить ссылку</button>
          </div>
        </form>
      </section>
    </div>`, { keepPosition: preserveFocus });

  const form = get("#builder");
  form.elements.owner.value = draft.owner;
  form.elements.question.value = current.q;
  current.a.forEach((value, choice) => { form.elements["answer" + choice].value = value; });
  if (current.c !== null) form.elements.correct.value = String(current.c);
  get("#add-answer")?.addEventListener("click", () => changeAnswerCount(form));
  form.querySelectorAll("[data-remove-answer]").forEach(button => button.addEventListener("click",
    () => changeAnswerCount(form, Number(button.dataset.removeAnswer))));
  get("#previous-question").disabled = index === 0;
  get("#next-question").disabled = index === TOTAL - 1;
  get("#previous-question").addEventListener("click", () => moveBuilder(index - 1, "previous-question"));
  get("#next-question").addEventListener("click", () => moveBuilder(index + 1, "next-question"));
  app.querySelectorAll("[data-index]").forEach(button => button.addEventListener("click", () =>
    moveBuilder(Number(button.dataset.index), null)));
  form.addEventListener("input", () => {
    saveForm(form);
    refreshProgress();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    saveForm(form);
    publishQuiz();
  });
  refreshProgress();
  if (invalid) {
    message("#builder-message", invalid, true);
    if (!draft.owner.trim()) form.elements.owner.focus();
    else if (!current.q.trim()) form.elements.question.focus();
    else {
      const trimmed = current.a.map(value => value.trim());
      const firstInvalid = trimmed.findIndex((value, choice) => !value || trimmed.indexOf(value) !== choice);
      if (firstInvalid !== -1) form.elements["answer" + firstInvalid].focus();
      else form.querySelector('input[name="correct"]').focus();
    }
  }
}

function saveForm(form) {
  draft.owner = form.elements.owner.value;
  draft.questions[draftIndex] = {
    q: form.elements.question.value,
    a: draft.questions[draftIndex].a.map((_, choice) => form.elements["answer" + choice].value),
    c: form.elements.correct.value === "" ? null : Number(form.elements.correct.value)
  };
  storeDraft();
}

function changeAnswerCount(form, removed = null) {
  saveForm(form);
  const question = draft.questions[draftIndex];
  let focusChoice = question.a.length;
  if (removed === null) {
    question.a.push("");
  } else {
    question.a.splice(removed, 1);
    if (question.c === removed) question.c = null;
    else if (question.c !== null && question.c > removed) question.c--;
    focusChoice = Math.min(removed, question.a.length - 1);
  }
  storeDraft();
  showBuilder(draftIndex, "", true);
  get("#builder-answer-" + focusChoice).focus();
}

function refreshProgress() {
  const done = draft.questions.map(item => isComplete(cleanQuestion(item)));
  const count = done.filter(Boolean).length;
  get("progress").value = count;
  get("#progress-fill").textContent = count + " из " + TOTAL + " заполнено";
  app.querySelectorAll("[data-index]").forEach((button, i) => {
    button.classList.toggle("is-done", done[i]);
    button.setAttribute("aria-label", "Вопрос " + (i + 1) + (done[i] ? ", заполнен" : ""));
  });
  message("#builder-message", volatile ? "Черновик доступен до закрытия этой вкладки." : "Черновик сохраняется в этом браузере.");
}

function moveBuilder(index, focusId) {
  saveForm(get("#builder"));
  showBuilder(index, "", true);
  const focus = (focusId && get("#" + focusId + ":not(:disabled)")) || get("[aria-current]");
  focus.focus({ preventScroll: true });
}

function publishQuiz() {
  if (!cleanText(draft.owner, LIMITS.name)) {
    showBuilder(draftIndex, "Укажи имя автора.", true);
    return;
  }
  const incomplete = draft.questions.findIndex(item => !isComplete(cleanQuestion(item)));
  if (incomplete !== -1) {
    showBuilder(incomplete, "Заполни вопрос и все варианты ответа, убери повторы и отметь правильный.", true);
    return;
  }
  const finished = validQuiz(draft);
  const saved = rememberQuiz(finished);
  draft = { id: makeId(), owner: "", questions: Array.from({ length: TOTAL }, () => cleanQuestion(null)) };
  storeDraft();
  showShare(finished, saved);
}

function showShare(value, saved = true) {
  setScreen("share", renderHouse(10, "compact-house") + `
    <div class="screen-body share-panel">
      <section class="frame">
        <h1>Викторина готова!</h1>
        <p class="intro">Пригласи друзей построить свои домики.</p>
        <label class="field copy-box">
          <span class="field-label">Ссылка на приглашение</span>
          <input type="url" readonly id="quiz-link">
        </label>
        <div class="actions">
          <button class="cookie primary" type="button" id="copy-link">Скопировать ссылку</button>
          <button class="cookie" type="button" id="preview">Предпросмотр приглашения</button>
          <button class="button-lite" type="button" id="mine">Мои викторины</button>
        </div>
        <p class="form-message" id="copy-message" role="status"></p>
      </section>
    </div>`);
  const input = get("#quiz-link");
  input.value = quizLink(value);
  if (!saved) message("#copy-message", "Браузер не сохранил викторину. Сохрани ссылку отдельно.");
  else if (location.protocol !== "https:") message("#copy-message", "Эта ссылка для локальной проверки. Для друзей открой сайт по его HTTPS-адресу.");
  get("#copy-link").addEventListener("click", async () => {
    const copied = await copyText(input);
    if (screen === "share") message("#copy-message", copied ? "Ссылка скопирована." : "Скопируй выделенную ссылку.");
  });
  get("#preview").addEventListener("click", () => showInvite(value, true));
  get("#mine").addEventListener("click", showQuizzes);
  focusHeading();
}

function showQuizzes() {
  const items = storedQuizzes();
  setScreen("my-quizzes", renderHouse(6, "compact-house") + `
    <div class="screen-body my-quizzes">
      <section class="frame">
        <h1>Мои викторины</h1>
        <p class="intro">${items.length ? "Готовые викторины из этого браузера." : "В этом браузере пока нет готовых викторин."}</p>
        <ul></ul>
        <button class="cookie primary" type="button" id="create">Создать викторину</button>
      </section>
    </div>`);
  const list = get("ul");
  for (const item of items) {
    const row = document.createElement("li");
    row.innerHTML = `<h2></h2><p></p><div class="actions">
      <button class="button-lite" type="button">Приглашение</button>
      <button class="button-lite" type="button">Редактировать</button></div>`;
    row.querySelector("h2").textContent = item.owner;
    row.querySelector("p").textContent = item.questions[0].q;
    const [share, edit] = row.querySelectorAll("button");
    share.addEventListener("click", () => showShare(item));
    edit.addEventListener("click", () => {
      const hasOtherDraft = draft.id !== item.id && (draft.owner.trim() || draft.questions.some(
        question => question.q.trim() || question.a.some(text => text.trim()) || question.c !== null));
      if (hasOtherDraft && !window.confirm("Заменить текущий черновик копией этой викторины?")) return;
      draft = structuredClone(item);
      storeDraft();
      showBuilder(0);
    });
    list.append(row);
  }
  get("#create").addEventListener("click", () => showBuilder(0));
}

function openRoute() {
  const hash = location.hash;
  if (!hash) {
    home(false);
    return;
  }
  const incoming = quizFromHash(hash);
  if (incoming) {
    showInvite(incoming);
    return;
  }
  setScreen("invalid", renderHouse(0) + `
    <div class="screen-body">
      <section class="frame">
        <h1>Ссылка не открылась</h1>
        <p class="intro">Попроси автора прислать приглашение ещё раз.</p>
        <button class="cookie" type="button" id="home">Главное меню</button>
      </section>
    </div>`);
  get("#home").addEventListener("click", () => home());
}

draft = restoreDraft();
back.addEventListener("click", () => { home(); focusHeading(); });
window.addEventListener("hashchange", openRoute);
openRoute();
