/* 四级词群通关 - 应用逻辑 */
(function () {
  'use strict';

  var DATA = window.VOCAB_DATA || { groups: [] };
  var GROUPS = DATA.groups || [];
  var STORE_KEY = 'cet4-vocab-progress-v1';

  var state = {
    group: null,
    round: 1,
    queue: [],
    idx: 0,
    correct: 0,
    wrong: [],
    answered: false,
    current: null,
    filterUnit: 0,
    search: '',
    seqGroup: null,
    seqIdx: 0,
    seqFilterUnit: 0,
    seqSearch: '',
    seqPickMode: false,
    seqAns: null
  };

  function $(id) { return document.getElementById(id); }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; }
    catch (e) { return {}; }
  }
  function saveProgress(p) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(p)); } catch (e) {}
  }
  function getRoundStat(gid, round) {
    var p = loadProgress();
    return (p[gid] && p[gid]['r' + round]) || null;
  }
  function setRoundStat(gid, round, score, total) {
    var p = loadProgress();
    if (!p[gid]) p[gid] = {};
    var old = p[gid]['r' + round];
    var acc = score / total;
    if (!old || acc > old.acc) p[gid]['r' + round] = { score: score, total: total, acc: acc, ts: Date.now() };
    saveProgress(p);
  }

  /* ---------- 错题本（本地持久化） ---------- */
  function wordKey(gid, word) { return gid + '|' + word; }

  function getWrongBookItems() {
    var p = loadProgress();
    var book = p._wrongBook || {};
    return Object.keys(book).map(function (k) { return book[k]; })
      .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  }

  function findTip(w) {
    if (w && w.tip) return w.tip;
    var g = GROUPS.filter(function (x) { return x.id === w.gid; })[0];
    if (!g) return '';
    var x = g.words.filter(function (y) { return y.w === w.w; })[0];
    return x ? (x.tip || '') : '';
  }

  // 答错收入错题本；答对累计一次，累计 3 次后自动移出。返回本次是否被移出。
  function updateWrongBook(gid, gname, w, ok) {
    var p = loadProgress();
    if (!p._wrongBook || typeof p._wrongBook !== 'object') p._wrongBook = {};
    var book = p._wrongBook;
    var key = wordKey(gid, w.w);
    var item = book[key];
    var removed = false;
    if (ok) {
      if (!item) return false; // 不在错题本中，无需记录
      item.count = (item.count || 0) + 1;
      if (item.count >= 3) { delete book[key]; removed = true; }
    } else {
      if (!item) {
        book[key] = { w: w.w, p: w.p || '', m: w.m, gid: gid, gname: gname, count: 0, ts: Date.now() };
      } else {
        item.ts = Date.now(); item.gname = gname; // 答错不扣分，只更新最近错误时间
      }
    }
    saveProgress(p);
    return removed;
  }

  function show(id) {
    var screens = document.querySelectorAll('.screen');
    for (var i = 0; i < screens.length; i++) screens[i].classList.remove('active');
    $(id).classList.add('active');
    window.scrollTo(0, 0);
  }

  /* ---------- 首页 ---------- */
  function renderGlobalStats() {
    var total = GROUPS.length;
    var done = 0, rounds = 0;
    var p = loadProgress();
    GROUPS.forEach(function (g) {
      var d = true;
      for (var r = 1; r <= 3; r++) {
        if (p[g.id] && p[g.id]['r' + r]) { rounds++; } else { d = false; }
      }
      if (d) done++;
    });
    $('globalStats').innerHTML =
      '<div class="stat"><b>' + total + '</b><span>词群总数</span></div>' +
      '<div class="stat"><b>' + rounds + '</b><span>已完成轮次</span></div>' +
      '<div class="stat"><b>' + done + '</b><span>通关词群</span></div>';
    $('wrongBookCount').textContent = getWrongBookItems().length;
  }

  function renderFilters() {
    var units = {};
    GROUPS.forEach(function (g) { units[g.unit] = 1; });
    var keys = Object.keys(units).map(Number).sort(function (a, b) { return a - b; });
    var html = '<button class="filter-chip' + (state.filterUnit === 0 ? ' active' : '') + '" data-unit="0">全部</button>';
    keys.forEach(function (u) {
      html += '<button class="filter-chip' + (state.filterUnit === u ? ' active' : '') + '" data-unit="' + u + '">Unit ' + u + '</button>';
    });
    $('unitFilters').innerHTML = html;
  }

  function renderGroups() {
    var p = loadProgress();
    var q = state.search.trim().toLowerCase();
    var list = GROUPS.filter(function (g) {
      if (state.filterUnit && g.unit !== state.filterUnit) return false;
      if (!q) return true;
      if ((g.name || '').toLowerCase().indexOf(q) >= 0) return true;
      return (g.words || []).some(function (w) {
        return (w.w || '').toLowerCase().indexOf(q) >= 0 || (w.m || '').indexOf(q) >= 0;
      });
    });
    $('groupList').innerHTML = list.map(function (g) {
      var dots = '';
      for (var r = 1; r <= 3; r++) {
        var st = p[g.id] && p[g.id]['r' + r];
        dots += '<div class="dot ' + (st ? 'done' : '') + '"></div>';
      }
      var preview = (g.words || []).slice(0, 6).map(function (w) { return w.w; }).join(' · ');
      return '<div class="group-card" data-id="' + esc(g.id) + '">' +
        '<div class="group-card-head"><div class="group-card-title">' + esc(g.name) + '</div>' +
        '<div class="group-card-unit">U' + g.unit + ' L' + g.lesson + ' · ' + g.words.length + '词</div></div>' +
        '<div class="group-card-words">' + esc(preview) + ' …</div>' +
        '<div class="progress-dots">' + dots + '</div></div>';
    }).join('') || '<div style="text-align:center;color:#9aa0b5;padding:40px 0">没有找到匹配的词群</div>';
  }

  function renderWrongBook() {
    var items = getWrongBookItems();
    $('wrongBookCount').textContent = items.length;
    $('startWrongPractice').style.display = items.length ? '' : 'none';
    $('wrongBookList').innerHTML = items.length ? items.map(function (x) {
      var c = Math.min(3, x.count || 0);
      return '<div class="wrongbook-item">' +
        '<div class="wb-top"><span class="wb-word">' + esc(x.w) + '</span><span class="wb-count">' + c + '/3</span></div>' +
        '<div class="wb-meaning">' + esc(x.m) + '</div>' +
        '<div class="wb-meta">来源：' + esc(x.gname || ('词群 ' + x.gid)) + '</div>' +
        '<div class="wb-progress"><div class="wb-track"><div class="wb-fill" style="width:' + (c / 3 * 100) + '%"></div></div></div>' +
        '</div>';
    }).join('') : '<div class="wrongbook-empty"><span>🎉</span>错题本是空的<br>去练习吧，答错的词会自动收进来</div>';
  }

  /* ---------- 顺序速记（按原书顺序 · A/B 选词性 · C/D 选词义） ---------- */
  var POS_LABEL = {
    'n.': 'n. 名词', 'v.': 'v. 动词', 'adj.': 'adj. 形容词', 'adv.': 'adv. 副词',
    'prep.': 'prep. 介词', 'conj.': 'conj. 连词', 'pron.': 'pron. 代词',
    'num.': 'num. 数词', 'int.': 'int. 感叹词', 'art.': 'art. 冠词'
  };
  var POS_POOL = ['n.', 'v.', 'adj.', 'adv.', 'prep.', 'conj.', 'pron.'];

  // 去掉释义前面的词性标记，C/D 只考意思，不把词性答案提前透露出来
  function meaningOnly(m) {
    var s = String(m == null ? '' : m);
    s = s.replace(/^[.．,，、;；:：\s]+/, '');
    s = s.replace(/^(?:modal\s+v|vt|vi|adj|adv|prep|conj|pron|int|art|num|n|v)\s*[.．，,、]?\s*/i, '');
    s = s.replace(/^[.．,，、;；:：\s]+/, '');
    return s || String(m == null ? '' : m);
  }

  // 为当前词生成 2 个词性选项 + 2 个词义选项
  function seqPrepare(w, g) {
    var correctPos = w.pos || 'n.';
    var pool = POS_POOL.filter(function (p) { return p !== correctPos; });
    var wrongPos = pool[Math.floor(Math.random() * pool.length)];
    var rightMean = meaningOnly(w.m);
    var others = (g.words || []).filter(function (x) {
      return x.w !== w.w && meaningOnly(x.m) !== rightMean;
    });
    var same = others.filter(function (x) {
      return (x.pos || 'n.') === correctPos && Math.abs(meaningOnly(x.m).length - rightMean.length) <= 12;
    });
    var source = same.length ? same : others;
    var wrongMean = '';
    if (source.length) {
      wrongMean = meaningOnly(source[Math.floor(Math.random() * source.length)].m);
    }
    state.seqAns = {
      pos: null, mean: null, checked: false,
      posOpts: shuffle([correctPos, wrongPos]),
      meanOpts: shuffle([rightMean, wrongMean]),
      correctPos: correctPos,
      rightMean: rightMean
    };
  }

  function seqCheck() {
    var a = state.seqAns;
    if (!a || a.checked || a.pos === null || a.mean === null) return;
    a.checked = true;
    var w = state.seqGroup.words[state.seqIdx];
    var okPos = a.posOpts[a.pos] === a.correctPos;
    var okMean = a.meanOpts[a.mean] === a.rightMean;
    var posIdx = a.posOpts.indexOf(a.correctPos);
    var meanIdx = a.meanOpts.indexOf(a.rightMean);
    var btns = $('seqOptions').querySelectorAll('.seq-opt');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      var kind = b.getAttribute('data-kind');
      var idx = Number(b.getAttribute('data-i'));
      if (kind === 'pos') {
        b.classList.add(idx === posIdx ? 'correct' : (idx === a.pos ? 'wrong' : 'dim'));
      } else {
        b.classList.add(idx === meanIdx ? 'correct' : (idx === a.mean ? 'wrong' : 'dim'));
      }
    }
    var allOk = okPos && okMean;
    var fb = $('seqFeedback');
    fb.className = 'seq-feedback show ' + (allOk ? 'ok' : 'no');
    fb.innerHTML = '<b>' + (allOk ? '✓ 词性和意思都选对了！' : '✗ 再看一眼下面的答案') + '</b><br>' +
      '词性：' + (okPos ? '✓ ' : '✗ ') + esc(a.correctPos) + '　意思：' + (okMean ? '✓ ' : '✗ ') + esc(a.rightMean) +
      (!okPos ? '<br>你选的词性是 ' + esc(a.posOpts[a.pos]) : '') +
      (!okMean ? '<br>你选的意思是 ' + esc(a.meanOpts[a.mean]) : '');
    $('seqMeaning').style.display = '';
    $('seqMeaning').textContent = w.m;
    if (w.tip) {
      $('seqTip').textContent = w.tip;
      $('seqTipBox').style.display = '';
    } else {
      $('seqTip').textContent = '';
      $('seqTipBox').style.display = 'none';
    }
  }

  function renderSeqPicker() {
    var q = state.seqSearch.trim().toLowerCase();
    var units = {};
    GROUPS.forEach(function (g) { units[g.unit] = 1; });
    var keys = Object.keys(units).map(Number).sort(function (a, b) { return a - b; });
    $('seqFilters').innerHTML = '<button class="filter-chip' + (state.seqFilterUnit === 0 ? ' active' : '') + '" data-unit="0">全部</button>' +
      keys.map(function (u) {
        return '<button class="filter-chip' + (state.seqFilterUnit === u ? ' active' : '') + '" data-unit="' + u + '">Unit ' + u + '</button>';
      }).join('');
    var list = GROUPS.filter(function (g) {
      if (state.seqFilterUnit && g.unit !== state.seqFilterUnit) return false;
      if (!q) return true;
      if ((g.name || '').toLowerCase().indexOf(q) >= 0) return true;
      return (g.words || []).some(function (w) {
        return (w.w || '').toLowerCase().indexOf(q) >= 0 || (w.m || '').indexOf(q) >= 0;
      });
    });
    $('seqGroupList').innerHTML = list.map(function (g) {
      return '<div class="group-card" data-id="' + esc(g.id) + '">' +
        '<div class="group-card-head"><div class="group-card-title">' + esc(g.name) + '</div>' +
        '<div class="group-card-unit">U' + g.unit + ' L' + g.lesson + ' · ' + g.words.length + '词</div></div>' +
        '<div class="group-card-words">' + esc((g.words || []).slice(0, 6).map(function (w) { return w.w; }).join(' · ')) + ' …</div>' +
        '</div>';
    }).join('') || '<div style="text-align:center;color:#9aa0b5;padding:40px 0">没有找到匹配的词群</div>';
  }

  function openSequence(id) {
    var g = GROUPS.filter(function (x) { return x.id === id; })[0];
    if (!g) return;
    state.seqGroup = g;
    state.seqIdx = 0;
    $('seqPicker').style.display = 'none';
    $('seqStudy').style.display = '';
    $('seqBack').textContent = '← 返回词群列表';
    renderSeqWord();
    show('sequence');
  }

  function renderSeqWord() {
    var g = state.seqGroup;
    if (!g) return;
    var w = g.words[state.seqIdx];
    $('seqUnit').textContent = 'Unit ' + g.unit + ' · ' + g.name;
    $('seqCount').textContent = (state.seqIdx + 1) + ' / ' + g.words.length;
    $('seqFill').style.width = ((state.seqIdx + 1) / g.words.length * 100) + '%';
    $('seqWord').textContent = w.w;
    $('seqPhon').textContent = w.p || '';
    $('seqDer').textContent = w.der ? '衍生词 · 独立成词' : '';
    $('seqPrev').disabled = state.seqIdx === 0;
    $('seqNext').textContent = state.seqIdx === g.words.length - 1 ? '回到词群 →' : '下一个 →';

    $('seqMeaning').style.display = 'none';
    $('seqMeaning').textContent = '';
    $('seqTipBox').style.display = 'none';
    $('seqTip').textContent = '';
    $('seqFeedback').className = 'seq-feedback';
    $('seqFeedback').innerHTML = '';
    seqPrepare(w, g);
    var a = state.seqAns;
    $('seqOptions').innerHTML =
      '<div class="seq-opt-group"><div class="seq-opt-label">① 选词性（A / B）</div><div class="seq-opt-row">' +
      a.posOpts.map(function (p, i) {
        return '<button class="seq-opt" data-kind="pos" data-i="' + i + '"><span class="letter">' + 'AB'[i] + '</span><span>' + esc(POS_LABEL[p] || p) + '</span></button>';
      }).join('') + '</div></div>' +
      '<div class="seq-opt-group"><div class="seq-opt-label">② 选单词意思（C / D）</div><div class="seq-opt-row">' +
      a.meanOpts.map(function (m, i) {
        return '<button class="seq-opt" data-kind="mean" data-i="' + i + '"><span class="letter">' + 'CD'[i] + '</span><span>' + esc(m) + '</span></button>';
      }).join('') + '</div></div>';
  }

  function seqMove(step) {
    var g = state.seqGroup;
    if (!g) return;
    var next = state.seqIdx + step;
    if (next < 0 || next >= g.words.length) {
      if (next >= g.words.length) openGroupDetailFromSeq();
      return;
    }
    state.seqIdx = next;
    renderSeqWord();
  }

  function openGroupDetailFromSeq() {
    var g = state.seqGroup;
    $('seqPicker').style.display = '';
    $('seqStudy').style.display = 'none';
    $('seqBack').textContent = '← 返回首页';
    if (g) openGroup(g.id);
  }

  /* ---------- 词群详情 ---------- */
  function openGroup(id) {
    var g = GROUPS.filter(function (x) { return x.id === id; })[0];
    if (!g) return;
    state.group = g;
    $('detailUnit').textContent = 'Unit ' + g.unit + ' · Lesson ' + g.lesson + ' · 第 ' + g.index + ' 群';
    $('detailTitle').textContent = g.name;
    $('detailDesc').textContent = '本群共 ' + g.words.length + ' 个单词（含衍生词 ' +
      g.words.filter(function (w) { return w.der; }).length + ' 个）。三轮循序训练，全部完成即通关。';
    $('wordPreview').innerHTML = g.words.map(function (w) {
      return '<span class="word-chip">' + esc(w.w) + (w.der ? '<span class="der">衍</span>' : '') + '</span>';
    }).join('');
    var names = ['看词选义', '听音辨义', '看义拼写'];
    var descs = ['看英文单词，从四个选项中选出正确中文释义', '听单词发音，从四个选项中选出正确中文释义', '看中文释义，在输入框中拼出正确英文单词'];
    $('roundCards').innerHTML = [1, 2, 3].map(function (r) {
      var st = getRoundStat(g.id, r);
      return '<div class="round-card" data-round="' + r + '">' +
        '<div class="round-num">' + r + '</div>' +
        '<div class="round-info"><b>第' + ['一', '二', '三'][r - 1] + '轮 · ' + names[r - 1] + '</b>' +
        '<span>' + descs[r - 1] + '</span></div>' +
        '<div class="round-status">' + (st ? Math.round(st.acc * 100) + '%' : '未开始') + '</div></div>';
    }).join('') +
      '<div class="round-card seq-round" data-round="4">' +
      '<div class="round-num">📖</div>' +
      '<div class="round-info"><b>顺序速记 · 按原书顺序</b>' +
      '<span>逐词 A/B 选词性、C/D 选词义，书里有巧记才显示</span></div>' +
      '<div class="round-status">开始 →</div></div>';
    show('groupDetail');
  }

  /* ---------- 答题 ---------- */
  function speak(text) {
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = 0.82;
      var voices = window.speechSynthesis.getVoices();
      var v = voices.filter(function (x) { return /en[-_]US/i.test(x.lang); })[0] ||
              voices.filter(function (x) { return /^en/i.test(x.lang); })[0];
      if (v) u.voice = v;
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }

  // 干扰项同时保留「释义 + 对应单词」，判分后可以把英文显示出来
  function makeDistractors(correct, count) {
    var seen = {};
    var pool = GROUPS.reduce(function (acc, g) { return acc.concat(g.words || []); }, [])
      .filter(function (w) { return w.m && w.m !== correct && w.m.length < 45 && !seen[w.m] && (seen[w.m] = 1); })
      .map(function (w) { return { m: w.m, w: w.w }; });
    // 优先使用同群释义作为干扰项
    var sameWords = state.group ? (state.group.words || []) : [];
    var same = sameWords.filter(function (w) { return w.m && w.m !== correct && w.m.length < 45; })
      .map(function (w) { return { m: w.m, w: w.w }; });
    same = shuffle(same);
    pool = shuffle(pool);
    var chosen = []; var used = {};
    same.concat(pool).forEach(function (o) {
      if (chosen.length < count && !used[o.m]) { used[o.m] = 1; chosen.push(o); }
    });
    return shuffle(chosen);
  }

  function startRound(round) {
    state.mode = 'normal';
    state.round = round;
    state.queue = shuffle(state.group.words.slice());
    state.idx = 0; state.correct = 0; state.wrong = [];
    show('quiz');
    renderQuestion();
  }

  function startWrongPractice() {
    var items = getWrongBookItems();
    if (!items.length) return;
    state.mode = 'wrong';
    state.queue = shuffle(items);
    state.idx = 0; state.correct = 0; state.wrong = [];
    show('quiz');
    renderQuestion();
  }

  function renderQuestion() {
    state.answered = false;
    var w = state.queue[state.idx];
    state.current = w;
    // 错题专练时三种题型随机出现，普通模式按当前轮次
    var round = state.mode === 'wrong' ? (1 + Math.floor(Math.random() * 3)) : state.round;
    state.currentRound = round;
    var roundNames = ['看词选义', '听音辨义', '看义拼写'];
    $('quizGroup').textContent = state.group && state.mode === 'normal' ? state.group.name : '错题专练';
    $('quizRound').textContent = state.mode === 'wrong'
      ? roundNames[round - 1] + ' · 累计答对 ' + Math.min(3, w.count || 0) + '/3'
      : ['第1轮 · 看词选义', '第2轮 · 听音辨义', '第3轮 · 看义拼写'][round - 1];
    $('quizCount').textContent = (state.idx + 1) + '/' + state.queue.length;
    $('progressFill').style.width = (state.idx / state.queue.length * 100) + '%';
    $('feedback').className = 'feedback';
    $('feedback').innerHTML = '';
    $('nextBtn').style.display = 'none';
    $('skipBtn').style.display = '';
    $('options').innerHTML = '';
    $('inputArea').style.display = 'none';
    $('spellInput').value = '';

    function renderOptions(opts) {
      state.opts = shuffle(opts);
      $('options').innerHTML = state.opts.map(function (o, i) {
        return '<button class="option" data-i="' + i + '"><span class="letter">' + 'ABCD'[i] + '</span>' +
          '<span class="opt-text"><span class="opt-meaning">' + esc(o.m) + '</span>' +
          '<span class="opt-word">' + esc(o.w) + '</span></span></button>';
      }).join('');
    }

    if (round === 1) {
      $('questionLabel').textContent = '下面的单词是什么意思？';
      $('questionCard').innerHTML = '<div class="word-big">' + esc(w.w) + '</div>' +
        (w.p ? '<div class="phonetic">' + esc(w.p) + '</div>' : '');
      renderOptions([{ m: w.m, w: w.w }].concat(makeDistractors(w.m, 3)));
      speak(w.w);
    } else if (round === 2) {
      $('questionLabel').textContent = '听发音，选出正确的中文意思';
      $('questionCard').innerHTML = '<button class="listen-btn" id="playAudio" aria-label="播放发音">🔊</button>' +
        '<div class="listen-hint">点击喇叭可重复播放</div>';
      $('playAudio').addEventListener('click', function () { speak(state.current.w); });
      renderOptions([{ m: w.m, w: w.w }].concat(makeDistractors(w.m, 3)));
      setTimeout(function () { speak(w.w); }, 250);
    } else {
      $('questionLabel').textContent = '根据中文释义，写出正确的英文单词';
      $('questionCard').innerHTML = '<div class="meaning-big">' + esc(w.m) + '</div>' +
        (w.der ? '<div class="listen-hint">这是一个衍生词</div>' : '');
      $('inputArea').style.display = 'flex';
      setTimeout(function () { $('spellInput').focus(); }, 100);
    }
  }

  function answerChoice(i) {
    if (state.answered) return;
    state.answered = true;
    var w = state.current;
    var chosen = state.opts[i];
    var ok = chosen.m === w.m;
    var btns = $('options').querySelectorAll('.option');
    for (var j = 0; j < btns.length; j++) {
      if (state.opts[j].m === w.m) btns[j].classList.add('correct');
      else if (j === i) btns[j].classList.add('wrong');
      else btns[j].classList.add('dim');
      // 判分后才显示每个选项对应的英文单词，避免答题前泄露答案
      btns[j].classList.add('revealed');
    }
    finishAnswer(ok, chosen.m);
  }

  function answerSpell() {
    if (state.answered) return;
    var val = $('spellInput').value.trim().toLowerCase().replace(/\s+/g, '');
    if (!val) return;
    state.answered = true;
    var w = state.current;
    var ok = val === w.w.toLowerCase().replace(/\s+/g, '');
    finishAnswer(ok, val);
  }

  function finishAnswer(ok, given) {
    var w = state.current;
    var gid = state.mode === 'wrong' ? w.gid : state.group.id;
    var gname = state.mode === 'wrong' ? (w.gname || '错题本') : state.group.name;
    var removed = updateWrongBook(gid, gname, w, ok);
    if (ok) state.correct++;
    else state.wrong.push({ w: w.w, p: w.p, m: w.m, given: given });

    var fb = $('feedback');
    var item = (loadProgress()._wrongBook || {})[wordKey(gid, w.w)];
    var extra = '';
    if (ok) {
      extra = removed ? '<br>🎉 累计答对 3 次，已从错题本移出！'
        : (item ? '<br>错题本进度：' + Math.min(3, item.count || 0) + '/3' : '');
    } else {
      extra = '<br>已收入错题本，累计答对 3 次即可移出';
    }
    fb.className = 'feedback show ' + (ok ? 'ok' : 'no');
    fb.innerHTML = '<b>' + (ok ? '✓ 回答正确！' : '✗ 回答错误') + '</b><br>' +
      esc(w.w) + (w.p ? ' ' + esc(w.p) : '') + ' — ' + esc(w.m) +
      (ok ? '' : '<br>你的答案：' + esc(given || '（跳过）')) +
      (findTip(w) ? '<br><span class="feedback-tip">💡 ' + esc(findTip(w)) + '</span>' : '') + extra;
    $('skipBtn').style.display = 'none';
    $('nextBtn').style.display = '';
    $('nextBtn').textContent = (state.idx === state.queue.length - 1) ? '查看结果 →' : '下一题 →';
    if (state.currentRound !== 3) speak(w.w);
  }

  function nextQuestion() {
    if (state.idx < state.queue.length - 1) { state.idx++; renderQuestion(); }
    else showResult();
  }

  function showResult() {
    var total = state.queue.length;
    var acc = Math.round(state.correct / total * 100);
    var isWrongMode = state.mode === 'wrong';
    if (!isWrongMode) setRoundStat(state.group.id, state.round, state.correct, total);
    $('resultEmoji').textContent = acc >= 90 ? '🏆' : acc >= 70 ? '🎉' : acc >= 50 ? '💪' : '📚';
    $('resultTitle').textContent = isWrongMode ? '错题专练完成' : ['看词选义', '听音辨义', '看义拼写'][state.round - 1] + '完成';
    $('resultSub').textContent = isWrongMode
      ? '错题本还剩 ' + getWrongBookItems().length + ' 词待攻克'
      : state.group.name + ' · ' + state.group.words.length + ' 词';
    $('resultScore').textContent = acc + '%';
    $('resultTotal').textContent = state.correct + '/' + total;
    $('wrongList').innerHTML = state.wrong.length
      ? '<h3>本次错题（' + state.wrong.length + '）</h3>' + state.wrong.map(function (x) {
          return '<div class="wrong-item"><span><b>' + esc(x.w) + '</b> ' + esc(x.p || '') + '<br>' + esc(x.m) + '</span><span>' + esc(x.given) + '</span></div>';
        }).join('')
      : '<h3 style="text-align:center">全对！这一组已经拿下了 🎯</h3>';
    $('nextRoundBtn').style.display = (!isWrongMode && state.round < 3) ? '' : 'none';
    $('backGroupBtn').textContent = isWrongMode ? '← 返回错题本' : '返回词群';
    show('result');
  }

  /* ---------- 事件绑定 ---------- */
  $('searchInput').addEventListener('input', function (e) { state.search = e.target.value; renderGroups(); });
  $('unitFilters').addEventListener('click', function (e) {
    var chip = e.target.closest('.filter-chip');
    if (!chip) return;
    state.filterUnit = Number(chip.getAttribute('data-unit'));
    renderFilters(); renderGroups();
  });
  $('groupList').addEventListener('click', function (e) {
    var card = e.target.closest('.group-card');
    if (card) openGroup(card.getAttribute('data-id'));
  });
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-back]');
    if (btn) { show(btn.getAttribute('data-back')); if (btn.getAttribute('data-back') === 'home') { renderGlobalStats(); renderGroups(); } }
  });
  $('roundCards').addEventListener('click', function (e) {
    var card = e.target.closest('.round-card');
    if (!card) return;
    var r = Number(card.getAttribute('data-round'));
    if (r === 4) openSequence(state.group.id);
    else startRound(r);
  });
  $('options').addEventListener('click', function (e) {
    var opt = e.target.closest('.option');
    if (opt) answerChoice(Number(opt.getAttribute('data-i')));
  });
  $('checkSpell').addEventListener('click', answerSpell);
  $('spellInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') answerSpell(); });
  $('skipBtn').addEventListener('click', function () { if (state.answered) return; state.answered = true; finishAnswer(false, '（跳过）'); });
  $('nextBtn').addEventListener('click', nextQuestion);
  $('seqEntry').addEventListener('click', function () {
    state.seqGroup = null;
    $('seqPicker').style.display = '';
    $('seqStudy').style.display = 'none';
    $('seqBack').textContent = '← 返回首页';
    renderSeqPicker();
    show('sequence');
  });
  $('seqBack').addEventListener('click', function () {
    if ($('seqStudy').style.display !== 'none' && state.seqGroup) {
      $('seqPicker').style.display = '';
      $('seqStudy').style.display = 'none';
      $('seqBack').textContent = '← 返回首页';
      return;
    }
    show('home'); renderGlobalStats(); renderGroups();
  });
  $('seqFilters').addEventListener('click', function (e) {
    var chip = e.target.closest('.filter-chip');
    if (!chip) return;
    state.seqFilterUnit = Number(chip.getAttribute('data-unit'));
    renderSeqPicker();
  });
  $('seqSearch').addEventListener('input', function (e) { state.seqSearch = e.target.value; renderSeqPicker(); });
  $('seqGroupList').addEventListener('click', function (e) {
    var card = e.target.closest('.group-card');
    if (card) openSequence(card.getAttribute('data-id'));
  });
  $('seqPrev').addEventListener('click', function () { seqMove(-1); });
  $('seqNext').addEventListener('click', function () { seqMove(1); });
  $('seqAudio').addEventListener('click', function () {
    if (state.seqGroup) speak(state.seqGroup.words[state.seqIdx].w);
  });
  $('seqOptions').addEventListener('click', function (e) {
    var btn = e.target.closest('.seq-opt');
    var a = state.seqAns;
    if (!btn || !a || a.checked) return;
    var kind = btn.getAttribute('data-kind');
    var i = Number(btn.getAttribute('data-i'));
    a[kind] = i;
    var sibs = $('seqOptions').querySelectorAll('.seq-opt[data-kind="' + kind + '"]');
    for (var j = 0; j < sibs.length; j++) sibs[j].classList.toggle('picked', j === i);
    if (a.pos !== null && a.mean !== null) setTimeout(seqCheck, 160);
  });
  var touchX = 0;
  $('seqStudy').addEventListener('touchstart', function (e) { touchX = e.touches[0].clientX; }, { passive: true });
  $('seqStudy').addEventListener('touchend', function (e) {
    var dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 60) seqMove(dx < 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener('keydown', function (e) {
    if (!$('sequence').classList.contains('active')) return;
    if ($('seqStudy').style.display === 'none') return;
    if (e.key === 'ArrowLeft') seqMove(-1);
    if (e.key === 'ArrowRight') seqMove(1);
  });

  $('wrongBookEntry').addEventListener('click', function () { renderWrongBook(); show('wrongBook'); });
  $('startWrongPractice').addEventListener('click', startWrongPractice);
  $('retryBtn').addEventListener('click', function () {
    if (state.mode === 'wrong') startWrongPractice(); else startRound(state.round);
  });
  $('nextRoundBtn').addEventListener('click', function () { startRound(state.round + 1); });
  $('backGroupBtn').addEventListener('click', function () {
    if (state.mode === 'wrong') { renderWrongBook(); show('wrongBook'); }
    else openGroup(state.group.id);
  });

  renderFilters();
  renderGroups();
  renderGlobalStats();
})();
