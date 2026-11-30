const tbody = document.getElementById("courseTableBody");
const addRowBtn = document.getElementById("addRowBtn");

let courseMap = {};

/**
 * 1行の状態を評価してクラスとバッジを更新する
 */
const applyRowVisuals = (tr, origInput, replInput, confirmed) => {
  const origVal = origInput.value.trim();
  const replVal = replInput.value.trim();

  const isUnconfirmed = !confirmed || replVal.length === 0 || origVal.length === 0;
  const isSame = origVal.length > 0 && origVal === replVal;

  tr.classList.toggle("is-unconfirmed", isUnconfirmed);
  tr.classList.toggle("is-same", isSame);

  // バッジ更新
  let badgeContainer = tr.querySelector(".badge-container");
  if (!badgeContainer) {
    badgeContainer = document.createElement("span");
    badgeContainer.className = "badge-container";
    origInput.parentNode.appendChild(badgeContainer);
  }
  badgeContainer.innerHTML = "";

  if (isUnconfirmed) {
    const b = document.createElement("span");
    b.className = "badge badge-unconfirmed";
    b.textContent = replVal.length === 0 ? "未設定" : "仮保存";
    badgeContainer.appendChild(b);
  }

  if (isSame) {
    const b = document.createElement("span");
    b.className = "badge badge-same";
    b.textContent = "元の名前と同一";
    badgeContainer.appendChild(b);
  }
};

/**
 * 1行分の DOM を作成する
 */
const createRow = (originalName = "", replacementName = "", confirmed = false, isDraft = false) => {
  const tr = document.createElement("tr");
  tr.dataset.prevKey = originalName;
  tr.dataset.confirmed = confirmed ? "1" : "0";
  tr.dataset.isDraft = isDraft ? "1" : "0";

  // 1列目：元の講義名
  const tdOrig = document.createElement("td");
  const origInput = document.createElement("input");
  origInput.type = "text";
  origInput.value = originalName;
  origInput.placeholder = "元の講義名を入力";
  tdOrig.appendChild(origInput);

  // 2列目：置換科目名
  const tdRepl = document.createElement("td");
  const replInput = document.createElement("input");
  replInput.type = "text";
  replInput.value = replacementName !== "" ? replacementName : originalName;
  replInput.placeholder = "置換後の科目名を入力";
  tdRepl.appendChild(replInput);

  // 3列目：保存ボタン
  const tdSave = document.createElement("td");
  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.textContent = "保存";
  tdSave.appendChild(saveBtn);

  tr.append(tdOrig, tdRepl, tdSave);

  const refresh = () => {
    applyRowVisuals(tr, origInput, replInput, tr.dataset.confirmed === "1");
  };

  origInput.addEventListener("input", () => {
    // 元の講義名が変わったら再確認が必要になるため未確認扱いに戻す
    tr.dataset.confirmed = "0";
    refresh();
  });

  replInput.addEventListener("input", () => {
    // 入力変更中は保存ボタン押下まで未確定状態にする
    tr.dataset.confirmed = "0";
    refresh();
  });

  saveBtn.addEventListener("click", async () => {
    const nextOrig = origInput.value.trim();
    const nextRepl = replInput.value.trim();
    if (!nextOrig) {
      origInput.focus();
      return;
    }

    const stored = await chrome.storage.local.get(["courseMap"]);
    const nextMap = { ...(stored.courseMap || {}) };

    const prevKey = tr.dataset.prevKey;
    if (prevKey && prevKey !== nextOrig && Object.prototype.hasOwnProperty.call(nextMap, prevKey)) {
      delete nextMap[prevKey];
    }

    nextMap[nextOrig] = {
      replacement: nextRepl !== "" ? nextRepl : nextOrig,
      confirmed: true,
    };

    await chrome.storage.local.set({ courseMap: nextMap });
    courseMap = nextMap;
    tr.dataset.prevKey = nextOrig;
    tr.dataset.confirmed = "1";
    tr.dataset.isDraft = "0";

    saveBtn.textContent = "保存済み";
    setTimeout(() => {
      saveBtn.textContent = "保存";
    }, 1000);

    refresh();
  });

  refresh();
  return tr;
};

/**
 * テーブル全体を描画する
 */
const renderTable = () => {
  tbody.innerHTML = "";
  const entries = Object.entries(courseMap);

  entries.forEach(([orig, info]) => {
    const repl = info && typeof info.replacement === "string" ? info.replacement : orig;
    const confirmed = Boolean(info && info.confirmed);
    tbody.appendChild(createRow(orig, repl, confirmed, false));
  });
};

// 「＋ 行を追加」ボタン
addRowBtn.addEventListener("click", () => {
  const newRow = createRow("", "", false, true);
  tbody.prepend(newRow);
  newRow.querySelector("input")?.focus();
});

// 初期読み込み
(async () => {
  const stored = await chrome.storage.local.get(["courseMap"]);
  courseMap = stored.courseMap || {};
  renderTable();

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes.courseMap) {
      courseMap = changes.courseMap.newValue || {};
      // 編集中の行を潰さないよう、現在フォーカスがなければ再描画
      if (!tbody.contains(document.activeElement)) {
        renderTable();
      }
    }
  });
})();