/* 个人工作站 · 页面交互：导航、时钟、主题、AI 问答、近日热点、学习资源、记账本、背单词、番茄钟、倒计时、备忘录 */

/* ---------- 通用工具 ---------- */
// 数字补零：不足两位时在左侧补 0，日期和时间显示会用到
function pad(num) {
  return String(num).padStart(2, "0");//字符串.padStart(目标总长度, 用来补位的字符)
}

// 保存数据到 localStorage：对象和数组会先转成 JSON 字符串
function saveData(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn("本地保存失败：", error);
  }
}

// 从 localStorage 读取数据，读不到或解析失败时返回默认值
function loadData(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch (error) {
    return fallback;
  }
}

// 生成今天的日期键，格式为 YYYY-MM-DD，用来判断番茄钟记录属于哪一天
function getTodayKey() {
  const now = new Date();
  return now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
}

// 生成唯一编号：当前时间戳加一段随机十六进制字符串
function createId() {
  return String(Date.now()) + Math.random().toString(16).slice(2);
}

// 统一设置提示文字：空字符串表示清空，isError 控制是否标红
function setMessage(el, text, isError) {
  el.textContent = text || "";
  el.classList.toggle("error", Boolean(isError));
}

// 转义 HTML 特殊字符，避免用户输入被当成标签解析
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// 封装 fetch 请求：统一解析 JSON，并在失败时抛出中文错误
async function requestJson(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    throw new Error("无法连接后端服务，请确认已运行 python server.py");
  }
  let data = {};
  try {
    data = await response.json();
  } catch (error) {
    data = {};
  }
  if (!response.ok) {
    const message = data.error || data.detail;
    throw new Error(typeof message === "string" && message ? message : "请求失败（" + response.status + "）");
  }
  return data;
}

