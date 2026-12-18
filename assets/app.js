document.addEventListener("DOMContentLoaded", () => {
  const $ = selector => document.querySelector(selector);
  const escape = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  const catalog = $("#units");
  if (!window.SOC_DATA) {
    catalog.textContent = "책 목록을 불러오지 못했습니다. 페이지를 새로고침해 주세요.";
    return;
  }

  const { meta, subjects, standards, books } = window.SOC_DATA;
  const byId = new Map(books.map(book => [book.id, book]));
  // 중단원 표시용 번호(Ⅱ-1)를 미리 붙여 둡니다.
  for (const subject of subjects) {
    for (const unit of subject.units) unit.subs.forEach((sub, index) => { sub.label = `${unit.numeral}-${index + 1}`; });
  }
  const SCHOOLS = [{ id: "mid", name: "중학교" }, { id: "high", name: "고등학교" }];
  const VIEWS = [{ id: "units", name: "과목별" }, { id: "books", name: "도서별" }];
  const schoolOf = item => item.school === "중학교" ? "mid" : "high";
  const subjectsOf = schoolId => subjects.filter(item => schoolOf(item) === schoolId);
  const subjectById = new Map(subjects.map(item => [item.id, item]));
  // 책마다 실린 과목·단원 위치를 미리 모아 둡니다(도서별 보기의 단원 칩).
  const placesById = new Map();
  subjects.forEach(item => item.units.forEach((unit, unitIndex) => unit.subs.forEach((sub, subIndex) => {
    for (const id of new Set(sub.books)) {
      if (!placesById.has(id)) placesById.set(id, []);
      placesById.get(id).push({ subject: item, sub, unitIndex, subIndex });
    }
  })));
  const params = new URLSearchParams(location.search);
  const requested = subjects.find(item => item.id === params.get("s"));
  let school = requested ? schoolOf(requested) : (SCHOOLS.some(item => item.id === params.get("school")) ? params.get("school") : "high");
  let view = params.get("view") === "books" ? "books" : "units";
  let subject = requested || subjectsOf(school)[0];
  let units = subject.units;
  let locations = new Map();
  let cards = [];

  let rows = [];
  let panels = new Map();
  const unitNav = $("#unit-nav");
  const toc = $("#toc");
  const filters = $("#filters");
  const queryInput = $("#query");
  const dialog = $("#purchase-dialog");
  const dialogBody = $("#purchase-body");
  const closeButton = $("#close-dialog");
  const number = new Intl.NumberFormat("ko-KR");
  const subLabel = sub => sub.label;
  const escapeWorksheetPath = path => escape(path);
  const normalize = value => value.normalize("NFC").toLocaleLowerCase("ko-KR").replace(/\s+/g, "");
  let purchaseTrigger;
  let copyText;
  let latestCopy;

  function badge(label, accent = false) {
    return `<span class="badge${accent ? " badge-accent" : ""}">${escape(label)}</span>`;
  }

  function rowMarkup(book, sub, key) {
    const isPrimary = book.primary === sub.code;
    const otherSubs = locations.get(book.id).filter(place => place !== sub).map(subLabel);
    return `<li class="book" id="row-${key}">
      <div class="book-line">
        <figure class="cover" aria-hidden="true">
          <span class="cover-fallback">${escape(book.title)}</span>
          ${book.cover ? `<img src="${escape(book.cover)}" loading="lazy" width="56" height="84" alt="" referrerpolicy="no-referrer">` : ""}
        </figure>
        <div>
          <div class="badges">
            ${badge(book.level, true)}
            ${badge(isPrimary ? "주 성취기준" : "관련 성취기준", isPrimary)}
            ${otherSubs.length ? badge(`${otherSubs.join(", ")}에도 수록`) : ""}
          </div>
          <h5 class="book-title" id="title-${key}">${escape(book.title)}</h5>
          <p class="book-meta">${[book.author, book.publisher, book.year].map(escape).join(" · ")}</p>
        </div>
        <button class="action detail-btn" type="button" aria-expanded="false" aria-controls="panel-${key}"
          aria-labelledby="toggle-${key} title-${key}"><span id="toggle-${key}">자세히 보기</span></button>
      </div>
      <div class="panel" id="panel-${key}" hidden></div>
    </li>`;
  }

  function stateUrl() {
    return view === "units" ? `?school=${school}&s=${subject.id}#list` : `?school=${school}&view=books#list`;
  }

  function renderSwitches() {
    $("#schools").innerHTML = SCHOOLS.map(item => `<a href="?school=${item.id}${view === "books" ? "&view=books" : ""}#list" data-school="${item.id}"${item.id === school ? ' aria-current="page"' : ""}>${escape(item.name)}</a>`).join("");
    $("#views").innerHTML = VIEWS.map(item => `<button type="button" data-view="${item.id}" aria-pressed="${item.id === view}">${escape(item.name)} 보기</button>`).join("");
  }

  function render() {
    renderSwitches();
    const books = view === "books";
    $("#subjects").hidden = books;
    unitNav.hidden = books;
    catalog.hidden = books;
    $("#book-grid").hidden = !books;
    $("#subject-filter").hidden = !books;
    $("#sort").hidden = !books;
    $(".catalog-layout").classList.toggle("is-books", books);
    $("#list-title").textContent = books ? "도서별 책 목록" : "단원별 책 목록";
    $("#list-note").textContent = books
      ? "책마다 연계된 과목과 단원을 함께 보여 줍니다. 단원을 누르면 과목별 보기의 해당 단원으로 이동합니다."
      : "성취기준을 살펴보고 수업에서 함께 읽을 책을 골라 보세요.";
    if (books) buildBooks(); else buildCatalog();
    applyFilter();
  }

  function changeState(next) {
    if (next.school && next.school !== school) {
      school = next.school;
      subject = subjectsOf(school)[0];
      units = subject.units;
    }
    if (next.view) view = next.view;
    if (next.subject) {
      subject = next.subject;
      units = subject.units;
      school = schoolOf(subject);
    }
    history.replaceState(null, "", stateUrl());
    filters.reset();
    render();
  }

  function renderSubjects() {
    $("#subjects").innerHTML = subjectsOf(school).map(item => item === subject
      ? `<a href="?s=${item.id}#list" data-subject="${item.id}" aria-current="page">${escape(item.name)}
          <svg viewBox="0 0 110 12" preserveAspectRatio="none" aria-hidden="true"><path class="pen-stroke" d="M2 8Q49 1 108 6"/></svg></a>`
      : `<a href="?s=${item.id}#list" data-subject="${item.id}">${escape(item.name)}</a>`).join("");
    $("#catalog-eyebrow").textContent = `${subject.name} · ${subject.scope}`;
  }

  function selectSubject(id) {
    const next = subjects.find(item => item.id === id);
    if (!next || next === subject) return;
    changeState({ subject: next });
  }

  function placeLabel(place) {
    return `${place.subject.name} ${place.sub.label} ${place.sub.name}`;
  }

  function cardMarkup(book, key) {
    // 주 성취기준 단원을 맨 앞에 둡니다.
    const places = [...(placesById.get(book.id) || [])].sort((a, b) => (b.sub.code === book.primary) - (a.sub.code === book.primary));
    const own = subjectById.get(book.subject);
    return `<li class="book book-card" id="row-${key}">
      <div class="book-line">
        <figure class="cover" aria-hidden="true">
          <span class="cover-fallback">${escape(book.title)}</span>
          ${book.cover ? `<img src="${escape(book.cover)}" loading="lazy" width="56" height="84" alt="" referrerpolicy="no-referrer">` : ""}
        </figure>
        <div>
          <div class="badges">${badge(book.level, true)}${badge(own.name)}</div>
          <h5 class="book-title" id="title-${key}">${escape(book.title)}</h5>
          <p class="book-meta">${[book.author, book.publisher, book.year].map(escape).join(" · ")}</p>
          <ul class="places" role="list" aria-label="연계 과목과 단원">${places.map(place => `<li><a class="place${place.sub.code === book.primary ? " is-primary" : ""}" href="?school=${school}&s=${place.subject.id}#unit-${place.unitIndex}-${place.subIndex}"
            data-goto="${place.subject.id}|${place.unitIndex}|${place.subIndex}"${place.sub.code === book.primary ? ' title="주 성취기준 단원"' : ""}>${escape(placeLabel(place))}</a></li>`).join("")}</ul>
        </div>
        <button class="action detail-btn" type="button" aria-expanded="false" aria-controls="panel-${key}"
          aria-labelledby="toggle-${key} title-${key}"><span id="toggle-${key}">자세히 보기</span></button>
      </div>
      <div class="panel" id="panel-${key}" hidden></div>
    </li>`;
  }

  function buildBooks() {
    const own = subjectsOf(school);
    const select = $("#subject-filter");
    select.innerHTML = `<option value="">전체 과목</option>` + own.map(item => `<option value="${item.id}">${escape(item.name)}</option>`).join("");
    panels = new Map();
    const ids = new Set(own.map(item => item.id));
    cards = books.filter(book => ids.has(book.subject)).map((book, index) => {
      const key = `b-${index}`;
      const places = placesById.get(book.id) || [];
      const primary = places.find(place => place.sub.code === book.primary) || places[0];
      panels.set(`panel-${key}`, { book, sub: primary?.sub, subject: subjectById.get(book.subject) });
      return { key, book, places: places.length, terms: [book.title, book.author].map(normalize) };
    });
    sortCards();
  }

  const collator = new Intl.Collator("ko-KR");
  function sortCards() {
    const by = $("#sort").value;
    cards.sort((a, b) => by === "year" ? (Number(b.book.year) || 0) - (Number(a.book.year) || 0) || collator.compare(a.book.title, b.book.title)
      : by === "places" ? b.places - a.places || collator.compare(a.book.title, b.book.title)
      : collator.compare(a.book.title, b.book.title));
    $("#book-grid").innerHTML = cards.map(card => cardMarkup(card.book, card.key)).join("");
    for (const card of cards) card.element = document.getElementById(`row-${card.key}`);
  }

  function filterBooks() {
    const query = normalize(queryInput.value);
    const level = $("#level").value;
    const only = $("#subject-filter").value;
    let shown = 0;
    for (const { element, book, terms } of cards) {
      const match = (!level || book.level.startsWith(level)) && (!only || book.subject === only) && terms.some(term => term.includes(query));
      element.hidden = !match;
      if (match) shown++;
    }
    const name = SCHOOLS.find(item => item.id === school).name;
    $("#catalog-eyebrow").textContent = `${name} · 전체 도서`;
    $("#result-count").textContent = `도서 ${shown}권`;
    $("#empty").hidden = shown > 0;
  }

  function applyFilter() {
    if (view === "books") filterBooks(); else filter();
  }

  function goTo(target) {
    const [subjectId, unitIndex, subIndex] = target.split("|");
    changeState({ view: "units", subject: subjectById.get(subjectId) });
    const section = document.getElementById(`unit-${unitIndex}-${subIndex}`);
    section?.scrollIntoView({ block: "start" });
    section?.focus({ preventScroll: true });
  }

  function buildCatalog() {
    renderSubjects();
    rows = [];
    panels = new Map();
    locations = new Map();
    for (const unit of units) {
      for (const sub of unit.subs) {
        for (const id of new Set(sub.books)) {
          if (!locations.has(id)) locations.set(id, []);
          locations.get(id).push(sub);
        }
      }
    }
    const nav = [];
    catalog.innerHTML = units.map((unit, unitIndex) => {
      const unitKey = `unit-${unitIndex}`;
      const numeral = unit.numeral;
      const unitTitle = unit.name;
      const subLinks = [];
      const subs = unit.subs.map((sub, subIndex) => {
        const subKey = `${unitKey}-${subIndex}`;
        subLinks.push(`<li><a class="sub-link" href="#${subKey}">${subIndex + 1}. ${escape(sub.name)}</a></li>`);
        const bookRows = sub.books.map((id, bookIndex) => {
          const key = `${unitIndex}-${subIndex}-${bookIndex}`;
          const book = byId.get(id);
          panels.set(`panel-${key}`, { book, sub, subject });
          rows.push({ key, book, unitKey, subKey, terms: [book.title, book.author].map(normalize) });
          return rowMarkup(book, sub, key);
        }).join("");
        return `<section class="subunit" id="${subKey}" aria-labelledby="${subKey}-title" tabindex="-1">
          <h4 id="${subKey}-title">${subIndex + 1}. ${escape(sub.name)}</h4>
          <p class="standard"><strong>${escape(sub.code)}</strong> ${escape(sub.standard || standards[sub.code])}</p>
          ${bookRows ? `<ul class="books" role="list">${bookRows}</ul>` : '<p class="pending">이 중단원의 추천 도서는 준비 중입니다.</p>'}
        </section>`;
      }).join("");
      nav.push(`<li>
        <div class="toc-unit">
          <a class="unit-link" href="#${unitKey}"><span>${escape(numeral)}</span> ${escape(unitTitle)}</a>
          <button class="toc-toggle" type="button" aria-expanded="false" aria-controls="toc-${unitKey}"
            aria-label="${escape(numeral)} ${escape(unitTitle)} 하위 단원 펼치기"><i aria-hidden="true"></i></button>
        </div>
        <ul class="toc-subs collapsed" id="toc-${unitKey}">${subLinks.join("")}</ul>
      </li>`);
      return `<section class="unit" id="${unitKey}" aria-labelledby="${unitKey}-title" tabindex="-1">
        <h3 class="unit-title" id="${unitKey}-title"><span>${escape(numeral)}</span>${escape(unitTitle)}</h3>
        ${subs}
      </section>`;
    }).join("");
    toc.innerHTML = nav.join("");
    for (const row of rows) row.element = document.getElementById(`row-${row.key}`);
  }

  function filter() {
    const query = normalize(queryInput.value);
    const level = $("#level").value;
    const found = new Set();
    const visibleGroups = new Set();
    let placements = 0;
    for (const { element, book, unitKey, subKey, terms } of rows) {
      const match = (!level || book.level.startsWith(level)) && terms.some(term => term.includes(query));
      element.hidden = !match;
      if (match) {
        found.add(book.id);
        visibleGroups.add(unitKey);
        visibleGroups.add(subKey);
        placements++;
      }
    }
    const filtering = Boolean(query || level);
    for (const group of catalog.querySelectorAll(".unit, .subunit")) group.hidden = filtering ? !visibleGroups.has(group.id) : false;
    for (const link of toc.querySelectorAll("a")) link.closest("li").hidden = filtering && !visibleGroups.has(link.hash.slice(1));
    unitNav.hidden = placements === 0;
    $("#result-count").textContent = `도서 ${found.size}권 · 단원별 수록 ${placements}건`;
    $("#empty").hidden = placements > 0;
    updateNav();
  }

  function updateNav() {
    if (view === "books") return;
    const visibleUnits = catalog.querySelectorAll(".unit:not([hidden])");
    let current = visibleUnits[0];
    for (const unit of visibleUnits) {
      if (unit.getBoundingClientRect().top > 100) break;
      current = unit;
    }
    const activeLink = toc.querySelector('[aria-current="location"]');
    const currentLink = current ? toc.querySelector(`[href="#${current.id}"]`) : null;
    if (activeLink === currentLink) return;
    activeLink?.removeAttribute("aria-current");
    currentLink?.setAttribute("aria-current", "location");
  }

  function details(book, subject) {
    const career = Object.entries(book.career || {}).filter(([, value]) => value)
      .map(([key, value]) => `<dt>${escape(key)}</dt><dd>${escape(value)}</dd>`).join("");
    const linked = book.codes.map(code => `<li><strong>${escape(code)}</strong>
      ${code === book.primary ? badge("주 성취기준", true) : ""}
      <p>${escape(standards[code] || "")}</p></li>`).join("");
    const worksheet = book.worksheet;
    return `<div class="detail-grid">
      <div><h6>책 소개</h6><p>${escape(book.intro)}</p>${book.fun ? `<p>${escape(book.fun)}</p>` : ""}</div>
      <div><h6>탐구 질문</h6><p class="question">${escape(book.question)}</p></div>
      ${career ? `<div><h6>${escape(subject.careerLabel)}</h6><dl class="info-list">${career}</dl></div>` : ""}
      <div><h6>연계 성취기준</h6><ul class="standards">${linked}</ul></div>
    </div>
    ${worksheet ? `<p class="worksheet-name">${escape(worksheet.label)}</p>` :
      '<p class="pending">이 책의 교과연계 독서 활동지는 준비 중입니다. <button class="text-link" type="button" data-open-worksheets aria-haspopup="dialog">학기용 독서 활동지</button>는 어떤 책에나 쓸 수 있어요.</p>'}
    <div class="actions">
      ${worksheet ? `<a class="action" href="${escapeWorksheetPath(worksheet.view)}" target="_blank" rel="noopener" aria-label="활동지 보기 (새 탭)">활동지 보기 <span aria-hidden="true">↗</span></a>
        <a class="action" href="${escapeWorksheetPath(worksheet.download)}" download>활동지 내려받기</a>` : ""}
      <button class="action primary" type="button" data-purchase aria-haspopup="dialog">도서관 구매 신청 정보</button>
    </div>`;
  }

  function toggle(button) {
    const panel = document.getElementById(button.getAttribute("aria-controls"));
    const open = panel.hidden;
    if (open && !panel.hasChildNodes()) {
      const entry = panels.get(panel.id);
      panel.innerHTML = details(entry.book, entry.subject || subject);
    }
    panel.hidden = !open;
    button.closest(".book-card")?.classList.toggle("is-open", open);
    button.setAttribute("aria-expanded", String(open));
    button.firstElementChild.textContent = open ? "접기" : "자세히 보기";
    updateNav();
  }

  function purchaseReason(heading, text, key, label) {
    return `<div class="purchase-reason">
      <h4>${heading}</h4>
      <p>${escape(text)}</p>
      <div class="actions"><button class="action" type="button" data-copy="${key}">${label}</button></div>
      <p class="copy-status" role="status"></p>
    </div>`;
  }

  function purchase(book, sub, subject) {
    const subName = sub.name.replace(/^\d+\.\s*/, "");
    const { high, short } = book.purchase || {};
    const hasReasons = Boolean(high || short);
    const info = [
      ["서명", book.title], ["저자", book.author], ["출판사", book.publisher],
      ["발행일", book.pubDate], ["ISBN", book.isbn], ["가격", book.price ? `${number.format(book.price)}원` : "확인 필요"],
      ["활용 교과·단원", `${subject.name} · ${subLabel(sub)} ${subName}`]
    ];
    const lines = [...info, ["가격 기준", meta.priceNote]];
    if (high) lines.push(["추천 사유", high]);
    copyText = { high, short, all: lines.map(pair => pair.join("\t")).join("\n") };
    return `<section aria-labelledby="purchase-info-title">
      <h3 id="purchase-info-title">서지 정보</h3>
      <dl class="info-list purchase">${info.map(([key, value]) =>
        `<dt>${escape(key)}</dt><dd>${escape(value)}${key === "가격" ? `<small>${escape(meta.priceNote)}</small>` : ""}</dd>`).join("")}</dl>
      ${book.note ? `<p class="purchase-note">${escape(book.note)}</p>` : ""}
    </section>
    ${hasReasons ? `<section aria-labelledby="purchase-reasons-title">
      <h3 id="purchase-reasons-title">추천 사유</h3>
      ${high ? purchaseReason(escape(subject.purchaseHeading), high, "high", `${subject.school}용 복사`) : ""}
      ${short ? purchaseReason("간단 신청란용", short, "short", "간단 신청란용 복사") : ""}
      <p class="purchase-note">선생님께서 내용을 확인하신 뒤 학교의 구입 신청 양식에 맞게 고쳐 쓰실 수 있습니다.</p>
    </section>` : ""}
    <div class="purchase-actions">
      <div class="actions">
        <button class="action primary" type="button" data-copy="all">${high ? "서지 정보 + 추천 사유 전체 복사" : "서지 정보 복사"}</button>
        ${book.kyobo ? `<a class="action" href="${escape(book.kyobo)}" target="_blank" rel="noopener noreferrer" aria-label="교보문고에서 보기 (새 탭)">교보문고에서 보기 <span aria-hidden="true">↗</span></a>` : ""}
      </div>
      <p class="copy-status" role="status"></p>
    </div>
    <section class="purchase-process" aria-labelledby="purchase-steps-title">
      <h3 id="purchase-steps-title">구입 신청 절차</h3>
      <ol class="purchase-steps">
        <li><h4>소장 여부 확인</h4><p>학교도서관 자료 검색에서 이 책의 소장 여부를 먼저 확인합니다.</p></li>
        <li><h4>희망도서·교과 연계 도서로 신청</h4><p>학교의 희망도서 또는 교과 연계 도서 신청 기간에 신청서를 냅니다.${hasReasons ? " 위 추천 사유를 학교 양식에 맞게 고쳐 쓰실 수 있습니다." : ""}</p></li>
        <li><h4>사서 선생님께 서지 정보 전달</h4><p>위 서지 정보를 함께 전해 주시면 구입 검토에 필요한 정보를 한 번에 확인하실 수 있습니다.</p></li>
        <li><h4>비치 후 수업 활용</h4><p>책이 비치되면 교과연계 독서 활동지나 학기용 독서 활동지로 수업을 운영합니다.</p></li>
      </ol>
      <p class="purchase-note">구입은 학교별 자료 선정 기준과 학교도서관운영위원회 심의 등 학교의 절차에 따라 결정됩니다.</p>
    </section>`;
  }

  function showModal(button, book, sub, owner) {
    purchaseTrigger = button;
    dialogBody.innerHTML = purchase(book, sub, owner);
    dialog.showModal();
    dialogBody.scrollTop = 0;
  }

  async function copyInfo(button) {
    const status = button.parentElement.nextElementSibling;
    const text = copyText[button.dataset.copy];
    const request = Symbol();
    latestCopy = request;
    dialogBody.querySelector("textarea")?.remove();
    for (const message of dialogBody.querySelectorAll(".copy-status")) message.textContent = "";
    try {
      await navigator.clipboard.writeText(text);
      if (latestCopy === request && dialog.open && status.isConnected) status.textContent = "복사했습니다.";
    } catch {
      if (latestCopy !== request || !dialog.open || !status.isConnected) return;
      const field = document.createElement("textarea");
      field.setAttribute("aria-label", "복사할 내용");
      field.readOnly = true;
      field.value = text;
      status.before(field);
      field.focus();
      field.select();
      let copied = false;
      try {
        copied = document.execCommand("copy");
      } catch {
        // 복사 명령을 쓸 수 없으면 선택한 텍스트를 그대로 둡니다.
      }
      if (copied) {
        field.remove();
        button.focus();
      }
      status.textContent = copied ? "복사했습니다." : "선택한 내용을 직접 복사해 주세요.";
    }
  }

  $("#subjects").addEventListener("click", event => {
    const link = event.target.closest("[data-subject]");
    if (!link) return;
    event.preventDefault();
    selectSubject(link.dataset.subject);
    $("#subjects").querySelector("[aria-current]")?.focus();
  });
  $("#schools").addEventListener("click", event => {
    const link = event.target.closest("[data-school]");
    if (!link) return;
    event.preventDefault();
    if (link.dataset.school !== school) changeState({ school: link.dataset.school });
    $("#schools").querySelector("[aria-current]")?.focus();
  });
  $("#views").addEventListener("click", event => {
    const button = event.target.closest("[data-view]");
    if (!button || button.dataset.view === view) return;
    changeState({ view: button.dataset.view });
    $("#views").querySelector('[aria-pressed="true"]')?.focus();
  });
  for (const list of [catalog, $("#book-grid")]) {
    list.addEventListener("error", event => {
      if (event.target instanceof HTMLImageElement && event.target.closest(".cover")) event.target.remove();
    }, true);
    list.addEventListener("click", event => {
      const place = event.target.closest("[data-goto]");
      if (place) {
        event.preventDefault();
        goTo(place.dataset.goto);
        return;
      }
      const button = event.target.closest("button");
      if (button?.matches(".detail-btn")) toggle(button);
      if (button?.hasAttribute("data-purchase")) {
        const { book, sub, subject: owner } = panels.get(button.closest(".panel").id);
        showModal(button, book, sub, owner || subject);
      }
    });
  }
  dialogBody.addEventListener("click", event => {
    const button = event.target.closest("button[data-copy]");
    if (button) copyInfo(button);
  });
  closeButton.addEventListener("click", () => dialog.close());

  // 단원 바로가기: 대단원별 하위 단원 접기/펼치기
  toc.addEventListener("click", event => {
    const toggle = event.target.closest(".toc-toggle");
    if (!toggle) return;
    const open = toggle.getAttribute("aria-expanded") !== "true";
    const unitName = toggle.getAttribute("aria-label").replace(/ 하위 단원 (접기|펼치기)$/, "");
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", `${unitName} 하위 단원 ${open ? "접기" : "펼치기"}`);
    document.getElementById(toggle.getAttribute("aria-controls")).classList.toggle("collapsed", !open);
  });

  // 독서 활동지 다운로드 팝업
  const sheetDialog = $("#worksheet-dialog");
  let sheetTrigger = null;
  document.addEventListener("click", event => {
    const opener = event.target.closest("[data-open-worksheets]");
    if (!opener) return;
    sheetTrigger = opener;
    sheetDialog.showModal();
  });
  sheetDialog.querySelector("[data-close-dialog]").addEventListener("click", () => sheetDialog.close());
  sheetDialog.addEventListener("click", event => {
    if (event.target === sheetDialog) sheetDialog.close();
  });
  sheetDialog.addEventListener("close", () => sheetTrigger?.focus());
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    dialogBody.replaceChildren();
    purchaseTrigger?.focus();
  });
  dialog.addEventListener("keydown", event => {
    if (event.key !== "Tab") return;
    const focusable = dialog.querySelectorAll("button, a[href], textarea");
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  filters.addEventListener("submit", event => event.preventDefault());
  filters.addEventListener("input", event => {
    if (event.target.id === "sort") sortCards();
    applyFilter();
  });
  $("#reset").addEventListener("click", () => {
    filters.reset();
    if (view === "books") sortCards();
    applyFilter();
    queryInput.focus();
  });
  let scrollFrame = null;
  window.addEventListener("scroll", () => {
    if (scrollFrame !== null) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = null;
      updateNav();
    });
  }, { passive: true });
  window.addEventListener("resize", updateNav);
  filters.hidden = false;
  render();
});
