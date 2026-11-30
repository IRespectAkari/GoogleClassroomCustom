(() => {
  // 既存データ（初回起動時に chrome.storage.local へ流し込み、バックアップとして保持）
  const INITIAL_LEGACY_DATA = {
    // 2年後期
    "2026_データモデリング": "データモデリング",
    "2026_統計プログラミング": "統計プログラミング",
    "2026_R0810kouki_c03wed04_OS_オペレーティングシステム論": "オペレーティングシステム論",
    "2026_Routing": "ルーティング技術",
    "R8[後期水曜1時限] 人工知能 (プラマンタ)": "人工知能",
    "2026_経営情報学Ⅱ": "経営情報学Ⅱ",
    "2026後期、中級韓国語": "中級韓国語",
    "R8[後期月曜4時限と5時限] プログラミング 実践 II (プラマンタ)": "プログラミング実践 II",
    "2026_統計学": "統計学",
    "2026_R0810kouki_c05fri03_NwApp_ネットワークアプリケーション構築": "後期_ネットワークアプリケーション構築",
    "2026_R0810kouki_c04thu03_KiZE_ITエンジニア合同": "基礎ゼミ_後期",
    "2026_R0810kouki_cc_KiZm_基礎ゼミ_ITエンジニア": "基礎ゼミ_ITエンジニア",
    "R08(2026)年度アルゴリズムとデータ構造": "アルゴリズムとデータ構造",
    "Moodle構築プロジェクト": "Moodle構築プロジェクト",

    // 2年前期？
    "2026_Switch": "スイッチング技術",
    "2026年度 1年生 (新2年生) 基礎ゼミ・演習の募集": "基礎ゼミ・演習の募集",
    "2026_R0804zenki_cc_KiZm_基礎ゼミ_ITエンジニア": "基礎ゼミ_演習",
    "R8情報処理技術演習1(iﾊﾟｽ対策)【水・3限・NW必修】": "情報処理技術演習1(iﾊﾟｽ対策)",
    "R8[前期・水曜日・1時限] ビジネスプログラミング （プラマンタ）": "ビジネスプログラミング",
    "2026前、初級韓国語": "初級韓国語",
    "2026_統計学入門": "統計学入門",
    "2026_R0804zenki_c05fri03_NwApp_ネットワークアプリケーション構築": "前期_ネットワークアプリケーション構築",
    "2026_経営情報学Ⅰ": "経営情報学Ⅰ",
    "2026_情報数学Ⅱ": "情報数学Ⅱ",
    "2026_データベース論": "データベース論",
    "2026_特別実習・講義（情報）アプリ共同開発実践": "アプリ共同開発実践",
    "2026プログラミング実践I": "プログラミング実践I",
    "2026年 法学": "法学",
    "経済学2026": "経済学",
    "Webシステム": "Webシステム",
    "2026_R0804zenki_c04thu03_KiZE_ITエンジニア合同": "基礎ゼミ_前期",
    "政治学 令和7（2025）年度後期  月曜２限目": "政治学_2025",
    "2025_インターンシップ実習": "インターンシップ実習",

    // ？
    "モバイルネットワーク": "モバイルネットワーク",
  };

  const colorMap = {
    book: "#b7b7ff",
    assignment: "#ffa3a3",
  };

  // メモリ上のキャッシュ（chrome.storage.local と同期）
  let courseMap = {};
  let isSaving = false;
  let pendingNewNames = new Set();

  /**
   * 既存データを chrome.storage.local に初期流し込みし、courseMap を読み込む
   */
  const initStorage = async () => {
    const stored = await chrome.storage.local.get(["courseMap", "legacyBackup", "initialized"]);

    if (!stored.initialized) {
      const seededMap = {};
      for (const [original, replacement] of Object.entries(INITIAL_LEGACY_DATA)) {
        seededMap[original] = {
          replacement,
          confirmed: true,
        };
      }
      const mergedMap = { ...seededMap, ...(stored.courseMap || {}) };
      await chrome.storage.local.set({
        initialized: true,
        legacyBackup: INITIAL_LEGACY_DATA,
        courseMap: mergedMap,
      });
      courseMap = mergedMap;
    } else {
      courseMap = stored.courseMap || {};
    }

    // ストレージ変更をリアルタイム反映
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === "local" && changes.courseMap) {
        courseMap = changes.courseMap.newValue || {};
        scheduleUpdate();
      }
    });
  };

  /**
   * 科目リンク要素から表示名ノードを取得する
   */
  const getCourseLabelElement = (link) => {
    return link.querySelector("& > div:last-child div:first-child");
  };

  /**
   * Google Classroom のページから「置換済み（dataのvalueと一致）を省いた」科目名をすべて取得する
   * ※ dataのkeyに入っていても置換前の表示であれば取得する（updateCourses後の新規判定用）
   */
  const getUnreplacedCourseNames = () => {
    const replacedValues = new Set(
      Object.values(courseMap)
        .map((entry) => (entry && typeof entry.replacement === "string" ? entry.replacement.trim() : ""))
        .filter((val) => val.length > 0)
    );

    const links = document.querySelectorAll('[aria-label="登録科目"] > a:not([aria-label="ToDo"])');
    const names = [];
    const seen = new Set();

    links.forEach((link) => {
      const target = getCourseLabelElement(link);
      if (!target) return;

      const text = target.textContent.trim();
      if (!text) return;

      // 置換後の値（value）と一致しているものは省く
      if (replacedValues.has(text)) return;

      if (!seen.has(text)) {
        seen.add(text);
        names.push(text);
      }
    });

    return names;
  };

  /**
   * 科目名配列を chrome.storage.local に保存する（新規科目のみ仮保存）
   */
  const saveCourseNamesToStorage = async (names) => {
    if (!Array.isArray(names) || names.length === 0) return;

    // すでに courseMap にキーとして存在するものは新規ではないため除外
    const newNames = names.filter((name) => !Object.prototype.hasOwnProperty.call(courseMap, name));
    if (newNames.length === 0) return;

    newNames.forEach((n) => pendingNewNames.add(n));
    if (isSaving) return;

    isSaving = true;
    try {
      while (pendingNewNames.size > 0) {
        const batch = [...pendingNewNames];
        pendingNewNames.clear();

        const currentStored = await chrome.storage.local.get(["courseMap"]);
        const latestMap = { ...(currentStored.courseMap || {}) };
        let changed = false;

        for (const name of batch) {
          if (!Object.prototype.hasOwnProperty.call(latestMap, name)) {
            latestMap[name] = {
              replacement: name, // 初期値は元の講義名
              confirmed: false, // 仮保存（未確認）
            };
            changed = true;
          }
        }

        if (changed) {
          courseMap = latestMap;
          await chrome.storage.local.set({ courseMap: latestMap });
        }
      }
    } finally {
      isSaving = false;
    }
  };

  /**
   * 画面から未置換科目名を取得し、新規分を storage.local に仮保存する処理
   */
  const syncDiscoveredCourses = () => {
    const unreplacedNames = getUnreplacedCourseNames();
    saveCourseNamesToStorage(unreplacedNames);
  };

  const cleanStream = () => {
    const items = document.querySelectorAll('div[data-stream-item-id]:has(div[role="link"])');
    items.forEach((item) => {
      item.querySelectorAll("span").forEach((span) => {
        if (span.children.length > 0) return;
        const raw = span.textContent;
        if (!raw || !raw.includes("さんが新しい")) return;

        const next = raw.replace(/.+さんが新しい(.+)を投稿しました/, "$1");
        if (next !== raw) {
          span.textContent = next;
        }
      });
    });
  };

  const colorizeStream = () => {
    document.querySelectorAll('div[data-stream-item-id]:has(div[role="link"])').forEach((item) => {
      const icon = item.querySelector("i")?.textContent.trim();
      if (icon && icon in colorMap && item.style.backgroundColor !== colorMap[icon]) {
        item.style.backgroundColor = colorMap[icon];
      }
    });
  };

  const updateCourses = () => {
    const links = document.querySelectorAll('[aria-label="登録科目"] > a:not([aria-label="ToDo"])');
    links.forEach((link) => {
      const target = getCourseLabelElement(link);
      if (!target) return;

      const txt = target.textContent.trim();
      if (!Object.prototype.hasOwnProperty.call(courseMap, txt)) return;

      const entry = courseMap[txt];
      if (!entry || !entry.confirmed) return;

      const next = (entry.replacement || "").trim();
      if (next && next !== target.textContent) {
        target.textContent = next;
      }

      if (target.parentNode && target.parentNode.childElementCount !== 1) {
        target.parentNode.lastElementChild?.remove();
      }
    });
  };

  const runAll = () => {
    cleanStream();
    colorizeStream();
    syncDiscoveredCourses();
    updateCourses();
  };

  let scheduled = false;
  const scheduleUpdate = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      runAll();
    });
  };

  const start = async () => {
    if (!document.body) return;
    await initStorage();
    runAll();

    const observer = new MutationObserver(() => {
      scheduleUpdate();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  };

  if (document.body) {
    start();
  } else {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  }
})();