// 发送 JSON POST 请求：把请求体序列化后交给 requestJson 统一处理
function postJson(url, body) {
  return requestJson(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/* ---------- 主题、时钟与问候语 ---------- */
const clockEl = document.getElementById("clock");//const:JS中声明常量
const greetingEl = document.getElementById("greeting");//绑定某个标签且之后不会改变
const themeToggle = document.getElementById("themeToggle");
const THEME_KEY = "syy-theme";
const WEEK_NAMES = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

// 更新侧栏时间与问候语，每秒调用一次
function updateClock() {
  const now = new Date();
  const hour = now.getHours();
  clockEl.textContent =//textContent:读取或修改 HTML 元素里面纯文本内容
    now.getFullYear() + "年" + (now.getMonth() + 1) + "月" + now.getDate() + "日 " +
    WEEK_NAMES[now.getDay()] + " " +//getDay()返回0-6的数字,0代表周日
    pad(hour) + ":" + pad(now.getMinutes()) + ":" + pad(now.getSeconds());

  let text = "";//let允许后面重新赋值
  if (hour < 6) text = "夜深了，早点休息";
  else if (hour < 9) text = "早上好";
  else if (hour < 12) text = "上午好";
  else if (hour < 14) text = "中午好";
  else if (hour < 18) text = "下午好";
  else if (hour < 23) text = "晚上好";
  else text = "夜深了，早点休息";//23点后也提示早休
  greetingEl.textContent = text;
}

let currentTheme = loadData(THEME_KEY, "light");

// 把主题应用到页面：深色时给 body 加 dark 类
function applyTheme(theme) {
  document.body.classList.toggle("dark", theme === "dark");
  themeToggle.textContent = theme === "dark" ? "浅色模式" : "深色模式";
}

applyTheme(currentTheme);
// 点击主题按钮时切换深浅色，并把选择保存下来
themeToggle.addEventListener("click", function () {
  currentTheme = currentTheme === "dark" ? "light" : "dark";
  applyTheme(currentTheme);
  saveData(THEME_KEY, currentTheme);
});

/* ---------- 左侧导航 ---------- */
const VIEW_NAMES = ["dashboard", "words", "ask", "news", "resources", "ledger", "memo"];

// 根据地址栏 hash 切换要显示的页面
function showView() {
  const name = location.hash.replace("#/", "");//local.hash:获取浏览器地址栏URL中的哈希部分(相同的区域不要)
  if (name === "diary") {
    location.hash = "#/memo";
    return;
  }
  const current = VIEW_NAMES.includes(name) ? name : "dashboard";//判断页面名称是否合法,不合法给默认值(三元运算符)
  document.querySelectorAll(".view").forEach(function (view) {//querySelectorAll():DOM方法,返回所有匹配css选择器的元素(就是按css的写法查找其所有元素)
    view.classList.toggle("hidden", view.id !== "view-" + current);//元素.classList.toggle("类名", 条件):true则添加这个class,false则移除这个class
  });
  document.querySelectorAll(".nav-item").forEach(function (item) {
    item.classList.toggle("active", item.dataset.view === current);//.dataset.view:用于获取HTML元素中以data-开头的自定义属性,这里是指data-view
  });
  if (current === "dashboard") {
    renderStats();
  } else if (current === "words" && !wordState.loaded) {
    loadWords("cet6");
  } else if (current === "ask") {
    askInput.focus();
  } else if (current === "news") {
    loadNews(false);
  } else if (current === "resources") {
    renderResources();
  } else if (current === "ledger") {
    renderLedger();
  } else if (current === "memo") {
    renderMemo();
  }
}

// 监听地址栏 hash 变化，变化时重新切换页面
window.addEventListener("hashchange", showView);//window:浏览器窗口对象,addEventListener:添加事件监听器,hashchange:URL的hash发生变化时触发的事件,showView:事件发生后执行的函数

/* ---------- 背单词 ---------- */
const WORD_BANK_LABELS = { cet6: "六级词库", kaoyan: "考研词库" };
const WORD_LIMIT = 20;
const wordArea = document.getElementById("wordArea");
const wordTabs = document.getElementById("wordTabs");
const wordMsg = document.getElementById("wordMsg");
const wordProgressBar = document.getElementById("wordProgressBar");
const wordProgressText = document.getElementById("wordProgressText");
const wordBankInfo = document.getElementById("wordBankInfo");
const resetWordsBtn = document.getElementById("resetWordsBtn");
const showLearnedBtn = document.getElementById("showLearnedBtn");
const learnedPanel = document.getElementById("learnedPanel");
const learnedList = document.getElementById("learnedList");
const learnedCount = document.getElementById("learnedCount");
const learnedEmpty = document.getElementById("learnedEmpty");

const wordState = {
  bank: "cet6",
  listName: WORD_BANK_LABELS.cet6,
  list: [],
  index: 0,
  known: 0,
  unknownWords: [],
  revealed: false,
  finished: false,
  loading: false,
  loaded: false,
  error: "",
  saving: false
};
let wordRequestId = 0;
let englishVoice = null;

// 选一个英语语音；优先使用 Chrome 的英文语音或 Windows 的 Zira
function pickEnglishVoice() {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  englishVoice = voices.find(function (voice) {
    return /^en-US$/i.test(voice.lang) && /Google|Zira|Samantha|Natural/i.test(voice.name);
  }) || voices.find(function (voice) { return /^en-US$/i.test(voice.lang); }) || voices.find(function (voice) { return /^en/i.test(voice.lang); }) || null;
  return englishVoice;
}

if ("speechSynthesis" in window) {
  pickEnglishVoice();
  if (typeof window.speechSynthesis.addEventListener === "function") {
    window.speechSynthesis.addEventListener("voiceschanged", pickEnglishVoice);
  }
}

// 用浏览器里的英语语音朗读单词
function speakWord(word) {
  if (!("speechSynthesis" in window) || !window.SpeechSynthesisUtterance) {
    setMessage(wordMsg, "当前浏览器不支持单词朗读", true);
    return;
  }
  const utterance = new window.SpeechSynthesisUtterance(word);
  const voice = englishVoice || pickEnglishVoice();
  if (voice) utterance.voice = voice;
  utterance.lang = "en-US";
  utterance.rate = 0.9;
  utterance.pitch = 1;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

// 更新单词学习进度条和进度文字
function setWordProgress(percent, text) {
  wordProgressBar.style.width = percent + "%";
  wordProgressText.textContent = text;
}

// 刷新词库标签的选中状态和禁用状态
function updateWordTabs() {
  wordTabs.querySelectorAll(".tab").forEach(function (tab) {
    tab.classList.toggle("active", tab.dataset.bank === wordState.bank);
    tab.disabled = wordState.saving;
  });
}

// 开始新一轮单词练习前，把本轮状态恢复为初始值
function resetWordRound(list, listName) {
  hideLearned();
  wordState.list = list;
  wordState.listName = listName;
  wordState.index = 0;
  wordState.known = 0;
  wordState.unknownWords = [];
  wordState.revealed = false;
  wordState.finished = false;
  wordState.saving = false;
  setMessage(wordMsg, "", false);
}

// 向后端请求某个词库的前 20 个未学单词
async function loadWords(bank) {
  wordRequestId++;
  const requestId = wordRequestId;
  wordState.bank = bank;
  wordState.loading = true;
  wordState.loaded = true;
  wordState.error = "";
  resetWordRound([], WORD_BANK_LABELS[bank]);
  renderWord();
  try {
    const data = await requestJson("/api/words?bank=" + bank + "&limit=" + WORD_LIMIT);
    // 如果期间又发起了新请求，这次结果就丢弃
    if (requestId !== wordRequestId) return;
    wordState.list = Array.isArray(data.words) ? data.words : [];
    wordState.loading = false;
    // 首次加载该词库时，准备显示随机单词
    if (wordBankInfo.dataset.loaded !== "1" && data.random && data.random.example) {
      wordBankInfo.innerHTML = `<strong>${escapeHtml(data.random.word)}</strong> ${escapeHtml(data.random.meaning)}：${escapeHtml(data.random.example)}<span class="example-zh"> ${escapeHtml(data.random.example_zh)}</span>`;
      wordBankInfo.dataset.loaded = "1";
    }
  } catch (error) {
    if (requestId !== wordRequestId) return;
    wordState.loading = false;
    wordState.error = error.message;
    wordBankInfo.textContent = "";
  }
  renderWord();
}

// 用指定列表开始一轮练习，例如重新开始或错词复习
function startWordRound(list, listName) {
  resetWordRound(list, listName);
  renderWord();
}

// 根据当前状态渲染背单词区域，覆盖加载中、出错、完成和答题四种画面
function renderWord() {
  updateWordTabs();

  if (wordState.loading) {
    wordArea.innerHTML = `<div class="word-summary"><h3>正在加载单词…</h3></div>`;
    setWordProgress(0, "加载中…");
    return;
  }

  if (wordState.error) {
    wordArea.innerHTML = `
      <div class="word-summary">
        <h3>单词加载失败</h3>
        <p class="hint" id="wordErrorText"></p>
        <button class="btn primary" id="retryWordBtn" type="button">重新加载</button>
      </div>
    `;
    document.getElementById("wordErrorText").textContent = wordState.error;
    document.getElementById("retryWordBtn").addEventListener("click", function () {
      loadWords(wordState.bank);
    });
    setWordProgress(0, "加载失败");
    return;
  }

  const total = wordState.list.length;

  if (total === 0) {
    wordArea.innerHTML = `
      <div class="word-summary">
        <h3>这个词库已经全部学完啦！</h3>
        <p class="hint">可以点下方的“重置进度”重新开始。</p>
      </div>
    `;
    setWordProgress(100, "全部学完");
    return;
  }

  if (wordState.finished) {
    const rate = Math.round((wordState.known / total) * 100);
    const wrongCount = wordState.unknownWords.length;
    wordArea.innerHTML = `
      <div class="word-summary">
        <h3>本轮完成！</h3>
        <p class="summary-score"><strong>${rate}%</strong> 认识率</p>
        <p class="hint">认识 ${wordState.known} 个 · 不认识 ${wrongCount} 个</p>
        <div class="btn-row">
          <button class="btn primary" id="restartWordBtn" type="button">下一组</button>
          ${wrongCount > 0 ? `<button class="btn" id="reviewWrongBtn" type="button">只复习不认识的 ${wrongCount} 个</button>` : ""}
        </div>
      </div>
    `;
    document.getElementById("restartWordBtn").addEventListener("click", function () {
      loadWords(wordState.bank);
    });
    const reviewBtn = document.getElementById("reviewWrongBtn");
    if (reviewBtn) {
      reviewBtn.addEventListener("click", function () {
        startWordRound(wordState.unknownWords.slice(), "错词复习");
      });
    }
    setWordProgress(100, "本轮完成");
    return;
  }

  const item = wordState.list[wordState.index];
  const percent = Math.round((wordState.index / total) * 100);
  setWordProgress(percent, "第 " + (wordState.index + 1) + " / " + total + " 个");

  let content = "";
  if (!wordState.revealed) {
    content = `
      <p class="word-tip">先想想它的意思，再看答案</p>
      <button class="btn primary" id="showAnswerBtn" type="button">显示答案</button>
    `;
  } else {
    const example = item.example//不一定所有的单词都有例句,有就给出来,没有就给空字符串
      ? `<p class="word-example">${escapeHtml(item.example)}<br><span class="example-zh">${escapeHtml(item.example_zh)}</span></p>`
      : "";
    content = `
      <div class="word-answer">
        <p class="word-meaning">${escapeHtml(item.meaning)}</p>
        ${example}
      </div>
      <div class="btn-row">
        <button class="btn primary" id="knownBtn" type="button" ${wordState.saving ? "disabled" : ""}>${wordState.saving ? "保存中…" : "认识"}</button>
        <button class="btn" id="unknownBtn" type="button" ${wordState.saving ? "disabled" : ""}>不认识</button>
      </div>
    `;
  }

  const speakIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z"></path><path d="M16.5 8.5a5 5 0 0 1 0 7"></path><path d="M19 6a8.5 8.5 0 0 1 0 12"></path></svg>`;
  wordArea.innerHTML = `
    <div class="word-box">
      <span class="badge">${escapeHtml(wordState.listName)}</span>
      <div class="word-head">
        <p class="word-text">${escapeHtml(item.word)}</p>
        <button class="word-speak" id="speakWordBtn" type="button" title="朗读单词">${speakIcon}</button>
      </div>
      ${content}
    </div>
  `;

  const showAnswerBtn = document.getElementById("showAnswerBtn");
  if (showAnswerBtn) {
    showAnswerBtn.addEventListener("click", function () {
      wordState.revealed = true;
      renderWord();
    });
  }
  const knownBtn = document.getElementById("knownBtn");
  if (knownBtn) {
    knownBtn.addEventListener("click", function () {
      markKnown(item);
    });
  }
  const unknownBtn = document.getElementById("unknownBtn");
  if (unknownBtn) {
    unknownBtn.addEventListener("click", function () {
      wordState.unknownWords.push(item);
      goNextWord();
    });
  }
  const speakWordBtn = document.getElementById("speakWordBtn");
  if (speakWordBtn) {
    speakWordBtn.addEventListener("click", function () {
      speakWord(item.word);
    });
  }
}

// 点击“认识”时调用：先写入后端，成功后再进入下一个
async function markKnown(item) {
  // 如果上一次保存还没结束，直接返回，防止重复提交
  if (wordState.saving) return;
  wordState.saving = true;
  setMessage(wordMsg, "", false);
  renderWord();
  try {
    await postJson("/api/words/learn", { id: item.id });
    wordState.known++;
  } catch (error) {
    wordState.saving = false;
    setMessage(wordMsg, "保存失败：" + error.message, true);
    renderWord();
    // 保存失败就不进入下一个
    return;
  }
  wordState.saving = false;
  goNextWord();
}

// 进入下一个单词：索引加一、重新隐藏答案，并刷新画面
function goNextWord() {
  wordState.index++;
  wordState.revealed = false;
  if (wordState.index >= wordState.list.length) wordState.finished = true;
  renderWord();
}

// 清空当前词库的学习记录
async function resetWords() {
  if (!window.confirm("确定要清空当前词库的学习记录吗？")) return;
  try {
    await postJson("/api/words/reset", { bank: wordState.bank });
    loadWords(wordState.bank);
  } catch (error) {
    setMessage(wordMsg, "重置失败：" + error.message, true);
  }
}

// 收起已学单词面板
function hideLearned() {
  learnedPanel.classList.add("hidden");
  showLearnedBtn.textContent = "查看已学单词";
}

// 从后端读取当前词库的已学单词并显示
async function loadLearnedWords() {
  learnedCount.textContent = "加载中…";
  learnedList.innerHTML = "";
  learnedEmpty.textContent = "还没有已学单词。";
  learnedEmpty.classList.add("hidden");
  try {
    const data = await requestJson("/api/words/learned?bank=" + wordState.bank);
    const words = Array.isArray(data.words) ? data.words : [];
    learnedCount.textContent = "共 " + words.length + " 个";
    if (words.length === 0) {
      learnedEmpty.classList.remove("hidden");
      return;
    }
    let html = "";
    words.forEach(function (item) {
      html += `<li><div class="learned-word"><strong>${escapeHtml(item.word)}</strong><span>${escapeHtml(item.meaning)}</span></div><button class="btn learned-delete" type="button" data-unlearn="${escapeHtml(item.id)}">删除</button></li>`;
    });
    learnedList.innerHTML = html;
  } catch (error) {
    learnedCount.textContent = "";
    learnedEmpty.textContent = "加载失败：" + error.message;
    learnedEmpty.classList.remove("hidden");
  }
}

// 点击“查看已学单词”时展开或收起面板
async function toggleLearned() {
  if (!learnedPanel.classList.contains("hidden")) {
    hideLearned();
    return;
  }
  learnedPanel.classList.remove("hidden");
  showLearnedBtn.textContent = "收起已学单词";
  await loadLearnedWords();
}

// 点击已学单词列表里的删除按钮时，删除对应记录
learnedList.addEventListener("click", async function (event) {
  const btn = event.target.closest("[data-unlearn]");
  if (!btn) return;
  const row = btn.closest("li");
  if (!row) return;
  btn.disabled = true;
  try {
    await postJson("/api/words/unlearn", { id: Number(btn.dataset.unlearn) });
    row.remove();
    const remaining = learnedList.querySelectorAll("li").length;
    learnedCount.textContent = "共 " + remaining + " 个";
    if (remaining === 0) {
      learnedEmpty.textContent = "还没有已学单词。";
      learnedEmpty.classList.remove("hidden");
    }
  } catch (error) {
    learnedEmpty.textContent = "删除失败：" + error.message;
    learnedEmpty.classList.remove("hidden");
    btn.disabled = false;
  }
});
// 点击“查看已学单词”按钮时调用 toggleLearned
showLearnedBtn.addEventListener("click", toggleLearned);

// 点击词库标签时切换词库
wordTabs.addEventListener("click", function (event) {
  const tab = event.target.closest(".tab");
  if (!tab) return;
  hideLearned();
  loadWords(tab.dataset.bank);
});

// 点击“重置进度”按钮时调用 resetWords
resetWordsBtn.addEventListener("click", resetWords);

/* ---------- 番茄钟 ---------- */
const POMO_DURATIONS = { focus: 25, break: 5 };
const POMO_KEY = "syy-pomodoro";
const POMO_FOCUS_KEY = "syy-pomo-focus";
const pomoTimeEl = document.getElementById("pomoTime");
const pomoStatusEl = document.getElementById("pomoStatus");
const pomoStartBtn = document.getElementById("pomoStart");
const pomoResetBtn = document.getElementById("pomoReset");
const pomoModes = document.getElementById("pomoModes");
const focusMinutesInput = document.getElementById("focusMinutes");
const focusModeBtn = document.getElementById("focusModeBtn");
const pomoCountEl = document.getElementById("pomoCount");
const pomoSettingBtn = document.getElementById("pomoSettingBtn");
const pomoPanel = document.getElementById("pomoPanel");

// 把用户输入的专注时长限制在 1 到 120 分钟之间
function clampFocusMinutes(value) {
  const num = parseInt(value, 10);
  if (!Number.isFinite(num)) return 25;
  return Math.max(1, Math.min(120, num));
}

POMO_DURATIONS.focus = clampFocusMinutes(loadData(POMO_FOCUS_KEY, 25));

let pomoMode = "focus";
let pomoSeconds = POMO_DURATIONS.focus * 60;
let pomoTimerId = null;
let pomoRunning = false;
let pomoRecord = { date: getTodayKey(), count: 0 };

// 把当前专注时长同步到输入框和模式按钮文字
function updateFocusLabel() {
  focusMinutesInput.value = POMO_DURATIONS.focus;
  focusModeBtn.textContent = "专注 " + POMO_DURATIONS.focus + " 分钟";
}

// 初始化番茄钟：读取今日完成记录，并刷新界面
function initPomodoro() {
  const saved = loadData(POMO_KEY, null);
  if (saved && saved.date === getTodayKey()) pomoRecord = saved;
  updatePomoBadge();
  updateFocusLabel();
  updatePomoDisplay();
}

// 刷新今日完成次数
function updatePomoBadge() {
  pomoCountEl.textContent = "今日完成 " + pomoRecord.count + " 次";
}

// 根据当前模式和状态更新计时器画面
function updatePomoDisplay() {
  pomoTimeEl.textContent = pad(Math.floor(pomoSeconds / 60)) + ":" + pad(pomoSeconds % 60);
  const fullSeconds = POMO_DURATIONS[pomoMode] * 60;
  if (pomoRunning) pomoStartBtn.textContent = "暂停";
  else if (pomoSeconds === fullSeconds) pomoStartBtn.textContent = "开始";
  else pomoStartBtn.textContent = "继续";
  pomoModes.querySelectorAll(".pomo-mode").forEach(function (btn) {
    btn.classList.toggle("active", btn.dataset.mode === pomoMode);
  });
}

// 停止计时器：清除定时器并标记为未运行
function stopPomodoroTimer() {
  if (pomoTimerId !== null) {
    clearInterval(pomoTimerId);
    pomoTimerId = null;
  }
  pomoRunning = false;
}

// 倒计时归零时执行：记录专注完成，并在专注和休息之间切换
function finishPomodoro() {
  stopPomodoroTimer();
  if (pomoMode === "focus") {
    const today = getTodayKey();
    // 如果记录不是今天的，就重新建一条今备忘录录
    if (pomoRecord.date !== today) pomoRecord = { date: today, count: 0 };
    pomoRecord.count++;
    saveData(POMO_KEY, pomoRecord);
    updatePomoBadge();
    pomoMode = "break";
    pomoSeconds = POMO_DURATIONS.break * 60;
    pomoStatusEl.textContent = "完成一次专注，休息 5 分钟吧";
  } else {
    pomoMode = "focus";
    pomoSeconds = POMO_DURATIONS.focus * 60;
    pomoStatusEl.textContent = "休息结束，开始下一轮专注";
  }
  updatePomoDisplay();
}

// 点击开始/暂停/继续按钮时控制番茄钟
pomoStartBtn.addEventListener("click", function () {
  if (pomoRunning) {
    stopPomodoroTimer();
    pomoStatusEl.textContent = "已暂停";
    updatePomoDisplay();
    return;
  }
  pomoRunning = true;
  pomoStatusEl.textContent = pomoMode === "focus" ? "专注中" : "休息中";
  pomoTimerId = setInterval(function () {
    pomoSeconds--;
    if (pomoSeconds <= 0) finishPomodoro();
    else updatePomoDisplay();
  }, 1000);
  updatePomoDisplay();
});

// 点击“重置”时把当前模式的时长恢复完整并停止计时
pomoResetBtn.addEventListener("click", function () {
  stopPomodoroTimer();
  pomoSeconds = POMO_DURATIONS[pomoMode] * 60;
  pomoStatusEl.textContent = "准备开始";
  updatePomoDisplay();
});

// 点击专注/休息切换按钮时切换模式
pomoModes.addEventListener("click", function (event) {
  const btn = event.target.closest(".pomo-mode");
  if (!btn || btn.dataset.mode === pomoMode) return;
  stopPomodoroTimer();
  pomoMode = btn.dataset.mode;
  pomoSeconds = POMO_DURATIONS[pomoMode] * 60;
  pomoStatusEl.textContent = pomoMode === "focus" ? "准备开始专注" : "准备开始休息";
  updatePomoDisplay();
});

// 点击“设置时长”时展开或收起设置面板
pomoSettingBtn.addEventListener("click", function () {
  const hidden = pomoPanel.classList.toggle("hidden");
  pomoSettingBtn.textContent = hidden ? "设置时长" : "收起设置";
});

// 专注时长输入框内容改变时，保存新的专注时长
focusMinutesInput.addEventListener("change", function () {
  const value = clampFocusMinutes(focusMinutesInput.value);
  POMO_DURATIONS.focus = value;
  saveData(POMO_FOCUS_KEY, value);
  updateFocusLabel();
  stopPomodoroTimer();
  pomoStatusEl.textContent = "专注时长已设为 " + value + " 分钟";
  // 如果当前正好在专注模式，就把剩余时间也改成新时长
  if (pomoMode === "focus") pomoSeconds = value * 60;
  updatePomoDisplay();
});

/* ---------- 考试倒计时（日程管理） ---------- */
const EXAMS_KEY = "syy-exams";
const examCard = document.getElementById("examCard");
const examPanel = document.getElementById("examPanel");
const examManageBtn = document.getElementById("examManageBtn");
const examForm = document.getElementById("examForm");
const examNameInput = document.getElementById("examName");
const examDateInput = document.getElementById("examDate");
const examMsg = document.getElementById("examMsg");
const examList = document.getElementById("examList");
const examEmpty = document.getElementById("examEmpty");
const examCount = document.getElementById("examCount");
let exams = [];

// 把 Date 对象格式化成“年月日 时:分”的文字
function formatDateTimeText(date) {
  return date.getFullYear() + "年" + (date.getMonth() + 1) + "月" + date.getDate() + "日 " +
    pad(date.getHours()) + ":" + pad(date.getMinutes());
}

// 初始化考试日程：从本地读取日程并显示
function initExams() {
  const saved = loadData(EXAMS_KEY, null);
  exams = Array.isArray(saved) ? saved : [];
  renderExams();
}

// 点击“设置日程”时展开或收起管理面板
examManageBtn.addEventListener("click", function () {
  const open = examCard.classList.toggle("managing");
  examPanel.classList.toggle("hidden", !open);
  examManageBtn.textContent = open ? "收起设置" : "设置日程";
});

// 渲染考试日程列表和数量
function renderExams() {
  examCount.textContent = exams.length + " 个日程";
  if (exams.length === 0) {
    examList.innerHTML = "";
    examEmpty.classList.remove("hidden");
    return;
  }
  examEmpty.classList.add("hidden");
  let html = "";
  exams.forEach(function (exam) {
    html += `
      <li class="exam-item">
        <div class="exam-info">
          <span class="exam-name">${escapeHtml(exam.name)}</span>
          <span class="exam-time">目标时间：${escapeHtml(formatDateTimeText(new Date(exam.value)))}</span>
          <span class="exam-remain" data-id="${escapeHtml(exam.id)}"></span>
        </div>
        <button class="btn exam-delete" type="button" data-delete="${escapeHtml(exam.id)}">删除</button>
      </li>
    `;
  });
  examList.innerHTML = html;
  updateExamTimes();
}

// 刷新每条日程的剩余时间，每秒调用一次
function updateExamTimes() {
  examList.querySelectorAll(".exam-remain").forEach(function (el) {
    const exam = exams.find(function (item) { return item.id === el.dataset.id; });
    if (!exam) return;
    const diff = new Date(exam.value).getTime() - Date.now();
    if (diff > 0) {
      const totalSeconds = Math.floor(diff / 1000);
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;
      el.textContent = "还有 " + days + " 天 " + pad(hours) + " 时 " + pad(minutes) + " 分 " + pad(seconds) + " 秒";
      el.classList.remove("expired");
    } else {
      const passedDays = Math.floor((Date.now() - new Date(exam.value).getTime()) / 86400000);
      el.textContent = "已结束" + (passedDays > 0 ? "（已经过去 " + passedDays + " 天）" : "（就在今天）");
      el.classList.add("expired");
    }
  });
}

// 提交新增考试日程的表单
examForm.addEventListener("submit", function (event) {
  event.preventDefault();
  const name = examNameInput.value.trim();
  const value = examDateInput.value;
  if (!name) {
    examMsg.textContent = "请先填写考试名称";
    examNameInput.focus();
    return;
  }
  if (!value || isNaN(new Date(value).getTime())) {
    examMsg.textContent = "请选择考试时间";
    examDateInput.focus();
    return;
  }
  exams.push({ id: createId(), name: name, value: value });
  saveData(EXAMS_KEY, exams);
  examNameInput.value = "";
  examDateInput.value = "";
  examMsg.textContent = "";
  renderExams();
  renderStats();
});

// 点击日程列表里的删除按钮时删除日程
examList.addEventListener("click", function (event) {
  const btn = event.target.closest("[data-delete]");
  if (!btn) return;
  if (!window.confirm("确定删除这个考试日程吗？")) return;
  exams = exams.filter(function (item) { return item.id !== btn.dataset.delete; });
  saveData(EXAMS_KEY, exams);
  examMsg.textContent = "";
  renderExams();
  renderStats();
});

/* ---------- AI 问答 ---------- */
const askForm = document.getElementById("askForm");
const askInput = document.getElementById("askInput");
const askBtn = document.getElementById("askBtn");
const askMsg = document.getElementById("askMsg");
const askAnswer = document.getElementById("askAnswer");
let asking = false;

// 提交 AI 提问表单时调用后端接口
askForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  if (asking) return;
  const question = askInput.value.trim();
  if (!question) {
    setMessage(askMsg, "请先输入你的问题", true);
    askInput.focus();
    return;
  }
  asking = true;
  askBtn.disabled = true;
  askBtn.textContent = "思考中…";
  setMessage(askMsg, "正在思考，请稍等…", false);
  askAnswer.classList.add("hidden");
  askAnswer.textContent = "";
  try {
    const data = await postJson("/api/ask", { question: question });
    const answer = data.answer || "大模型没有返回内容。";
    askAnswer.textContent = answer;
    askAnswer.classList.remove("hidden");
    setMessage(askMsg, "", false);
    addAskHistory(question, answer);
  } catch (error) {
    setMessage(askMsg, error.message || "提问失败，请稍后再试", true);
  } finally {
    asking = false;
    askBtn.disabled = false;
    askBtn.textContent = "提问";
  }
});

/* AI 历史提问 */
const HISTORY_KEY = "syy-ask-history";
const historyList = document.getElementById("historyList");
const historyEmpty = document.getElementById("historyEmpty");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");
let askHistory = loadData(HISTORY_KEY, []);
if (!Array.isArray(askHistory)) askHistory = [];

// 渲染 AI 历史提问列表
function renderAskHistory() {
  if (askHistory.length === 0) {
    historyList.innerHTML = "";
    historyEmpty.classList.remove("hidden");
    return;
  }
  historyEmpty.classList.add("hidden");
  let html = "";
  askHistory.forEach(function (item, index) {
    html += `<li><button class="history-btn" type="button" data-index="${index}" title="${escapeHtml(item.question)}">${escapeHtml(item.question)}</button></li>`;
  });
  historyList.innerHTML = html;
}

// 新增一条 AI 问答历史：最新一条放在最前面，最多保留 10 条
function addAskHistory(question, answer) {
  askHistory.unshift({ question: question, answer: answer });
  if (askHistory.length > 10) askHistory = askHistory.slice(0, 10);
  saveData(HISTORY_KEY, askHistory);
  renderAskHistory();
}

// 点击历史提问时，回看对应的问题和回答
historyList.addEventListener("click", function (event) {
  const btn = event.target.closest("[data-index]");
  if (!btn) return;
  const item = askHistory[Number(btn.dataset.index)];
  if (!item) return;
  askInput.value = item.question;
  askAnswer.textContent = item.answer;
  askAnswer.classList.remove("hidden");
  setMessage(askMsg, "", false);
});

// 点击“清空”时删除全部 AI 历史提问
clearHistoryBtn.addEventListener("click", function () {
  askHistory = [];
  saveData(HISTORY_KEY, askHistory);
  renderAskHistory();
});

/* ---------- 学习资源 ---------- */
const resourceList = document.getElementById("resourceList");
const resourceCount = document.getElementById("resourceCount");
const resourceSearch = document.getElementById("resourceSearch");
const resourceEmpty = document.getElementById("resourceEmpty");

// 根据搜索词筛选网站：空格分开的多个关键词需要同时匹配
function getFilteredResources() {
  const keywords = resourceSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (keywords.length === 0) return RESOURCES;
  return RESOURCES.filter(function (item) {
    const haystack = [item.title, item.desc, item.tags.join(" ")].join(" ").toLowerCase();
    return keywords.every(function (keyword) { return haystack.includes(keyword); });
  });
}

// 渲染学习资源卡片
function renderResources() {
  const filtered = getFilteredResources();
  resourceCount.textContent = "共 " + RESOURCES.length + " 个网站" + (filtered.length === RESOURCES.length ? "" : " · 当前显示 " + filtered.length + " 个");
  let html = "";
  filtered.forEach(function (item) {
    const tags = item.tags.map(function (tag) {
      return `<span class="tag">${escapeHtml(tag)}</span>`;
    }).join("");
    html += `
      <li>
        <a class="resource-item" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">
          <div class="resource-top">
            <img class="resource-icon" src="${escapeHtml(item.icon)}" alt="" loading="lazy">
            <span class="resource-title">${escapeHtml(item.title)}</span>
            <span class="resource-arrow">↗</span>
          </div>
          <p class="resource-desc">${escapeHtml(item.desc)}</p>
          <div class="resource-tags">${tags}</div>
        </a>
      </li>
    `;
  });
  resourceList.innerHTML = html;
  resourceEmpty.classList.toggle("hidden", filtered.length > 0);
}

resourceSearch.addEventListener("input", renderResources);

/* ---------- 近日热点 ---------- */
const newsList = document.getElementById("newsList");
const newsMeta = document.getElementById("newsMeta");
const newsEmpty = document.getElementById("newsEmpty");
const newsRefreshBtn = document.getElementById("newsRefreshBtn");
let newsItems = [];
let newsLoaded = false;
let newsLoading = false;

// 把发布时间变成“12月25日 17:16”这种短格式
function formatNewsTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const year = date.getFullYear() === now.getFullYear() ? "" : date.getFullYear() + "年";
  return year + (date.getMonth() + 1) + "月" + date.getDate() + "日 " + pad(date.getHours()) + ":" + pad(date.getMinutes());
}

