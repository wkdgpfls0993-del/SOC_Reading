(function siteScript() {
  "use strict";

  const { meta, units, standards, books } = window.SOC_DATA;
  const byId = new Map(books.map(book => [book.id, book]));
  const locations = new Map();
  for (const unit of units) {
    for (const sub of unit.subs) {
      for (const id of new Set(sub.books)) {
        if (!locations.has(id)) locations.set(id, []);
        locations.get(id).push(sub);
      }
    }
  }

  const $ = selector => document.querySelector(selector);
  const escape = value => String(value ?? "").replace(/[&<>"']/g, ch =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const number = new Intl.NumberFormat("ko-KR");
  const subLabel = sub => sub.id.replace(/^[IVX]+/, digits =>
    ({ I: "Ⅰ", II: "Ⅱ", III: "Ⅲ", IV: "Ⅳ", V: "Ⅴ" })[digits] || digits);
  const rows = [];
  const groups = [];
  const panelData = new Map();
  const modal = $("#modal");
  const modalBody = $("#modal-body");
  let copyText = "";

  function cover(book) {
    return `<div class="cover"><span aria-hidden="true">${escape(book.title)}</span>
      <img src="${escape(book.cover)}" alt="${escape(book.title)} 표지" loading="lazy" referrerpolicy="no-referrer"></div>`;
  }

  document.addEventListener("error", event => {
    const img = event.target;
    if (img instanceof HTMLImageElement && img.closest(".cover")) {
      img.hidden = true;
      img.parentElement.setAttribute("role", "img");
      img.parentElement.setAttribute("aria-label", img.alt + " (대체 표지)");
    }
  }, true);

  function badge(text, style = "") {
    return `<span class="badge ${style}">${escape(text)}</span>`;
  }

  function rowMarkup(book, sub, key) {
    const other = locations.get(book.id).filter(place => place !== sub).map(subLabel);
    const badges = [
      badge(book.level, book.level === "심화" ? "advanced" : "basic"),
      book.haenam ? badge("해냄", "publisher") : "",
      badge(book.primary === sub.code ? "주 성취기준" : "관련 성취기준"),
      other.length ? badge(`중복 · ${other.join(", ")}에도 수록`, "duplicate") : ""
    ].join("");
    return `<article class="book" id="row-${key}">
      <div class="book-line">${cover(book)}<div class="book-text">
        <div class="badges">${badges}</div><h5>${escape(book.title)}</h5>
        <p>${[book.author, book.publisher, book.year].map(escape).join(" · ")}</p></div>
        <button type="button" class="detail-btn" aria-label="${escape(book.title)} 자세히 보기" aria-expanded="false" aria-controls="panel-${key}">자세히 보기 <i class="chevron"></i></button></div>
      <div class="panel" id="panel-${key}" inert><div class="panel-clip"></div></div>
    </article>`;
  }

  function buildCatalog() {
    const contents = [];
    const nav = [];
    units.forEach((unit, ui) => {
      const unitKey = `unit-${ui + 1}`;
      const [numeral, ...nameParts] = unit.name.split(". ");
      const unitTitle = nameParts.join(". ") || unit.name;
      const subNav = [];
      const subs = unit.subs.map((sub, si) => {
        const subKey = `${unitKey}-${si + 1}`;
        subNav.push(`<a class="sub-link" href="#${subKey}">${escape(sub.name)}</a>`);
        const bookRows = sub.books.map((id, bi) => {
          const key = `${ui}-${si}-${bi}`;
          const book = byId.get(id);
          panelData.set(`panel-${key}`, { book, sub });
          rows.push({ key, book, subKey, unitKey });
          return rowMarkup(book, sub, key);
        }).join("");
        groups.push({ unitKey, subKey });
        return `<section class="sub" id="${subKey}" tabindex="-1">
          <div class="sub-head"><h4>${escape(sub.name)}</h4><span class="count"></span></div>
          <p class="standard"><b>${escape(sub.code)}</b> ${escape(sub.standard || standards[sub.code])}</p>
          <div class="book-list">${bookRows}</div></section>`;
      }).join("");
      nav.push(`<div class="toc-group"><a class="unit-link" href="#${unitKey}"><b>${escape(numeral)}</b>${escape(unitTitle)}</a>${subNav.join("")}</div>`);
      contents.push(`<section class="unit" tabindex="-1" id="${unitKey}">
        <div class="unit-head"><span class="numeral">${escape(numeral)}</span><h3>${escape(unitTitle)}</h3><span class="count"></span></div>${subs}</section>`);
    });
    $("#units").innerHTML = contents.join("");
    $("#toc").innerHTML = nav.join("");
    for (const row of rows) row.element = document.getElementById(`row-${row.key}`);
    $("#sources").textContent = `가격·표지 출처 교보문고　·　확인일 ${meta.checked}`;
  }

  function filter() {
    const normalize = value => value.normalize("NFC").toLocaleLowerCase().replace(/\s+/g, "");
    const query = normalize($("#query").value);
    const level = $("#level").value;
    const only = $("#haenam").checked;
    const counts = new Map();
    const found = new Set();
    let total = 0;
    for (const { element, book, subKey, unitKey } of rows) {
      const match = (!level || book.level === level) && (!only || book.haenam) &&
        [book.title, book.author].some(value => normalize(value).includes(query));
      element.hidden = !match;
      if (match) {
        found.add(book.id);
        total++;
        for (const key of [subKey, unitKey]) counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    function updateSection(key) {
      const section = document.getElementById(key);
      const link = document.querySelector(`#toc a[href="#${key}"]`);
      const count = counts.get(key) || 0;
      section.hidden = !count;
      section.querySelector(".count").textContent = `${count}권`;
      if (link.classList.contains("unit-link")) link.parentElement.hidden = !count;
      else link.hidden = !count;
    }
    for (const key of new Set(groups.flatMap(group => [group.unitKey, group.subKey]))) updateSection(key);
    $("#result-count").textContent = `도서 ${found.size}권 · 중복 포함 ${total}건`;
    $("#empty").hidden = total > 0;
    updateNav();
  }

  function updateNav() {
    const visible = [...document.querySelectorAll(".unit:not([hidden])")];
    const current = visible.filter(section => section.getBoundingClientRect().top <= 100).pop() || visible[0];
    document.querySelectorAll(".unit-link").forEach(link => {
      if (current && link.hash === `#${current.id}`) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }

  function details(book) {
    const linked = book.codes.map(code => `<li><strong>${escape(code)}</strong>
      ${code === book.primary ? badge("주 성취기준", "basic") : ""}
      <p>${escape(standards[code])}</p></li>`).join("");
    const career = Object.entries(book.career || {}).filter(([, value]) => value)
      .map(([key, value]) => `<dt>${escape(key)}</dt><dd>${escape(value)}</dd>`).join("");
    const worksheet = book.worksheet;
    return `<div class="details"><div class="detail-grid">${cover(book)}<div>
      <h6>책 소개</h6><p>${escape(book.intro)}</p>${book.fun ? `<p>${escape(book.fun)}</p>` : ""}
      <h6>탐구 질문</h6><p class="question">${escape(book.question)}</p>
      <h6>진로 연계</h6><dl class="career">${career}</dl>
      <h6>연계 성취기준</h6><ul class="standards">${linked}</ul></div></div>
      <div class="actions">${worksheet ? `<button class="accent" data-action="pdf">활동지 보기</button>
        <a class="action" href="${escape(worksheet.download)}" download>활동지 다운로드</a>` :
        `<button disabled title="활동지 준비 중">활동지 보기</button><button disabled title="활동지 준비 중">활동지 다운로드</button>`}
        <button data-action="purchase">도서관 구매 추천 보기</button></div>
      ${worksheet ? "" : '<p class="pending">활동지 준비 중</p>'}</div>`;
  }

  function toggle(button) {
    const panel = document.getElementById(button.getAttribute("aria-controls"));
    const { book } = panelData.get(panel.id);
    const open = button.getAttribute("aria-expanded") === "false";
    if (open && !panel.firstElementChild.childElementCount) panel.firstElementChild.innerHTML = details(book);
    panel.inert = !open;
    panel.classList.toggle("open", open);
    button.setAttribute("aria-expanded", String(open));
    button.firstChild.textContent = open ? "접기 " : "자세히 보기 ";
    button.setAttribute("aria-label", `${book.title} ${open ? "상세 정보 접기" : "자세히 보기"}`);
  }

  function purchase(book, sub) {
    const info = [
      ["서명", book.title], ["저자", book.author], ["출판사", book.publisher],
      ["발행일", book.pubDate], ["ISBN", book.isbn], ["가격", `${number.format(book.price)}원`],
      ["활용 교과·단원", `${meta.subject} · ${subLabel(sub)} ${sub.name.replace(/^\d+\.\s*/, "")}`],
      ["추천 사유", `${book.intro} 이 책은 ‘${sub.name.replace(/^\d+\.\s*/, "")}’의 성취기준(${sub.code})에 맞춰 “${book.question}”라는 질문을 탐구하는 데 활용할 수 있습니다.`]
    ];
    copyText = [...info, ["가격 기준", meta.priceNote], ["교보문고", book.kyobo],
      ...(book.note ? [["안내", book.note]] : [])].map(pair => pair.join("\t")).join("\n");
    return `<dl class="purchase">${info.map(([key, value]) => `<dt>${key}</dt><dd>${escape(value)}${key === "가격" ? `<small>${escape(meta.priceNote)}</small>` : ""}</dd>`).join("")}</dl>
      ${book.note ? `<p class="note">${escape(book.note)}</p>` : ""}
      <div class="actions"><button class="primary" id="copy">신청 정보 복사</button>
      <a class="action" target="_blank" rel="noopener noreferrer" href="${escape(book.kyobo)}">교보문고에서 보기 (새 탭)</a></div>
      <p role="status" id="copy-status"></p>`;
  }

  function showModal(action, book, sub) {
    const pdf = action === "pdf";
    modal.classList.toggle("pdf-modal", pdf);
    $("#modal-title").textContent = pdf ? `${book.title} 활동지` : "도서관 구매 추천";
    if (pdf) {
      const ws = book.worksheet;
      modalBody.innerHTML = `<div class="pdf-links"><span>${escape(ws.label)}</span>
        <a href="${escape(ws.view)}" target="_blank" rel="noopener">새 탭으로 열기</a></div>
        <iframe title="${escape(book.title)} 활동지 PDF" src="${escape(ws.view)}"></iframe>`;
    } else {
      modalBody.innerHTML = purchase(book, sub);
    }
    modal.showModal();
    modalBody.scrollTop = 0;
    document.body.classList.add("modal-open");
  }

  async function copyInfo() {
    const status = $("#copy-status");
    try {
      await navigator.clipboard.writeText(copyText);
      status.textContent = "신청 정보를 복사했습니다.";
    } catch {
      let field = modalBody.querySelector("textarea");
      if (!field) {
        field = document.createElement("textarea");
        field.setAttribute("aria-label", "복사할 신청 정보");
        field.readOnly = true;
        field.value = copyText;
        status.before(field);
      }
      field.select();
      if (document.execCommand("copy")) {
        field.remove();
        $("#copy").focus();
        status.textContent = "신청 정보를 복사했습니다.";
      } else status.textContent = "선택한 신청 정보를 직접 복사해 주세요.";
    }
  }

  $("#units").addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.matches(".detail-btn")) toggle(button);
    else if (button.dataset.action) {
      const { book, sub } = panelData.get(button.closest(".panel").id);
      showModal(button.dataset.action, book, sub);
    }
  });
  modalBody.addEventListener("click", event => {
    if (event.target.closest("#copy")) copyInfo();
  });
  $(".close").addEventListener("click", () => modal.close());
  modal.addEventListener("close", () => {
    if (modal.open) return;
    modalBody.replaceChildren();
    document.body.classList.remove("modal-open");
  });
  modal.addEventListener("keydown", event => {
    if (event.key !== "Tab") return;
    const nodes = modal.querySelectorAll("button:not(:disabled),a[href],iframe,textarea");
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  $("#filters").addEventListener("submit", event => event.preventDefault());
  $("#filters").addEventListener("input", filter);
  $("#reset").addEventListener("click", () => {
    $("#filters").reset();
    filter();
    $("#query").focus();
  });
  let scheduled = false;
  window.addEventListener("scroll", () => {
    if (!scheduled) requestAnimationFrame(() => { updateNav(); scheduled = false; });
    scheduled = true;
  }, { passive: true });
  buildCatalog();
  filter();
})();
