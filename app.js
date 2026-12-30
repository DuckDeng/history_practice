(function () {
  'use strict';

  var BANK = window.QUESTION_BANK || [];
  var byId = {};
  BANK.forEach(function (q) { byId[q.id] = q; });

  var CHAPTERS = ['第一、二章', '第三、四章', '第五、六章', '第七、八章', '第九、十章'];
  var TYPE_NAME = { single: '单选题', multi: '多选题', judge: '判断题' };
  var TYPE_CLASS = { single: '', multi: 'multi', judge: 'judge' };
  var STORE_KEY = 'gyfx_v1';

  var store = loadStore();
  var state = null;

  /* ---------------- 存储 ---------------- */
  function loadStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        return {
          stats: s.stats || { seen: {}, right: {} },
          wrong: Array.isArray(s.wrong) ? s.wrong : [],
          session: s.session || null
        };
      }
    } catch (e) { /* ignore */ }
    return { stats: { seen: {}, right: {} }, wrong: [], session: null };
  }
  function saveStore() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) { /* ignore */ }
  }
  function saveSession() {
    if (state && !state.done) {
      store.session = {
        mode: state.mode, title: state.title, ids: state.ids, baseIds: state.baseIds,
        idx: state.idx, results: state.results, score: state.score,
        answered: state.answered, startTs: state.startTs
      };
    } else {
      store.session = null;
    }
    saveStore();
  }
  function addWrong(id) {
    if (store.wrong.indexOf(id) === -1) store.wrong.push(id);
  }
  function removeWrong(id) {
    var i = store.wrong.indexOf(id);
    if (i > -1) store.wrong.splice(i, 1);
  }

  /* ---------------- 工具 ---------------- */
  function $(id) { return document.getElementById(id); }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtTime(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(s / 60);
    var r = s % 60;
    if (m >= 60) {
      var h = Math.floor(m / 60);
      return h + ':' + String(m % 60).padStart(2, '0') + ':' + String(r).padStart(2, '0');
    }
    return m + ':' + String(r).padStart(2, '0');
  }
  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }
  function showScreen(name) {
    ['home', 'quiz', 'result'].forEach(function (n) {
      $('screen-' + n).classList.toggle('active', n === name);
    });
    window.scrollTo(0, 0);
  }
  function isCorrect(q, picked) {
    if (q.type === 'judge') return picked.length === 1 && picked[0] === q.answer;
    var ans = q.answer.split('');
    var p = picked.slice().sort();
    if (ans.length !== p.length) return false;
    for (var i = 0; i < ans.length; i++) if (ans[i] !== p[i]) return false;
    return true;
  }
  function answerText(q, keys) {
    if (!keys || !keys.length) return '未作答';
    if (q.type === 'judge') return keys[0] === 'true' ? '正确' : '错误';
    var map = {};
    q.options.forEach(function (o) { map[o.key] = o.text; });
    var sorted = keys.slice().sort();
    return sorted.join('、') + '（' + sorted.map(function (k) { return map[k] || ''; }).join('；') + '）';
  }

  /* ---------------- 首页 ---------------- */
  function renderHome() {
    var total = BANK.length;
    var seen = Object.keys(store.stats.seen).filter(function (id) { return !!byId[id]; }).length;
    var right = Object.keys(store.stats.right).filter(function (id) { return !!byId[id] && store.stats.right[id]; }).length;
    var acc = seen ? Math.round(right / seen * 100) + '%' : '—';
    var wrongCount = store.wrong.filter(function (id) { return !!byId[id]; }).length;

    $('hero-total').textContent = total;
    $('all-count').textContent = total;
    $('home-stats').innerHTML =
      '<div class="stat"><b>' + total + '</b><span>题库总数</span></div>' +
      '<div class="stat"><b>' + seen + '</b><span>已练题数</span></div>' +
      '<div class="stat"><b>' + acc + '</b><span>历史正确率</span></div>' +
      '<div class="stat"><b>' + wrongCount + '</b><span>错题本</span></div>';

    /* 继续上次 */
    var box = $('resume-box');
    var s = store.session;
    var sIds = (s && s.ids) ? s.ids.filter(function (id) { return !!byId[id]; }) : [];
    if (s && sIds.length && s.idx < sIds.length) {
      var sIdx = Math.min(s.idx, sIds.length - 1);
      box.innerHTML =
        '<div class="resume-box">' +
          '<div class="resume-text"><b>' + esc(s.title) + '</b>进度：第 ' + (sIdx + 1) + ' / ' + sIds.length + ' 题 · 已得 ' + s.score + ' 分</div>' +
          '<button id="btn-resume">继续</button>' +
          '<button class="resume-close" id="btn-drop-session" aria-label="放弃">×</button>' +
        '</div>';
      $('btn-resume').onclick = function () { resumeSession(); };
      $('btn-drop-session').onclick = function () { store.session = null; saveStore(); renderHome(); };
    } else {
      box.innerHTML = '';
    }

    /* 章节卡片 */
    var grid = $('chapter-grid');
    grid.innerHTML = '';
    CHAPTERS.forEach(function (ch) {
      var qs = BANK.filter(function (q) { return q.ch === ch; });
      var seenCh = 0, rightCh = 0;
      qs.forEach(function (q) {
        if (store.stats.seen[q.id]) seenCh++;
        if (store.stats.right[q.id]) rightCh++;
      });
      var pct = qs.length ? Math.round(seenCh / qs.length * 100) : 0;
      var card = document.createElement('button');
      card.className = 'chapter-card';
      card.innerHTML =
        '<div class="ch-name">' + esc(ch) + '</div>' +
        '<div class="ch-sub">共 ' + qs.length + ' 题 · 已练 ' + seenCh + ' 题</div>' +
        '<div class="ch-bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="ch-foot"><span>' + (seenCh ? '正确率 ' + Math.round(rightCh / seenCh * 100) + '%' : '尚未开始') + '</span><span class="ch-go">开始练习 ›</span></div>';
      card.onclick = function () { startChapter(ch); };
      grid.appendChild(card);
    });

    $('wrong-sub').textContent = wrongCount ? ('当前有 ' + wrongCount + ' 道错题，答对后自动移出') : '暂无错题';
  }

  /* ---------------- 开始/恢复 ---------------- */
  function makeTitle(base) {
    var random = $('shuffle-toggle').checked;
    return base + (random ? ' · 随机' : '');
  }
  function startQuiz(mode, title, ids) {
    if (!ids || !ids.length) { toast('没有可练习的题目'); return; }
    var list = ids.slice();
    if (mode === 'random' || (mode !== 'wrong' && $('shuffle-toggle').checked)) {
      shuffle(list);
    }
    state = {
      mode: mode, title: title, ids: list, baseIds: ids.slice(),
      idx: 0, results: {}, score: 0, answered: 0,
      startTs: Date.now(), done: false, picked: []
    };
    saveSession();
    showScreen('quiz');
    renderQuestion();
  }
  function startChapter(ch) {
    var ids = BANK.filter(function (q) { return q.ch === ch; }).map(function (q) { return q.id; });
    var random = $('shuffle-toggle').checked;
    startQuiz(random ? 'random' : 'chapter', '纲要复习' + ch + (random ? ' · 随机' : ' · 顺序'), ids);
  }
  function resumeSession() {
    var s = store.session;
    if (!s || !s.ids || !s.ids.length) { toast('没有可恢复的练习'); return; }
    /* 题库合并后可能已移除部分旧题，恢复时过滤掉失效题号 */
    var validIds = s.ids.filter(function (id) { return !!byId[id]; });
    if (!validIds.length) {
      store.session = null; saveStore(); renderHome();
      toast('上次的练习已结束，请重新选择');
      return;
    }
    var results = {};
    Object.keys(s.results || {}).forEach(function (id) { if (byId[id]) results[id] = s.results[id]; });
    var answered = 0, score = 0;
    Object.keys(results).forEach(function (id) { answered++; if (results[id].correct) score++; });
    var idx = Math.min(s.idx || 0, validIds.length - 1);
    state = {
      mode: s.mode, title: s.title, ids: validIds, baseIds: (s.baseIds || validIds).filter(function (id) { return !!byId[id]; }),
      idx: idx, results: results, score: score,
      answered: answered, startTs: s.startTs || Date.now(), done: false, picked: []
    };
    showScreen('quiz');
    renderQuestion();
  }

  /* ---------------- 答题 ---------------- */
  function currentQ() {
    if (!state) return null;
    return byId[state.ids[state.idx]] || null;
  }

  function renderQuestion() {
    var q = currentQ();
    if (!q) { finish(); return; }
    var res = state.results[q.id];
    var n = state.ids.length;
    var answeredHere = !!res;

    $('quiz-title').textContent = state.title;
    $('quiz-sub').textContent = '第 ' + (state.idx + 1) + ' / ' + n + ' 题';
    $('quiz-score').textContent = state.score;
    $('progress-bar').style.width = Math.round(((state.idx + (answeredHere ? 1 : 0)) / n) * 100) + '%';

    $('q-type').textContent = TYPE_NAME[q.type] || '题目';
    $('q-type').className = 'badge ' + (TYPE_CLASS[q.type] || '');
    $('q-chapter').textContent = '纲要复习' + q.ch + ' · 第 ' + q.num + ' 题';
    $('q-stem').textContent = q.stem;

    renderOptions(q, res);
    renderFeedback(q, res);
    renderBottom(q, res);
    window.scrollTo(0, 0);
  }

  function renderOptions(q, res) {
    var wrap = $('q-options');
    wrap.innerHTML = '';
    var picked = res ? res.picked : state.picked;
    var locked = !!res;
    wrap.classList.toggle('locked', locked);

    q.options.forEach(function (o) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'opt';
      btn.dataset.key = o.key;
      var isPicked = picked.indexOf(o.key) > -1;
      var isCorrectKey = q.type === 'judge' ? (o.key === q.answer) : (q.answer.indexOf(o.key) > -1);

      if (locked) {
        if (isCorrectKey) btn.classList.add('correct');
        if (isPicked && !isCorrectKey) btn.classList.add('wrong');
        if (isPicked && isCorrectKey) btn.classList.add('selected');
      } else if (isPicked) {
        btn.classList.add('selected');
      }

      var keyLabel = o.key;
      if (q.type === 'judge') keyLabel = o.key === 'true' ? '✓' : '✗';

      var mark = '';
      if (locked) {
        if (isCorrectKey) mark = '✓ 正确答案';
        else if (isPicked) mark = '✗ 你的选择';
      }

      btn.innerHTML =
        '<span class="key">' + esc(keyLabel) + '</span>' +
        '<span class="txt">' + esc(o.text) + '</span>' +
        '<span class="mark">' + mark + '</span>';

      if (!locked) {
        btn.onclick = function () { handleOption(o.key); };
      }
      wrap.appendChild(btn);
    });
  }

  function renderFeedback(q, res) {
    var fb = $('q-feedback');
    if (!res) {
      fb.className = 'feedback';
      fb.innerHTML = '';
      return;
    }
    var ok = res.correct;
    var html = '';
    html += '<div class="fb-head">' + (ok ? '✅ 回答正确！' : '❌ 回答错误') + '</div>';
    html += '<div class="fb-rows">';
    html += '<div class="fb-row"><span class="lbl">正确答案：</span><span class="val good">' + esc(answerText(q, q.type === 'judge' ? [q.answer] : q.answer.split(''))) + '</span></div>';
    if (!ok) {
      html += '<div class="fb-row"><span class="lbl">你的答案：</span><span class="val bad">' + esc(answerText(q, res.picked)) + '</span></div>';
    }
    html += '</div>';
    html += '<div class="fb-explain"><b>解析</b>' + esc(q.explain || '暂无解析') + '</div>';
    fb.className = 'feedback show ' + (ok ? 'ok' : 'bad');
    fb.innerHTML = html;
  }

  function renderBottom(q, res) {
    var btnMain = $('btn-main');
    var btnPrev = $('btn-prev');
    var btnNext = $('btn-next');
    var hint = $('bottom-hint');
    var isLast = state.idx === state.ids.length - 1;

    btnPrev.disabled = state.idx === 0;
    btnPrev.onclick = goPrev;

    if (res) {
      btnMain.hidden = true;
      btnMain.onclick = null;
      btnNext.classList.remove('secondary');
      btnNext.textContent = isLast ? '查看结果' : '下一题 ›';
      btnNext.onclick = goNext;
      hint.textContent = isLast ? '已是最后一题，点击「查看结果」查看本次成绩' : '答完一题看解析；也可随时用「上一题 / 下一题」回看或跳过';
    } else if (q.type === 'multi') {
      btnMain.hidden = false;
      btnMain.disabled = state.picked.length === 0;
      btnMain.textContent = '确认答案';
      btnMain.onclick = function () { submitAnswer(state.picked.slice()); };
      btnNext.classList.add('secondary');
      btnNext.textContent = isLast ? '查看结果' : '下一题 ›';
      btnNext.onclick = goNext;
      hint.textContent = '多选题：选好后点「确认答案」（A-F 选择，Enter 确认），也可先跳到下一题';
    } else {
      btnMain.hidden = true;
      btnMain.onclick = null;
      btnNext.classList.remove('secondary');
      btnNext.textContent = isLast ? '查看结果' : '下一题 ›';
      btnNext.onclick = goNext;
      hint.textContent = q.type === 'judge'
        ? '判断题：点「正确 / 错误」作答，选完即看解析；也可直接点「下一题」跳过（1/T 正确，2/F 错误，← → 翻题）'
        : '单选题：点选项作答，选完即看解析；也可直接点「下一题」跳过（A-D 选择，← → 翻题）';
    }
  }

  function goPrev() {
    if (!state || state.idx <= 0) return;
    state.idx -= 1;
    state.picked = [];
    saveSession();
    renderQuestion();
  }

  function goNext() {
    if (!state) return;
    if (state.idx >= state.ids.length - 1) { finish(); return; }
    state.idx += 1;
    state.picked = [];
    saveSession();
    renderQuestion();
  }

  function handleOption(key) {
    var q = currentQ();
    if (!q) return;
    if (state.results[q.id]) return; // 已作答
    if (q.type === 'multi') {
      var i = state.picked.indexOf(key);
      if (i > -1) state.picked.splice(i, 1); else state.picked.push(key);
      renderOptions(q, null);
      renderBottom(q, null);
    } else {
      submitAnswer([key]);
    }
  }

  function submitAnswer(picked) {
    var q = currentQ();
    if (!q || state.results[q.id]) return;
    if (!picked.length) { toast('请先选择答案'); return; }
    var correct = isCorrect(q, picked);
    state.results[q.id] = { picked: picked.slice(), correct: correct };
    state.answered += 1;
    if (correct) state.score += 1;

    store.stats.seen[q.id] = 1;
    if (correct) {
      store.stats.right[q.id] = 1;
      removeWrong(q.id);
    } else {
      store.stats.right[q.id] = 0;
      addWrong(q.id);
    }
    state.picked = [];
    saveSession();
    renderQuestion();
    var fb = $('q-feedback');
    if (fb && fb.scrollIntoView) {
      setTimeout(function () { fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 40);
    }
  }

  function nextQuestion() {
    goNext();
  }

  /* ---------------- 答题卡（所有题号） ---------------- */
  function renderSheet() {
    if (!state) return;
    var grid = $('sheet-grid');
    grid.innerHTML = '';
    var right = 0, wrong = 0;
    state.ids.forEach(function (id, i) {
      var r = state.results[id];
      var cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'sheet-cell';
      cell.textContent = String(i + 1);
      if (r) {
        if (r.correct) { cell.classList.add('correct'); right++; }
        else { cell.classList.add('wrong'); wrong++; }
      }
      if (i === state.idx) cell.classList.add('current');
      cell.onclick = function () { jumpTo(i); };
      grid.appendChild(cell);
    });
    var total = state.ids.length;
    var answered = right + wrong;
    $('sheet-progress').textContent = '共 ' + total + ' 题 · 已答 ' + answered + ' · 正确 ' + right + ' · 错误 ' + wrong;
    $('sheet-foot').innerHTML =
      '<span>正确 <b style="color:var(--green)">' + right + '</b> · 错误 <b style="color:var(--red)">' + wrong + '</b> · 未答 <b>' + (total - answered) + '</b></span>' +
      '<span class="sheet-tip">点击题号即可跳转；未作答的题会保留为未答</span>';
    /* 让当前题号出现在可见区域 */
    var cur = grid.querySelector('.current');
    if (cur) {
      var gr = grid.getBoundingClientRect();
      var cr = cur.getBoundingClientRect();
      if (cr.top < gr.top || cr.bottom > gr.bottom) {
        grid.scrollTop += (cr.top - gr.top) - gr.height / 2 + cr.height / 2;
      }
    }
  }

  function openSheet() {
    if (!state) return;
    $('sheet-mask').hidden = false;
    renderSheet();
  }

  function closeSheet() {
    $('sheet-mask').hidden = true;
  }

  function jumpTo(i) {
    if (!state) return;
    if (i < 0 || i >= state.ids.length) return;
    state.idx = i;
    state.picked = [];
    closeSheet();
    saveSession();
    renderQuestion();
  }

  /* ---------------- 结果 ---------------- */
  function finish() {
    state.done = true;
    store.session = null;
    saveStore();

    var total = state.ids.length;
    var answered = state.answered;
    var right = state.score;
    var wrong = answered - right;
    var acc = answered ? Math.round(right / answered * 100) : 0;
    var elapsed = Date.now() - state.startTs;

    $('result-title').textContent = state.title;
    $('result-score').textContent = right;
    $('result-total').textContent = '/ ' + total;
    $('result-sub').textContent = answered < total
      ? ('共 ' + total + ' 题，本次作答 ' + answered + ' 题')
      : ('共 ' + total + ' 题，全部完成');
    $('result-acc').textContent = acc + '%';
    $('result-right').textContent = right;
    $('result-wrong').textContent = wrong;
    $('result-time').textContent = fmtTime(elapsed);

    /* 错题回顾 */
    var wrongQs = [];
    state.ids.forEach(function (id) {
      var r = state.results[id];
      if (r && !r.correct) wrongQs.push({ q: byId[id], r: r });
    });
    var wrap = $('wrong-review-wrap');
    var list = $('wrong-list');
    if (wrongQs.length) {
      wrap.hidden = false;
      var html = '';
      wrongQs.forEach(function (item) {
        var q = item.q, r = item.r;
        html += '<div class="wrong-item">' +
          '<div class="wi-stem">[' + (TYPE_NAME[q.type] || '') + '] ' + esc(q.stem) + '</div>' +
          '<div class="wi-row"><span class="lbl">你的答案：</span><span class="bad">' + esc(answerText(q, r.picked)) + '</span></div>' +
          '<div class="wi-row"><span class="lbl">正确答案：</span><span class="good">' + esc(answerText(q, q.type === 'judge' ? [q.answer] : q.answer.split(''))) + '</span></div>' +
          '<div class="wi-expl"><b>解析：</b>' + esc(q.explain || '') + '</div>' +
          '</div>';
      });
      list.innerHTML = html;
    } else {
      wrap.hidden = true;
      list.innerHTML = '';
    }

    var btnReview = $('btn-review-wrong');
    if (wrongQs.length) {
      btnReview.hidden = false;
      btnReview.onclick = function () {
        startQuiz('wrong', '错题重做', wrongQs.map(function (x) { return x.q.id; }));
      };
    } else {
      btnReview.hidden = true;
    }
    $('btn-again').onclick = function () {
      if (state.mode === 'wrong') {
        startQuiz('wrong', '错题重做', state.baseIds);
      } else {
        startQuiz(state.mode, state.title, state.baseIds);
      }
    };
    $('btn-home').onclick = function () { state = null; renderHome(); showScreen('home'); };

    showScreen('result');
    renderHome();
  }

  /* ---------------- 事件绑定 ---------------- */
  function bind() {
    $('btn-all').onclick = function () {
      var ids = BANK.map(function (q) { return q.id; });
      var random = $('shuffle-toggle').checked;
      startQuiz(random ? 'random' : 'all', '全部题目' + (random ? ' · 随机' : ' · 顺序'), ids);
    };
    $('btn-wrong').onclick = function () {
      var ids = store.wrong.filter(function (id) { return !!byId[id]; });
      if (!ids.length) { toast('错题本还是空的，先去练习吧'); return; }
      startQuiz('wrong', '错题重做', ids);
    };
    $('btn-reset').onclick = function () {
      if (!confirm('确定清空本机的练习记录、错题本和未完成的进度吗？')) return;
      store = { stats: { seen: {}, right: {} }, wrong: [], session: null };
      saveStore();
      renderHome();
      toast('已清空本机记录');
    };
    $('btn-back').onclick = function () {
      saveSession();
      state = null;
      closeSheet();
      renderHome();
      showScreen('home');
    };
    $('btn-sheet').onclick = openSheet;
    $('sheet-close').onclick = closeSheet;
    $('sheet-mask').onclick = function (e) {
      if (e.target === $('sheet-mask')) closeSheet();
    };
  }

  document.addEventListener('keydown', function (e) {
    if (!$('screen-quiz').classList.contains('active')) return;
    var key = (e.key || '').toUpperCase();
    if (!$('sheet-mask').hidden) {
      if (key === 'ESCAPE') closeSheet();
      return;
    }
    var q = currentQ();
    if (!q) return;
    var res = state.results[q.id];
    if (key === 'ESCAPE') return;
    if (key === 'ARROWLEFT') { e.preventDefault(); goPrev(); return; }
    if (key === 'ARROWRIGHT') { e.preventDefault(); goNext(); return; }
    if (key === 'ENTER') {
      var b = $('btn-main');
      if (b && !b.hidden && !b.disabled) { e.preventDefault(); b.click(); return; }
      var nx = $('btn-next');
      if (nx) { e.preventDefault(); nx.click(); }
      return;
    }
    if (res) return;
    var idx = -1;
    if (q.type === 'judge') {
      if (key === '1' || key === 'T') idx = 0;
      else if (key === '2' || key === 'F') idx = 1;
    } else {
      idx = 'ABCDEF'.indexOf(key);
      if (idx < 0 && key >= '1' && key <= '6') idx = parseInt(key, 10) - 1;
    }
    if (idx >= 0 && idx < q.options.length) {
      e.preventDefault();
      handleOption(q.options[idx].key);
    }
  });

  /* ---------------- 启动 ---------------- */
  bind();
  renderHome();
  showScreen('home');

  /* 调试/扩展钩子（不影响正常使用） */
  window.__gyfx = {
    bank: BANK,
    startQuiz: startQuiz,
    getState: function () { return state; },
    openSheet: openSheet,
    jumpTo: jumpTo
  };
})();