// 渲染科技热点列表
function renderNews() {
  if (newsItems.length === 0) newsEmpty.textContent = "暂时没有获取到热点，稍后再试试。";
  let html = "";
  newsItems.forEach(function (item) {
    html += `
      <li class="news-item">
        <a class="news-link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">
          <div class="news-top">
            <span class="news-source">${escapeHtml(item.source)}</span>
            <span class="news-date">${escapeHtml(formatNewsTime(item.published))}</span>
          </div>
          <h3 class="news-title">${escapeHtml(item.title)}</h3>
          <p class="news-summary">${escapeHtml(item.summary || "点击查看原文详情。")}</p>
          <span class="news-more">阅读原文 <span class="news-arrow">↗</span></span>
        </a>
      </li>`;
  });
  newsList.innerHTML = html;
  newsEmpty.classList.toggle("hidden", newsItems.length > 0);
}

// 从后端读取热点；force 为 true 时忽略后端缓存重新抓取
async function loadNews(force) {
  if (newsLoading || (newsLoaded && !force)) return;
  newsLoading = true;
  newsRefreshBtn.disabled = true;
  newsRefreshBtn.textContent = "刷新中…";
  newsMeta.textContent = "正在获取科技热点…";
  try {
    const data = await requestJson("/api/news" + (force ? "?force=1" : ""));
    newsItems = Array.isArray(data.items) ? data.items : [];
    newsLoaded = true;
    renderNews();
    const time = data.updated_at ? formatNewsTime(data.updated_at) : "";
    newsMeta.textContent = newsItems.length ? "更新于 " + time + (data.stale ? " · 离线快照" : " · 实时") : "暂时没有热点";
  } catch (error) {
    newsMeta.textContent = error.message || "加载失败";
    if (newsItems.length === 0) {
      newsEmpty.textContent = "暂时取不到科技热点，请稍后点“刷新”重试。";
      newsEmpty.classList.remove("hidden");
    }
  } finally {
    newsLoading = false;
    newsRefreshBtn.disabled = false;
    newsRefreshBtn.textContent = "刷新";
  }
}

newsRefreshBtn.addEventListener("click", function () { loadNews(true); });

/* ---------- 记账本 ---------- */
const LEDGER_KEY = "syy-ledger";
const LEDGER_CATEGORIES = {
  expense: ["餐饮", "交通", "学习", "购物", "娱乐", "生活", "其他"],
  income: ["生活费", "奖学金", "兼职", "红包", "其他"],
};
const ledgerForm = document.getElementById("ledgerForm");
const ledgerTypeEl = document.getElementById("ledgerType");
const ledgerAmount = document.getElementById("ledgerAmount");
const ledgerCategory = document.getElementById("ledgerCategory");
const ledgerDate = document.getElementById("ledgerDate");
const ledgerNote = document.getElementById("ledgerNote");
const ledgerMsg = document.getElementById("ledgerMsg");
const ledgerExpenseTotal = document.getElementById("ledgerExpenseTotal");
const ledgerIncomeTotal = document.getElementById("ledgerIncomeTotal");
const ledgerBalanceTotal = document.getElementById("ledgerBalanceTotal");
const ledgerCount = document.getElementById("ledgerCount");
const ledgerFilters = document.getElementById("ledgerFilters");
const ledgerList = document.getElementById("ledgerList");
const ledgerEmpty = document.getElementById("ledgerEmpty");
let ledgerType = "expense";
let ledgerFilter = "all";
let ledgerRecords = loadData(LEDGER_KEY, []);
if (!Array.isArray(ledgerRecords)) ledgerRecords = [];

// 金额统一显示成 ¥1,234.50，负数把负号放到前面
function formatMoney(amount) {
  const number = Number(amount) || 0;
  const sign = number < 0 ? "-" : "";
  return sign + "¥" + Math.abs(number).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatLedgerDate(value) {
  const parts = String(value || "").split("-");
  if (parts.length !== 3) return value || "";
  return parts[0] + "年" + Number(parts[1]) + "月" + Number(parts[2]) + "日";
}

function renderLedgerCategories() {
  const categories = LEDGER_CATEGORIES[ledgerType] || [];
  ledgerCategory.innerHTML = categories.map(function (category) {
    return `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`;
  }).join("");
}

function setLedgerType(type) {
  if (type !== "expense" && type !== "income") return;
  ledgerType = type;
  ledgerTypeEl.querySelectorAll(".ledger-type-btn").forEach(function (btn) {
    btn.classList.toggle("active", btn.dataset.type === ledgerType);
  });
  renderLedgerCategories();
}

// 重算收支合计并渲染明细，筛选按钮只影响列表，不影响顶部合计
function renderLedger() {
  let expense = 0;
  let income = 0;
  ledgerRecords.forEach(function (item) {
    const amount = Number(item.amount) || 0;
    if (item.type === "income") income += amount;
    else expense += amount;
  });
  const balance = income - expense;
  ledgerExpenseTotal.textContent = formatMoney(expense);
  ledgerIncomeTotal.textContent = formatMoney(income);
  ledgerBalanceTotal.textContent = formatMoney(balance);
  ledgerBalanceTotal.classList.toggle("negative", balance < 0);

  const filtered = ledgerRecords.filter(function (item) {
    return ledgerFilter === "all" || item.type === ledgerFilter;
  }).sort(function (a, b) {
    if (a.date !== b.date) return String(b.date).localeCompare(String(a.date));
    return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
  });

  const emptyText = {
    all: "还没有记账记录，先记一笔吧。",
    expense: "还没有支出记录。",
    income: "还没有收入记录。",
  };
  ledgerCount.textContent = "共 " + filtered.length + " 笔";
  ledgerEmpty.textContent = emptyText[ledgerFilter];
  ledgerEmpty.classList.toggle("hidden", filtered.length > 0);
  let html = "";
  filtered.forEach(function (item) {
    const isIncome = item.type === "income";
    const sign = isIncome ? "+" : "-";
    html += `<li class="ledger-item">
      <div class="ledger-item-main">
        <span class="ledger-cat">${escapeHtml(item.category || "其他")}</span>
        <div class="ledger-info">
          <p class="ledger-note">${escapeHtml(item.note || "未填写备注")}</p>
          <p class="ledger-date">${escapeHtml(formatLedgerDate(item.date))}</p>
        </div>
      </div>
      <div class="ledger-side">
        <span class="ledger-value ${isIncome ? "income" : "expense"}">${sign}${formatMoney(item.amount)}</span>
        <button class="btn ledger-delete" type="button" data-delete="${escapeHtml(item.id)}">删除</button>
      </div>
    </li>`;
  });
  ledgerList.innerHTML = html;
  ledgerFilters.querySelectorAll(".btn").forEach(function (btn) {
    btn.classList.toggle("active", btn.dataset.filter === ledgerFilter);
  });
}

function initLedger() {
  ledgerDate.value = getTodayKey();
  setLedgerType(ledgerType);
  renderLedger();
}

ledgerTypeEl.addEventListener("click", function (event) {
  const btn = event.target.closest("[data-type]");
  if (btn) setLedgerType(btn.dataset.type);
});

ledgerFilters.addEventListener("click", function (event) {
  const btn = event.target.closest("[data-filter]");
  if (!btn) return;
  ledgerFilter = btn.dataset.filter;
  renderLedger();
});

ledgerForm.addEventListener("submit", function (event) {
  event.preventDefault();
  const amount = Number(ledgerAmount.value);
  if (!Number.isFinite(amount) || amount <= 0) {
    setMessage(ledgerMsg, "请输入大于 0 的金额", true);
    ledgerAmount.focus();
    return;
  }
  if (amount > 9999999) {
    setMessage(ledgerMsg, "单笔金额不能超过 9999999 元", true);
    ledgerAmount.focus();
    return;
  }
  ledgerRecords.push({
    id: createId(),
    type: ledgerType,
    amount: Math.round(amount * 100) / 100,
    category: ledgerCategory.value || "其他",
    note: ledgerNote.value.trim(),
    date: ledgerDate.value || getTodayKey(),
    createdAt: Date.now(),
  });
  saveData(LEDGER_KEY, ledgerRecords);
  ledgerAmount.value = "";
  ledgerNote.value = "";
  ledgerDate.value = getTodayKey();
  ledgerFilter = "all";
  setMessage(ledgerMsg, "", false);
  renderLedger();
  ledgerAmount.focus();
});

ledgerList.addEventListener("click", function (event) {
  const btn = event.target.closest("[data-delete]");
  if (!btn) return;
  if (!window.confirm("确定删除这笔记录吗？")) return;
  ledgerRecords = ledgerRecords.filter(function (item) { return item.id !== btn.dataset.delete; });
  saveData(LEDGER_KEY, ledgerRecords);
  renderLedger();
  setMessage(ledgerMsg, "", false);
});

/* ---------- 待办事项 ---------- */
const TODO_KEY = "syy-todos";
const todoForm = document.getElementById("todoForm");
const todoInput = document.getElementById("todoInput");
const todoMsg = document.getElementById("todoMsg");
const todoFilters = document.getElementById("todoFilters");
const todoList = document.getElementById("todoList");
const todoEmpty = document.getElementById("todoEmpty");
let todos = loadData(TODO_KEY, []);
if (!Array.isArray(todos)) todos = [];
let todoFilter = "all";

// 渲染待办事项列表，并根据当前筛选条件过滤
function renderTodos() {
  const filtered = todos.filter(function (item) {
    if (todoFilter === "active") return !item.done;
    if (todoFilter === "done") return item.done;
    return true;
  });
  const emptyText = { all: "还没有待办事项。", active: "没有未完成的待办。", done: "还没有完成的待办。" };
  todoEmpty.textContent = emptyText[todoFilter];
  todoEmpty.classList.toggle("hidden", filtered.length > 0);
  let html = "";
  filtered.forEach(function (item) {
    html += `
      <li class="todo-item${item.done ? " done" : ""}">
        <label class="todo-check">
          <input type="checkbox" data-toggle="${escapeHtml(item.id)}" ${item.done ? "checked" : ""}>
          <span class="todo-text">${escapeHtml(item.text)}</span>
        </label>
        <button class="btn todo-delete" type="button" data-delete="${escapeHtml(item.id)}">删除</button>
      </li>`;
  });
  todoList.innerHTML = html;
  todoFilters.querySelectorAll(".btn").forEach(function (btn) {
    btn.classList.toggle("active", btn.dataset.filter === todoFilter);
  });
}

// 提交新增待办的表单
todoForm.addEventListener("submit", function (event) {
  event.preventDefault();
  const text = todoInput.value.trim();
  if (!text) {
    todoMsg.textContent = "请输入待办内容";
    todoInput.focus();
    return;
  }
  todos.push({ id: createId(), text: text, done: false });
  todoMsg.textContent = "";
  todoInput.value = "";
  saveData(TODO_KEY, todos);
  renderTodos();
  renderStats();
});

// 勾选或取消勾选待办时的处理
todoList.addEventListener("change", function (event) {
  const box = event.target.closest("[data-toggle]");
  if (!box) return;
  const item = todos.find(function (todo) { return todo.id === box.dataset.toggle; });
  if (!item) return;
  item.done = box.checked;
  saveData(TODO_KEY, todos);
  renderTodos();
  renderStats();
});

// 点击待办删除按钮时删除对应待办
todoList.addEventListener("click", function (event) {
  const btn = event.target.closest("[data-delete]");
  if (!btn) return;
  todos = todos.filter(function (todo) { return todo.id !== btn.dataset.delete; });
  saveData(TODO_KEY, todos);
  renderTodos();
  renderStats();
});

// 点击待办筛选按钮时切换筛选条件
todoFilters.addEventListener("click", function (event) {
  const btn = event.target.closest("[data-filter]");
  if (!btn) return;
  todoFilter = btn.dataset.filter;
  renderTodos();
});

/* ---------- 学习统计 ---------- */
const statsWordsEl = document.getElementById("statsWords");
const statsWordsSubEl = document.getElementById("statsWordsSub");
const statsTodosEl = document.getElementById("statsTodos");
const statsExamsEl = document.getElementById("statsExams");

// 刷新仪表盘上的学习统计：已学单词、待办和考试日程
async function renderStats() {
  const doneTodos = todos.filter(function (item) { return item.done; }).length;
  statsTodosEl.textContent = doneTodos + "/" + todos.length;
  statsExamsEl.textContent = exams.length;
  try {
    const data = await requestJson("/api/stats");
    const cet = data.cet6 || { total: 0, learned: 0 };
    const kaoyan = data.kaoyan || { total: 0, learned: 0 };
    statsWordsEl.textContent = cet.learned + kaoyan.learned;
    statsWordsSubEl.textContent = "六级 " + cet.learned + "/" + cet.total + " · 考研 " + kaoyan.learned + "/" + kaoyan.total;
  } catch (error) {
    statsWordsEl.textContent = "--";
    statsWordsSubEl.textContent = "后端未连接";
  }
}

/* ---------- 模型名称 ---------- */
// 读取后端配置的当前模型名称并显示在 AI 问答页
async function loadModelName() {
  try {
    const data = await requestJson("/api/model");
    document.getElementById("aiModel").textContent = "当前模型：" + (data.model || "未配置");
  } catch (error) {
    document.getElementById("aiModel").textContent = "当前模型：未配置";
  }
}

/* ---------- 备忘录 ---------- */
const MEMO_KEY = "syy-memo";
const memoEditorCard = document.getElementById("memoEditorCard");
const memoForm = document.getElementById("memoForm");
const memoFormTitle = document.getElementById("memoFormTitle");
const memoToday = document.getElementById("memoToday");
const memoTitle = document.getElementById("memoTitle");
const memoContent = document.getElementById("memoContent");
const memoCharCount = document.getElementById("memoCharCount");
const memoCancelBtn = document.getElementById("memoCancelBtn");
const memoSaveBtn = document.getElementById("memoSaveBtn");
const memoMsg = document.getElementById("memoMsg");
const memoCount = document.getElementById("memoCount");
const memoList = document.getElementById("memoList");
const memoEmpty = document.getElementById("memoEmpty");
let memos = loadData(MEMO_KEY, []);
if (!Array.isArray(memos)) memos = [];
// 旧版“记日记”的数据只迁移一次，搬到新 key 后删掉旧 key
const LEGACY_MEMO_KEY = "syy-diary";
if (memos.length === 0) {
  const legacyMemos = loadData(LEGACY_MEMO_KEY, []);
  if (Array.isArray(legacyMemos) && legacyMemos.length > 0) {
    memos = legacyMemos;
    try {
      localStorage.setItem(MEMO_KEY, JSON.stringify(memos));
      localStorage.removeItem(LEGACY_MEMO_KEY);
    } catch (error) {
      saveData(MEMO_KEY, memos);
    }
  }
}
let editingMemoId = null;

// 把当前日期写到备忘录编辑区标题右侧
function updateMemoToday() {
  const now = new Date();
  memoToday.textContent = now.getFullYear() + "年" + (now.getMonth() + 1) + "月" + now.getDate() + "日";
}

// 实时更新备忘录正文的字数提示
function updateMemoCharCount() {
  memoCharCount.textContent = memoContent.value.length + " / 2000";
}

// 清空编辑区并回到“写备忘录”状态
function resetMemoForm() {
  editingMemoId = null;
  memoForm.reset();
  memoFormTitle.textContent = "写一条备忘录";
  memoSaveBtn.textContent = "保存备忘录";
  memoCancelBtn.classList.add("hidden");
  updateMemoCharCount();
}

// 渲染备忘录列表，并同步日期和侧栏卡片提示
function renderMemo() {
  updateMemoToday();
  memoCount.textContent = "共 " + memos.length + " 条";
  const sorted = memos.slice().sort(function (a, b) { return b.createdAt - a.createdAt; });
  let html = "";
  sorted.forEach(function (item) {
    html += `<li class="memo-item">
      <div class="memo-item-head">
        <h3 class="memo-item-title">${escapeHtml(item.title || "无标题备忘录")}</h3>
        <span class="hint">${escapeHtml(formatDateTimeText(new Date(item.createdAt)))}</span>
      </div>
      <p class="memo-item-content">${escapeHtml(item.content)}</p>
      <div class="memo-item-actions">
        <button class="btn" type="button" data-edit="${escapeHtml(item.id)}">编辑</button>
        <button class="btn" type="button" data-delete="${escapeHtml(item.id)}">删除</button>
      </div>
    </li>`;
  });
  memoList.innerHTML = html;
  memoEmpty.classList.toggle("hidden", memos.length > 0);
}

// 进入备忘录条目编辑状态
function editMemo(id) {
  const item = memos.find(function (entry) { return entry.id === id; });
  if (!item) return;
  editingMemoId = item.id;
  memoTitle.value = item.title;
  memoContent.value = item.content;
  memoFormTitle.textContent = "编辑备忘录";
  memoSaveBtn.textContent = "更新备忘录";
  memoCancelBtn.classList.remove("hidden");
  updateMemoCharCount();
  setMessage(memoMsg, "", false);
  memoEditorCard.scrollIntoView({ behavior: "smooth", block: "start" });
  memoTitle.focus();
}

// 初始化备忘录页并渲染已有记录
function initMemo() {
  renderMemo();
  updateMemoCharCount();
}

// 保存新备忘录或更新正在编辑的备忘录
memoForm.addEventListener("submit", function (event) {
  event.preventDefault();
  const content = memoContent.value.trim();
  if (!content) {
    setMessage(memoMsg, "请先写点备忘录内容", true);
    memoContent.focus();
    return;
  }
  const title = memoTitle.value.trim() || "无标题备忘录";
  const now = Date.now();
  if (editingMemoId) {
    const item = memos.find(function (entry) { return entry.id === editingMemoId; });
    if (item) {
      item.title = title;
      item.content = content;
      item.updatedAt = now;
    }
  } else {
    memos.push({ id: createId(), title: title, content: content, createdAt: now, updatedAt: now });
  }
  saveData(MEMO_KEY, memos);
  resetMemoForm();
  renderMemo();
  setMessage(memoMsg, "", false);
});

memoContent.addEventListener("input", updateMemoCharCount);

memoCancelBtn.addEventListener("click", function () {
  resetMemoForm();
  setMessage(memoMsg, "", false);
});

// 点击备忘录列表里的编辑或删除按钮
memoList.addEventListener("click", function (event) {
  const editBtn = event.target.closest("[data-edit]");
  if (editBtn) {
    editMemo(editBtn.dataset.edit);
    return;
  }
  const deleteBtn = event.target.closest("[data-delete]");
  if (!deleteBtn) return;
  if (!window.confirm("确定删除这条备忘录吗？")) return;
  memos = memos.filter(function (item) { return item.id !== deleteBtn.dataset.delete; });
  if (editingMemoId === deleteBtn.dataset.delete) resetMemoForm();
  saveData(MEMO_KEY, memos);
  renderMemo();
  setMessage(memoMsg, "", false);
});

/* ---------- 页面初始化 ---------- */
initPomodoro();
initExams();
renderResources();
renderAskHistory();
renderTodos();
loadModelName();
initLedger();
initMemo();
updateClock();
// 每秒执行一次：刷新时钟和考试日程倒计时
setInterval(function () {
  updateClock();
  updateExamTimes();
}, 1000);
showView();
