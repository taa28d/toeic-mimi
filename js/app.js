/* Mimi's TOEIC：画面と学習の流れ */
(() => {
  'use strict';

  /* ━━ 1. 準備 ━━ */
  const gsap = window.gsap;
  gsap.registerPlugin(...['MorphSVGPlugin', 'DrawSVGPlugin', 'Physics2DPlugin', 'CustomEase', 'CustomWiggle'].map(name => window[name]).filter(Boolean));
  const hasDraw = Boolean(window.DrawSVGPlugin);
  const hasPhysics = Boolean(window.Physics2DPlugin);
  if (window.CustomWiggle) window.CustomWiggle.create('errShake', { wiggles: 3, type: 'easeOut' });
  const VERSION = '1.13.2';
  const NS = 'http://www.w3.org/2000/svg';

  const LINES = window.MIMI_LINES;
  const CATS = window.TOEIC_CATS;
  const LEVELS = window.TOEIC_LEVELS;
  const POS_JA = { n: '名詞', v: '動詞', a: '形容詞', d: '副詞' };
  const SETS = window.TOEIC_SETS.map((set, index) => ({
    ...set, index, no: index + 1,
    words: set.words.map(([en, pos, ja, ex, exJa]) => ({ id: `${en}.${pos}`, en, pos, ja, ex, exJa, set: index })),
  }));
  const WORDS = SETS.flatMap(set => set.words);
  const WORD = new Map(WORDS.map(w => [w.id, w]));
  const WORD_BY_EN = new Map(WORDS.map(w => [w.en.toLowerCase(), w]));
  const CAT = new Map(CATS.map(cat => [cat.id, cat]));
  // 選択肢の品詞と意味（js/grammar-notes.js）。「品詞｜意味」を { label, ja } にする
  const OPT_NOTES = window.TOEIC_OPT_NOTES || {};
  const parseNote = text => {
    const [label, ja = ''] = String(text).split('｜');
    return { label: label.trim(), ja: ja.trim() };
  };
  // 品詞のまとまり：かっこの中を外し、「・」の前だけを見る（「動詞（過去形・過去分詞）」→「動詞」）
  const posClass = label => label.replace(/（[^）]*）/g, '').split('・')[0].trim();
  // まちがいの選択肢がなぜダメか（js/grammar-why.js）。選択肢の2つ目から順に3つ
  const OPT_WHY = window.TOEIC_OPT_WHY || {};
  const GRAMMAR = CATS.flatMap(cat => (window.TOEIC_GRAMMAR[cat.id] || [])
    .map(([q, opts, ja, why], i) => {
      const id = `${cat.id}-${i + 1}`;
      const notes = (OPT_NOTES[id] || []).map(parseNote);
      return { id, cat: cat.id, q, opts, ja, why, notes, whyNot: OPT_WHY[id] || [], rightClass: notes[0] ? posClass(notes[0].label) : '' };
    }));
  const GMAP = new Map(GRAMMAR.map(g => [g.id, g]));
  // 問題文の単語の意味（js/gloss.js）
  const GLOSS = window.TOEIC_GLOSS || {};
  const PHRASES = (window.TOEIC_PHRASES || []).map(([text, ja]) => ({ text, ja, words: text.split(' ') }))
    .sort((a, b) => b.words.length - a.words.length);
  const GLOSS_POS = { n: '名詞', v: '動詞', a: '形容詞', d: '副詞', p: '前置詞', c: '接続詞', r: '代名詞', x: '助動詞', t: '冠詞', z: '敬称', l: '地名', ab: '略語', num: '数' };

  const $ = id => document.getElementById(id);
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const icon = (name, className = 'icon') => {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', className);
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(NS, 'use');
    use.setAttribute('href', `#i-${name}`);
    svg.append(use);
    return svg;
  };
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const shuffle = list => {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pad = n => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dayNo = (d = new Date()) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);

  /* ━━ 2. 保存（localStorage：この端末の中だけ） ━━ */
  const STORE_KEY = 'toeic-mimi';
  const store = (() => {
    const fresh = () => ({
      v: 1, onboarded: false, lastVisit: null,
      profile: { name: '', now: '', goal: 750, daily: 20 },
      settings: { timer: 20, sound: true, music: true, voice: true, speak: true, speakAfter: true, motion: 'auto', accent: 'sumi' },
      // 着せ替え：持っている物（owned）、着ている物（wear：場所ごとの id）、まだ見ていない新しい物（fresh）、
      // 実戦20問で満点をとったか（perfect）、着せ替えを始めたことをミミが伝えたか（intro）
      closet: { owned: [], wear: {}, fresh: [], perfect: false, intro: false },
      xp: 0, streak: { last: null, count: 0, best: 0 },
      days: {}, words: {}, gram: {}, history: [], seenLesson: {},
      // 最近の答え（新しいものが後ろ。最大 LOG_MAX 件）。[日, 'g'か'w', 問題の id, 正解なら1, まちがえたときに選んだもの]
      // 選んだものは、文法なら選択肢の番号（grammar.js の並び。0が正解）、単語なら選んだ単語の id
      log: [], hint: {},
    });
    const plain = v => v && typeof v === 'object' && !Array.isArray(v);
    function merge(base, saved) {
      for (const key of Object.keys(saved)) {
        if (key === '__proto__') continue; // 細工した引き継ぎコードで、アプリ全体の土台（Object.prototype）を書き換えさせない
        base[key] = plain(base[key]) && plain(saved[key]) ? merge(base[key], saved[key]) : saved[key];
      }
      return base;
    }
    // 1.13.0 でテーマの色のいつもを紺から墨に変えた。前の版の「紺」は選んだのではなく、いつもの色のまま保存されたものなので墨にする
    // （accentV がない保存データだけ。引き継ぎコードで読み込んだ前の版のデータも同じ）
    function upgrade(d) {
      if (d.settings.accentV !== 2) {
        if (d.settings.accent === 'navy') d.settings.accent = 'sumi';
        d.settings.accentV = 2;
      }
      return d;
    }
    let data = fresh();
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY));
      if (plain(saved) && saved.v === 1) data = merge(fresh(), saved);
    } catch { /* 読めないときは最初の状態で始める */ }
    upgrade(data);
    return {
      get data() { return data; },
      save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch { /* 保存できなくても続ける */ } },
      reset() { data = upgrade(fresh()); this.save(); },
      replace(next) { data = upgrade(merge(fresh(), next)); this.save(); },
    };
  })();
  const prevVisit = store.data.lastVisit;
  store.data.lastVisit = dayNo();
  store.save();

  // テーマの色（設定の「見た目」）。html の data-accent で CSS の色を切り替える。墨はいつもの色なので付けない
  const ACCENTS = ['sumi', 'navy', 'green', 'teal', 'grape', 'wine', 'sakura', 'cocoa'];
  function applyAccent() {
    const a = store.data.settings.accent;
    if (a && a !== 'sumi' && ACCENTS.includes(a)) document.documentElement.dataset.accent = a;
    else delete document.documentElement.dataset.accent;
  }
  applyAccent();

  /* ━━ 3. 動きの設定 ━━ */
  // 動き：auto は端末の「視差効果を減らす」に合わせる。full はいつも動かす、calm はいつも減らす
  const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => {
    const motion = store.data.settings.motion;
    return motion === 'calm' || (motion !== 'full' && reduceQuery.matches);
  };
  const syncMotion = () => document.documentElement.classList.toggle('calm', calm());

  // ばねの動きを計算して CSS の linear() にする。ボタンを押したときの戻りに使う
  function springEasing({ stiffness = 320, damping = 20, mass = 1 } = {}) {
    let x = 0; let v = 0; let t = 0;
    const dt = 1 / 120;
    const points = [];
    while (t < 2) {
      const a = (-stiffness * (x - 1) - damping * v) / mass;
      v += a * dt; x += v * dt; t += dt;
      points.push(x);
      if (t > .1 && Math.abs(x - 1) < .002 && Math.abs(v) < .02) break;
    }
    const step = Math.max(1, Math.floor(points.length / 32));
    const out = [];
    for (let i = 0; i < points.length; i += step) out.push(+points[i].toFixed(3));
    out.push(1);
    return { css: `linear(0, ${out.join(', ')})`, duration: t };
  }
  if (window.CSS && CSS.supports && CSS.supports('transition-timing-function', 'linear(0, 1)')) {
    const spring = springEasing();
    document.documentElement.style.setProperty('--spring', spring.css);
    document.documentElement.style.setProperty('--spring-dur', `${spring.duration.toFixed(2)}s`);
  }

  // ステータスバーとナビゲーションバーの色を、いまの背景色（明るい・暗い）に合わせる
  function syncThemeColor() {
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    if (bg) document.querySelector('meta[name="theme-color"]').setAttribute('content', bg);
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', syncThemeColor);

  /* ━━ 4. 英語の読み上げ ━━
     単語・例文・文法の文は、前もって自然な声で作った音声（voice/ の MP3。Microsoft Azure AI Speech の Jenny・Andrew の声）を鳴らす。
     どの端末でも同じ声で、通信がなくても鳴る。音声がない文や、読めなかったときだけ端末の読み上げ機能を使う：
     ブラウザでは Web Speech API、ストア版（Capacitor）では Android の WebView にそれがないので
     @capacitor-community/text-to-speech。どれも同じ呼び方で使える */
  const isNative = Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const nativeTTS = isNative && window.Capacitor.Plugins ? window.Capacitor.Plugins.TextToSpeech || null : null;
  // 文から音声ファイルの名前（8桁）を作る。toeic-mimi-store/voice/studio.html と同じ計算
  const voiceKey = text => {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, '0');
  };
  const VOICE_FILES = new Set(window.TOEIC_VOICE ? window.TOEIC_VOICE.files : []);
  const decodeAudio = (a, data) => new Promise((ok, ng) => {
    const p = a.decodeAudioData(data, ok, ng); // 古い Safari は Promise を返さない
    if (p && p.then) p.then(ok, ng);
  });
  const clips = (() => {
    const cache = new Map(); // 名前 → 音（Promise）。最近の40個だけ持つ
    const has = text => VOICE_FILES.has(voiceKey(text));
    function load(a, text) {
      const key = voiceKey(text);
      let p = cache.get(key);
      if (p) { cache.delete(key); cache.set(key, p); return p; }
      p = fetch(`voice/${key}.mp3`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => decodeAudio(a, b));
      p.catch(() => cache.delete(key));
      cache.set(key, p);
      if (cache.size > 40) cache.delete(cache.keys().next().value);
      return p;
    }
    return { has, load };
  })();
  const speech = (() => {
    const synth = nativeTTS ? null : window.speechSynthesis || null;
    let voice = null;
    let primed = false;
    // 端末にある英語の声から、いちばん人に近いものを選ぶ。点数の高い順：
    // iPhone・Mac の「プレミアム」「拡張」、Windows の「Natural」、ネットにつながっていれば Edge の Online や Google の声。
    // 遊び用の声（Albert、Bells など）や、古い機械的な声は選ばない
    const ODD = /Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Deranged|Good News|Hysterical|Jester|Junior|Organ|Pipe Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Ralph|Kathy|Princess|Grandma|Grandpa|Eddy|Flo|Reed|Rocko|Sandy|Shelley|eSpeak/i;
    function score(v) {
      if (!v.localService && !navigator.onLine) return -2; // ネットの声は、つながっていないと読めない
      if (ODD.test(v.name)) return -1;
      let s = /^en[-_]US/i.test(v.lang) ? 20 : /^en[-_](GB|CA|AU|IE|NZ)/i.test(v.lang) ? 10 : 0;
      if (/premium|enhanced|natural|neural|プレミアム|拡張/i.test(v.name)) s += 100;
      if (!v.localService) s += 60; // ネットの声（Edge の Online、Chrome の Google）は自然
      if (/Ava|Samantha|Allison|Susan|Zoe|Evan|Nathan|Tom|Joelle|Noelle|Jenny|Aria|Emma|Michelle|Andrew|Brian|Guy|Christopher|Google/i.test(v.name)) s += 15;
      return s;
    }
    function choose() {
      if (!synth) return;
      const english = synth.getVoices().filter(v => /^en[-_]/i.test(v.lang));
      voice = english.reduce((best, v) => (score(v) > (best ? score(best) : -Infinity) ? v : best), null);
    }
    window.addEventListener('online', choose);
    window.addEventListener('offline', choose);
    // iPhone は、押したとき（指を離したとき）に一度使っておくと、あとからの読み上げも許される
    function prime() {
      if (!synth || primed) return;
      primed = true;
      const silent = new SpeechSynthesisUtterance('');
      silent.volume = 0;
      synth.speak(silent);
    }
    let token = 0; // 読み上げを始めるたび・止めるたびに増やす。遅らせた読み上げや続きの文を取り消す目印
    let nativeBusy = false;
    // 読み始め・読み終わりを知らせる先（BGM を小さくするため）。読み終わりの知らせが来ない端末に備えて、
    // 長くてもかかりそうな秒数も渡す
    let onTalk = () => {};
    const longest = (text, rate) => 2 + text.length * .085 / rate;
    let playing = null; // いま鳴っている音声ファイル
    function stop() {
      token++;
      onTalk(false);
      if (playing) { try { playing.stop(); } catch { /* もう止まっている */ } playing = null; }
      if (nativeTTS) { if (nativeBusy) nativeTTS.stop().catch(() => {}); nativeBusy = false; return; }
      if (synth && (synth.speaking || synth.pending)) synth.cancel();
    }
    // 前もって作った音声で読む。読み込めなかったときは端末の読み上げ機能で読む
    function speakClip(text, rate, onEnd) {
      stop();
      const mine = token;
      const a = sound.ready();
      if (!a) return speakDevice(text, rate, onEnd);
      clips.load(a, text).then(buf => sound.whenRunning(a).then(ok => ({ buf, ok }))).then(({ buf, ok }) => {
        if (mine !== token) { if (onEnd) onEnd({ error: 'canceled' }); return; }
        if (!ok) {
          // ブラウザがまだ音を止めている（起動してから一度も押していない・別のアプリから戻った直後など）。
          // 止まったまま始めると、次に押したときに急に鳴りだすので鳴らさない。ストア版は端末の読み上げ機能なら鳴る
          if (nativeTTS) { if (!speakDevice(text, rate, onEnd) && onEnd) onEnd({ error: 'failed' }); } else if (onEnd) onEnd({ error: 'blocked' });
          return;
        }
        const src = a.createBufferSource();
        src.buffer = buf;
        src.connect(a.destination);
        src.onended = () => {
          if (playing === src) playing = null;
          if (mine === token) onTalk(false);
          if (onEnd) onEnd(mine === token ? {} : { error: 'canceled' });
        };
        playing = src;
        onTalk(true, buf.duration + 2);
        src.start();
      }).catch(() => {
        if (mine !== token) { if (onEnd) onEnd({ error: 'canceled' }); return; }
        if (!speakDevice(text, rate, onEnd) && onEnd) onEnd({ error: 'failed' });
      });
      return true;
    }
    // 端末の読み上げ機能で読む（ストア版）。読み終わると Promise が解ける
    function speakNative(text, rate, onEnd) {
      const busy = nativeBusy;
      stop();
      const mine = token;
      const go = () => {
        if (mine !== token) { if (onEnd) onEnd({ error: 'canceled' }); return; }
        nativeBusy = true;
        onTalk(true, longest(text, rate));
        nativeTTS.speak({ text, lang: 'en-US', rate, pitch: 1, volume: 1, category: 'ambient' })
          .then(() => { if (mine === token) { nativeBusy = false; onTalk(false); } if (onEnd) onEnd(mine === token ? {} : { error: 'canceled' }); })
          .catch(() => { if (mine === token) { nativeBusy = false; onTalk(false); } if (onEnd) onEnd({ error: 'failed' }); });
      };
      if (busy) setTimeout(go, 150);
      else go();
      return true;
    }
    function speak(text, { rate = .92, onEnd } = {}) {
      if (clips.has(text)) return speakClip(text, rate, onEnd);
      return speakDevice(text, rate, onEnd);
    }
    // 端末の読み上げ機能で読む。
    // iPhone の Safari は、読んでいる途中を止めた直後に次を読ませると、黙って読み飛ばすことがある。
    // 止めたときは少し待ってから読む
    function speakDevice(text, rate, onEnd) {
      if (nativeTTS) return speakNative(text, rate, onEnd);
      if (!synth) { if (onEnd) onEnd(); return false; }
      const busy = synth.speaking || synth.pending;
      stop();
      const mine = token;
      const go = () => {
        if (mine !== token) { if (onEnd) onEnd({ error: 'canceled' }); return; }
        if (synth.paused) synth.resume();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'en-US';
        u.rate = rate;
        if (voice) u.voice = voice;
        u.onend = u.onerror = e => {
          if (mine === token) onTalk(false);
          if (onEnd) onEnd(e);
        };
        onTalk(true, longest(text, rate));
        synth.speak(u);
      };
      if (busy) setTimeout(go, 150);
      else go();
      return true;
    }
    // いくつかの文を順に読む（単語 → 例文）。ボタンは読んでいるあいだ動かす。
    // 途中でほかの読み上げが始まったり止めたりしたら、残りは読まない
    function speakList(items) {
      if ((!synth && !nativeTTS && !VOICE_FILES.size) || !items.length) return false;
      const next = i => {
        const item = items[i];
        if (item.btn) item.btn.classList.add('on');
        speak(item.text, {
          rate: item.rate,
          onEnd: e => {
            if (item.btn) item.btn.classList.remove('on');
            if ((e && e.error) || i + 1 >= items.length) return;
            const mine = token;
            setTimeout(() => { if (mine === token) next(i + 1); }, 300);
          },
        });
      };
      next(0);
      return true;
    }
    if (synth) {
      choose();
      if (synth.addEventListener) synth.addEventListener('voiceschanged', choose);
    }
    return { speak, speakList, stop, prime, onTalk: fn => { onTalk = fn; }, supported: Boolean(synth || nativeTTS || VOICE_FILES.size) };
  })();

  // 少しあとに読み上げる予約。予約は1つだけで、新しく予約するか、次の問題・次のカード・別の画面へ移ると取り消す
  // （前の問題の文が、次の問題が出たあとに読まれ始めないように）
  let speakCall = null;
  function speakLater(delay, fn) {
    cancelSpeakLater();
    speakCall = gsap.delayedCall(delay, () => { speakCall = null; fn(); });
  }
  function cancelSpeakLater() {
    if (speakCall) { speakCall.kill(); speakCall = null; }
  }
  function hush() {
    cancelSpeakLater();
    speech.stop();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) hush(); });

  /* ━━ 5. 効果音（Web Audio API でその場で合成。音声ファイルは使わない） ━━ */
  const sound = (() => {
    const Engine = window.AudioContext || window.webkitAudioContext;
    let ctx = null;
    let noiseBuf = null;
    // ほかの音（読み上げ）と重ねて鳴らす扱いにする。iPhone で読み上げに止められないように
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* 指定できなくても鳴らす */ }
    function ready() {
      if (!Engine) return null;
      try {
        if (!ctx) ctx = new Engine();
        if (ctx.state !== 'running') Promise.resolve(ctx.resume()).catch(() => {});
        return ctx;
      } catch { return null; }
    }
    // 音が鳴らせる状態になるのを少し待つ。ブラウザが音を止めたまま（まだ押していない）なら false
    function whenRunning(a, ms = 800) {
      if (!('state' in a) || a.state === 'running') return Promise.resolve(true);
      return new Promise(done => {
        const check = () => {
          if (a.state !== 'running') return;
          clearTimeout(timer);
          a.removeEventListener('statechange', check);
          done(true);
        };
        const timer = setTimeout(() => { a.removeEventListener('statechange', check); done(a.state === 'running'); }, ms);
        a.addEventListener('statechange', check);
        Promise.resolve(a.resume()).then(check, () => {});
      });
    }
    function tone(a, { type = 'sine', from, to = from, at = 0, len, vol, attack = .006, out = a.destination }) {
      const t = a.currentTime + at;
      const osc = a.createOscillator();
      const gain = a.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, t);
      if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + len);
      gain.gain.setValueAtTime(.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + attack);
      gain.gain.exponentialRampToValueAtTime(.0001, t + len);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + len + .02);
    }
    // 鈴のような音（チェレスタ風）。基音に倍音を少し重ね、高い倍音ほど早く消える
    function bell(a, out, { freq, at = 0, len = 1, vol = .05 }) {
      const t = a.currentTime + at;
      const master = a.createGain();
      master.gain.setValueAtTime(.0001, t);
      master.gain.exponentialRampToValueAtTime(vol, t + .005);
      master.gain.exponentialRampToValueAtTime(.0001, t + len);
      master.connect(out);
      [[1, 1], [2, .4], [3, .14], [4.2, .07]].forEach(([mult, amp], k) => {
        if (freq * mult > a.sampleRate * .45) return; // 高すぎる倍音は鳴らさない
        const osc = a.createOscillator();
        const gain = a.createGain();
        osc.frequency.value = freq * mult;
        gain.gain.setValueAtTime(amp, t);
        gain.gain.exponentialRampToValueAtTime(.0001, t + len / (1 + k * 1.6));
        osc.connect(gain).connect(master);
        osc.start(t);
        osc.stop(t + len + .05);
      });
    }
    // きらめき用の出口：広い部屋のような余韻（減っていく雑音を響きの型にする）をつけ、
    // 音が重なって割れないよう、大きすぎるところを自動で抑える
    const sparkleBuses = new WeakMap();
    function sparkleBus(a) {
      let bus = sparkleBuses.get(a);
      if (bus) return bus;
      const len = Math.floor(a.sampleRate * 2);
      const ir = a.createBuffer(2, len, a.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
      }
      const verb = a.createConvolver();
      verb.buffer = ir;
      const wet = a.createGain();
      wet.gain.value = .5;
      const limit = a.createDynamicsCompressor();
      limit.threshold.value = -16;
      limit.ratio.value = 6;
      limit.attack.value = .003;
      limit.release.value = .25;
      const lift = a.createGain(); // お祝いの音なので、ほかの効果音より少し大きく
      lift.gain.value = 1.5;
      bus = a.createGain();
      bus.connect(limit);
      bus.connect(verb).connect(wet).connect(limit);
      limit.connect(lift).connect(a.destination);
      sparkleBuses.set(a, bus);
      return bus;
    }
    function noise(a, { at = 0, len = .15, vol = .06, freq = 1600, q = .8, out = a.destination }) {
      if (!noiseBuf) {
        noiseBuf = a.createBuffer(1, Math.floor(a.sampleRate * .4), a.sampleRate);
        const ch = noiseBuf.getChannelData(0);
        for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
      }
      const t = a.currentTime + at;
      const src = a.createBufferSource();
      const filter = a.createBiquadFilter();
      const gain = a.createGain();
      src.buffer = noiseBuf;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq * .6, t);
      filter.frequency.exponentialRampToValueAtTime(freq * 1.6, t + len);
      filter.Q.value = q;
      gain.gain.setValueAtTime(.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + len * .3);
      gain.gain.exponentialRampToValueAtTime(.0001, t + len);
      src.connect(filter).connect(gain).connect(out);
      src.start(t);
      src.stop(t + len + .02);
    }
    const NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98];
    const draw = {
      tap: a => tone(a, { from: 900, to: 620, len: .045, vol: .08 }),
      right: (a, combo = 1) => {
        const s = Math.min(combo - 1, NOTES.length - 2);
        tone(a, { type: 'triangle', from: NOTES[s], len: .13, vol: .2 });
        tone(a, { type: 'sine', from: NOTES[s + 1] * 1.5, at: .08, len: .3, vol: .2 });
      },
      wrong: a => {
        tone(a, { from: 233, to: 155, len: .2, vol: .22 });
        tone(a, { type: 'triangle', from: 311, to: 207, at: .03, len: .14, vol: .07 });
      },
      tick: a => tone(a, { from: 1480, to: 1320, len: .035, vol: .05 }),
      timeout: a => {
        tone(a, { type: 'triangle', from: 660, to: 330, len: .3, vol: .14 });
        tone(a, { type: 'triangle', from: 494, to: 247, at: .16, len: .34, vol: .12 });
      },
      flip: a => noise(a, { len: .13, vol: .05, freq: 2400 }),
      whoosh: a => noise(a, { len: .24, vol: .06, freq: 1100 }),
      // 目標達成・カードを見終えたとき：レベルアップと同じ鈴の音色で、短く明るく（ド・ミ・ソ・ド → ミ・ソ → きらめき）
      fanfare: a => {
        const out = sparkleBus(a);
        const note = n => 523.25 * 2 ** (n / 12);
        [0, 4, 7, 12].forEach((n, i) => bell(a, out, { freq: note(n), at: i * .07, len: .7, vol: .055 }));
        [16, 19].forEach((n, i) => bell(a, out, { freq: note(n), at: .3 + i * .05, len: 1.1, vol: .042 }));
        [24, 28, 31].forEach((n, i) => bell(a, out, { freq: note(n), at: .45 + i * .09, len: .35, vol: .02 }));
      },
      // レベルアップ：魔法をかけたような、きらきらした音（ハ長調）。n はド（C5）から数えた半音
      levelUp: a => {
        const out = sparkleBus(a);
        const note = n => 523.25 * 2 ** (n / 12);
        // ① 杖をふったように駆け上がるきらめき（ド・レ・ミ・ソ・ラを2オクターブ）
        [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28].forEach((n, i) => {
          bell(a, out, { freq: note(n), at: i * .032, len: .55, vol: .035 + i * .003 });
        });
        // ② 花が開くような和音（ド・ミ・ソ・シ・レ・ソ）と、下で支えるやわらかい音
        [0, 4, 7, 11, 14, 19].forEach((n, i) => bell(a, out, { freq: note(n), at: .42 + i * .012, len: 1.9, vol: .05 }));
        tone(a, { from: note(-12), at: .42, len: 1.6, vol: .05, attack: .08, out });
        tone(a, { from: note(-5), at: .42, len: 1.4, vol: .025, attack: .08, out });
        // ③ あとから舞う、小さな星のまたたき
        [28, 31, 33, 36, 31, 33, 28, 36, 31, 35].forEach((n, i) => {
          bell(a, out, { freq: note(n), at: .55 + i * .11 + Math.random() * .05, len: .35, vol: .018 + Math.random() * .014 });
        });
        // ④ 妖精の粉のような、かすかなシャラララ
        noise(a, { at: .05, len: 1.1, vol: .018, freq: 7000, q: .6, out });
      },
      pop: a => tone(a, { from: 320, to: 960, len: .09, vol: .1 }),
      blip: (a, i = 0) => tone(a, { from: 620 + (i % 3) * 70 + Math.random() * 50, to: 760 + Math.random() * 80, len: .055, vol: .04 }),
    };
    // force：設定で音を切っていても鳴らす（設定画面の「聞いてみる」）
    function play(name, arg, { force = false } = {}) {
      const s = store.data.settings;
      if (!force && (name === 'blip' ? !s.voice : !s.sound)) return;
      const a = ready();
      if (!a) return;
      try { draw[name](a, arg); } catch { /* 音が出せなくても続ける */ }
    }
    return { play, ready, whenRunning, draw, state: () => (ctx ? ctx.state : 'none') };
  })();

  /* ━━ 5b. BGM：OpenTracks の「高架下と赤提灯」（作曲 H★） ━━
     曲は音楽ファイルとしては置かない。このアプリだけの形のデータ（audio/music.dat）で、音になるのは鳴らすときのメモリの中だけ。
     曲を取り出して使うことは、OpenTracks のライセンスで認められていない。
     英語が聞き取りやすいよう、①音量は読み上げよりずっと小さく ②読み上げのあいだはさらに下げ
     ③声と重なりやすい高さ（2.5kHz あたり）を少し削る */
  const bgm = (() => {
    const FILE = 'audio/music.dat';
    const KEY = 'bboHFW1keGgcFA+FO6hBlh0HPfwdAFHyjq4Jb6mrGz0=';
    const TARGET = .022; // 曲の大きさ（RMS）をこの値にそろえる。読み上げの声よりずっと小さい（約 -33dBFS）
    const DUCK = .3;     // 読み上げのあいだは、ふだんのこの割合まで下げる（約 -10dB）
    let buffer = null;
    let loading = null;
    let graph = null;    // { ctx, eq, master }
    let src = null;
    let startedAt = 0;   // 曲のどこから鳴らしているか（止めたところから続ける）
    let offset = 0;
    let starting = false; // 読み込み中に二重に鳴らし始めないように
    let ducked = false;
    let duckTimer = 0;
    let safety = 0;
    const on = () => store.data.settings.music !== false;

    // データを音にする：4ビットの差分を足していき、真ん中の音と左右の差（半分の細かさ）から左右の音を作る。
    // 1分半の曲なので、画面が止まらないよう少しずつ進める
    async function unpack(a, raw) {
      const key = await crypto.subtle.importKey('raw', Uint8Array.from(atob(KEY), c => c.charCodeAt(0)), 'AES-GCM', false, ['decrypt']);
      const data = new DataView(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12)));
      const rate = data.getUint32(0);
      const n = data.getUint32(4);
      const step = [];
      for (let i = 0, s = 7; i < 89; i++, s *= 1.1) step.push(Math.round(s));
      const move = [-1, -1, -1, -1, 2, 4, 6, 8];
      const rest = () => new Promise(k => setTimeout(k));
      async function read(from, count) {
        const out = new Float32Array(count);
        let p = 0;
        let at = 0;
        for (let i = 0; i < count; i++) {
          const c = (data.getUint8(from + (i >> 1)) >> (i & 1 ? 4 : 0)) & 15;
          const d = step[at] * (2 * (c & 7) + 1) / 8;
          p = Math.max(-32767, Math.min(32767, c & 8 ? p - d : p + d));
          at = Math.max(0, Math.min(88, at + move[c & 7]));
          out[i] = p / 32767;
          if (i % 50000 === 49999) await rest();
        }
        return out;
      }
      const mid = await read(8, n);
      const side = await read(8 + n / 2, n / 2);
      const buf = a.createBuffer(2, n, rate);
      const left = buf.getChannelData(0);
      const right = buf.getChannelData(1);
      const w = [.61053, -.14626, .03918, -.00345]; // 半分の細かさの音の、あいだを埋める重み
      for (let i = 0; i < n; i++) {
        const j = i >> 1;
        let s = side[j];
        if (i & 1) { s = 0; for (let k = 0; k < 4; k++) s += w[k] * ((side[j - k] || 0) + (side[j + 1 + k] || 0)); }
        left[i] = mid[i] + s;
        right[i] = mid[i] - s;
        if (i % 100000 === 99999) await rest();
      }
      return buf;
    }

    // 曲を読み込む。前後の無音は、つなぎ目で途切れないよう飛ばす
    function load(a) {
      if (!loading) {
        loading = fetch(FILE).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(raw => unpack(a, raw)).then(buf => {
          const ch = [...Array(buf.numberOfChannels).keys()].map(c => buf.getChannelData(c));
          const loud = i => ch.some(d => Math.abs(d[i]) > 1e-4);
          let head = 0;
          let tail = buf.length - 1;
          while (head < tail && !loud(head)) head++;
          while (tail > head && !loud(tail)) tail--;
          let sum = 0;
          let n = 0;
          for (const d of ch) for (let i = head; i <= tail; i += 4) { sum += d[i] * d[i]; n++; }
          const rms = Math.sqrt(sum / Math.max(n, 1)) || .1;
          buffer = { buf, from: head / buf.sampleRate, to: (tail + 1) / buf.sampleRate, gain: Math.min(1, TARGET / rms) };
          return buffer;
        }).catch(error => { loading = null; throw error; });
      }
      return loading;
    }
    function build(a) {
      if (graph && graph.ctx === a) return graph;
      const eq = a.createBiquadFilter();
      eq.type = 'peaking';
      eq.frequency.value = 2500;
      eq.Q.value = .7;
      eq.gain.value = -6;
      const master = a.createGain();
      master.gain.value = 0;
      eq.connect(master).connect(a.destination);
      graph = { ctx: a, eq, master };
      return graph;
    }
    // 音量を target へなめらかに動かす
    function fade(target, sec) {
      if (!graph) return;
      const g = graph.master.gain;
      const now = graph.ctx.currentTime;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(target, now + sec);
    }
    const volume = () => (buffer ? buffer.gain : 0) * (ducked ? DUCK : 1);

    // 鳴らし始める（画面を押したあと・設定でオンにしたとき・画面に戻ったとき）。もう鳴っていれば何もしない
    function start() {
      if (!on() || document.hidden || src || starting) return;
      const a = sound.ready();
      if (!a) return;
      starting = true;
      load(a).then(({ buf, from, to }) => {
        starting = false;
        if (!on() || document.hidden || src) return;
        build(a);
        const s = a.createBufferSource();
        s.buffer = buf;
        s.loop = true;
        s.loopStart = from;
        s.loopEnd = to;
        s.connect(graph.eq);
        const at = from + (offset % (to - from));
        s.start(0, at);
        src = s;
        startedAt = a.currentTime - (at - from);
        fade(volume(), 2.5);
      }).catch(() => { starting = false; /* 読めなくても勉強は続ける。次に画面を押したときにまた試す */ });
    }
    function stop(sec = .6) {
      if (!src || !graph) return;
      const s = src;
      const a = graph.ctx;
      src = null;
      if (buffer) offset = (a.currentTime - startedAt) % (buffer.to - buffer.from);
      fade(0, sec);
      try { s.stop(a.currentTime + sec + .05); } catch { /* もう止まっている */ }
    }
    // 読み上げのあいだは小さくする。読み終わってすぐ戻すと、単語と例文のあいだで上下するので少し待つ
    function duck(talking, longestSec = 8) {
      clearTimeout(duckTimer);
      clearTimeout(safety);
      const set = value => {
        if (ducked === value) return;
        ducked = value;
        if (src) fade(volume(), value ? .2 : .9);
      };
      if (talking) {
        set(true);
        safety = setTimeout(() => set(false), longestSec * 1000); // 読み終わりの知らせが来なかったとき
      } else duckTimer = setTimeout(() => set(false), 700);
    }
    speech.onTalk(duck);
    const hide = () => stop(.3);
    document.addEventListener('visibilitychange', () => (document.hidden ? hide() : start()));
    window.addEventListener('pagehide', hide);
    return { start, stop, status: () => ({ playing: Boolean(src), ducked, level: graph ? graph.master.gain.value : 0, buffer }) };
  })();
  // Android だけ短く震わせる。画面に触れる前は、ブラウザが振動を許さない
  const buzz = pattern => {
    if (!store.data.settings.sound || !navigator.vibrate) return;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try { navigator.vibrate(pattern); } catch { /* 振動できない端末 */ }
  };

  /* ━━ 6. 学習の記録：日付・連続日数・レベル・復習の間隔 ━━ */
  const INTERVAL = [0, 1, 3, 7, 14, 30]; // 正解が続くほど、次に出すまでの日数をのばす
  const todayStat = () => store.data.days[dayKey()] || { q: 0, ok: 0 };
  function dayStat() {
    const key = dayKey();
    return store.data.days[key] || (store.data.days[key] = { q: 0, ok: 0, w: 0, g: 0, c: 0 });
  }
  function touchStreak() {
    const s = store.data.streak;
    const t = dayNo();
    if (s.last === t) return;
    s.count = s.last === t - 1 ? s.count + 1 : 1;
    s.last = t;
    s.best = Math.max(s.best, s.count);
  }
  function currentStreak() {
    const s = store.data.streak;
    const t = dayNo();
    return s.last === t || s.last === t - 1 ? s.count : 0;
  }
  function levelInfo(xp) {
    let level = 1; let need = 100; let rest = Math.max(0, xp);
    while (rest >= need) { rest -= need; level++; need = 100 + (level - 1) * 25; }
    return { level, into: rest, need, progress: rest / need };
  }
  function updateBox(map, id, ok, time) {
    const t = dayNo();
    const s = map[id] || (map[id] = { b: 0, d: t, n: 0, ok: 0 });
    s.n++;
    if (ok) { s.ok++; s.b = Math.min(s.b + 1, INTERVAL.length - 1); } else s.b = 0;
    // 何度もまちがえた問題は、正解しても次に出すまでを短めにする（2回で6割、4回で4割）
    const misses = s.n - s.ok;
    const shrink = misses >= 4 ? .4 : misses >= 2 ? .6 : 1;
    s.d = t + (ok ? Math.max(1, Math.round(INTERVAL[s.b] * shrink)) : 0);
    // 「まだ…」と言った単語は、1回正解しても、その日の復習にもう一度出す
    if (ok && s.hold) { s.hold = 0; s.d = t; }
    s.last = ok ? 1 : 0;
    s.at = Date.now();
    if (time != null) s.t = Math.round(time * 10) / 10;
  }

  /* 苦手の傾向。最近の答え（store.data.log）から、分野ごとの力・まちがえ方・まちがえやすい単語をつかむ。
     ここで出した結果で、次の問題の組み立て（nextGrammar・composeDaily）と、記録の画面の「苦手の傾向」を決める */
  const LOG_MAX = 300;
  function logAnswer(kind, id, ok, chose) {
    const log = store.data.log;
    log.push(ok || chose == null ? [dayNo(), kind, id, ok ? 1 : 0] : [dayNo(), kind, id, 0, chose]);
    if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX);
  }
  const dayOf = at => (at ? dayNo(new Date(at)) : -1);
  // 分野ごとの「いまの力」：最近12問の結果を重く、それまでの通算を半分の重さで見る。まだ解いていない分野は7割とみなす
  function catSkills() {
    const out = new Map(CATS.map(c => [c.id, { n: 0, ok: 0, rn: 0, rok: 0, acc: .7 }]));
    for (const g of GRAMMAR) {
      const s = store.data.gram[g.id];
      if (s) { const c = out.get(g.cat); c.n += s.n; c.ok += s.ok; }
    }
    const log = store.data.log;
    for (let i = log.length - 1; i >= 0; i--) {
      const [, kind, id, ok] = log[i];
      const c = kind === 'g' && out.get(GMAP.get(id)?.cat);
      if (!c || c.rn >= 12) continue;
      c.rn++;
      c.rok += ok;
    }
    for (const c of out.values()) c.acc = (c.rok + c.ok * .5 + 1.4) / (c.rn + c.n * .5 + 2);
    return out;
  }
  // まちがえ方：最近3週間の文法のまちがいを、「正解の品詞」と「選んだ品詞」の組み合わせで数える。
  // 品詞のまとまりがちがえば「副詞 ← 形容詞」、同じなら形まで見て「動詞（現在完了）← 動詞（過去形）」
  function confusions(days = 21) {
    const since = dayNo() - days;
    const counts = new Map();
    for (const [day, kind, id, ok, chose] of store.data.log) {
      if (kind !== 'g' || ok || chose == null || day < since) continue;
      const g = GMAP.get(id);
      const right = g?.notes[0]?.label;
      const picked = g?.notes[chose]?.label;
      if (!right || !picked || right === picked) continue;
      const pair = posClass(right) !== posClass(picked) ? [posClass(right), posClass(picked)] : [right, picked];
      const key = `${g.cat}|${pair[0]}|${pair[1]}`;
      const entry = counts.get(key) || { cat: g.cat, right: pair[0], chose: pair[1], n: 0, last: 0 };
      entry.n++;
      entry.last = Math.max(entry.last, day);
      counts.set(key, entry);
    }
    return [...counts.values()].sort((a, b) => (b.n - a.n) || (b.last - a.last));
  }
  // 分野ごとに、ねらって出したい「正解の品詞」（まちがえ方で多いもの）
  function aimsByCat() {
    const aims = new Map();
    for (const c of confusions()) {
      if (!aims.has(c.cat)) aims.set(c.cat, []);
      aims.get(c.cat).push(c.right);
    }
    return aims;
  }
  const aimHit = (g, aims) => (aims.get(g.cat) || []).some(r => r === g.rightClass || r === g.notes[0]?.label);
  // いま多めに出している分野（いまの力が7割2分より低いもの。低い順に2つまで）
  function weakFocus() {
    const skills = catSkills();
    const conf = confusions();
    return CATS.map(cat => ({ cat, ...skills.get(cat.id) }))
      .filter(x => x.rn + x.n >= 4 && x.acc < .72)
      .sort((a, b) => a.acc - b.acc)
      .slice(0, 2)
      .map(x => ({ ...x, conf: conf.find(k => k.cat === x.cat.id) || null }));
  }
  // まちがえやすい単語：まちがえた回数が多く、まだ定着していない語
  function weakWords(count = 5) {
    const map = store.data.words;
    return WORDS.filter(w => map[w.id] && map[w.id].n > map[w.id].ok && (map[w.id].last === 0 || map[w.id].b < 3))
      .sort((a, b) => ((map[b.id].n - map[b.id].ok) - (map[a.id].n - map[a.id].ok)) || ((map[b.id].at || 0) - (map[a.id].at || 0)))
      .slice(0, count);
  }
  // 類題：同じ分野で、正解の品詞が同じ問題を優先（まだ解いていないもの → 苦手なものの順）。今日もう解いた問題は出さない
  function similarGrammar(g, exclude) {
    const map = store.data.gram;
    const today = dayNo();
    const score = x => (x.rightClass === g.rightClass ? 0 : 2) + (map[x.id] ? 1 : 0);
    return GRAMMAR.filter(x => x.cat === g.cat && x.id !== g.id && !exclude.has(x.id) && dayOf(map[x.id]?.at) !== today)
      .sort((a, b) => (score(a) - score(b)) || ((map[a.id]?.b ?? -1) - (map[b.id]?.b ?? -1)))[0] || null;
  }
  const wordLearned = w => (store.data.words[w.id]?.b || 0) >= 3;
  const gramMastered = g => store.data.gram[g.id]?.last === 1;
  const timerSec = () => store.data.settings.timer;

  function startSet() {
    const now = store.data.profile.now;
    return now === '650-' ? SETS.findIndex(set => set.level === 2) : 0;
  }
  function setOrder() {
    const start = startSet();
    return [...SETS.slice(start), ...SETS.slice(0, start)];
  }
  function dueWords() {
    const t = dayNo();
    const map = store.data.words;
    return WORDS.filter(w => map[w.id] && map[w.id].d <= t)
      .sort((a, b) => (map[a.id].b - map[b.id].b) || (map[a.id].d - map[b.id].d));
  }
  function dueGrammar() {
    const t = dayNo();
    const map = store.data.gram;
    return GRAMMAR.filter(g => map[g.id] && map[g.id].d <= t)
      .sort((a, b) => (map[a.id].last - map[b.id].last) || (map[a.id].d - map[b.id].d));
  }
  function freshWords() {
    return setOrder().flatMap(set => set.words).filter(w => !store.data.words[w.id]);
  }
  // 品詞と語彙は本番でよく出るので、ほかの分野より多めに回す
  const WEIGHT = { pos: 3, vocab: 2 };
  // 次に出す文法の問題。adaptive（今日のレッスン・分野の練習）は苦手に合わせて配る：
  //  ・分野の重み ＝ 本番での出やすさ × e^(4.5 ×（0.7 − いまの力））（5倍まで）。いまの力が4割の分野は、
  //    7割（まだ解いていない分野と同じ）の約4倍、9割の分野の約10倍出る
  //  ・同じ分野の中では、まちがえ方で多い「正解の品詞」の問題を先に出す（副詞の所で形容詞を選びがちなら、副詞が入る問題）
  //  ・まだ解いていない問題がなくなった分野は、苦手な問題（箱の番号が小さいもの）から出し直す
  // adaptive でないとき（実戦20問）は本番の配分で、まだ解いていない問題を先に出す。
  // 配り方は「なめらかな重みつき順番」なので、同じ記録からはいつも同じ組み合わせになる（ホームの数と始めた中身がずれない）
  function nextGrammar(count, exclude = new Set(), cats = CATS.map(c => c.id), { adaptive = true } = {}) {
    const map = store.data.gram;
    const today = dayNo();
    const skills = adaptive ? catSkills() : null;
    const aims = adaptive ? aimsByCat() : new Map();
    const byAim = list => [...list.filter(g => aimHit(g, aims)), ...list.filter(g => !aimHit(g, aims))];
    const seenOrder = (a, b) => ((dayOf(map[a.id].at) === today) - (dayOf(map[b.id].at) === today))
      || (map[a.id].b - map[b.id].b) || ((map[a.id].at || 0) - (map[b.id].at || 0));
    const lists = cats.map(id => {
      const list = GRAMMAR.filter(g => g.cat === id && !exclude.has(g.id));
      return {
        id, cur: 0,
        weight: (WEIGHT[id] || 1) * (skills ? Math.min(5, Math.exp(4.5 * (.7 - skills.get(id).acc))) : 1),
        fresh: byAim(list.filter(g => !map[g.id])),
        seen: byAim(list.filter(g => map[g.id]).sort(seenOrder)),
      };
    });
    const out = [];
    const deal = take => {
      while (out.length < count) {
        const open = lists.filter(l => take(l).length);
        if (!open.length) return;
        const total = open.reduce((s, l) => s + l.weight, 0);
        open.forEach(l => { l.cur += l.weight; });
        const best = open.reduce((a, b) => (b.cur > a.cur ? b : a));
        best.cur -= total;
        out.push(take(best).shift());
      }
    };
    if (adaptive) deal(l => (l.fresh.length ? l.fresh : l.seen));
    else { deal(l => l.fresh); deal(l => l.seen); }
    return out;
  }
  function interleave(a, b) {
    const out = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i]) out.push(a[i]);
      if (b[i]) out.push(b[i]);
    }
    return out;
  }
  // 今日のレッスン：復習4割・新しい単語3割・残りを文法
  function composeDaily() {
    const N = store.data.profile.daily;
    const dw = dueWords();
    const dg = dueGrammar();
    const reviewTarget = Math.round(N * .4);
    const rW = [];
    const rG = [];
    for (let i = 0; rW.length + rG.length < reviewTarget && (rW.length < dw.length || rG.length < dg.length); i++) {
      if ((i % 2 === 0 && rW.length < dw.length) || rG.length >= dg.length) rW.push(dw[rW.length]);
      else rG.push(dg[rG.length]);
    }
    const nW = freshWords().slice(0, Math.min(Math.round(N * .3), 10));
    const nG = nextGrammar(Math.max(0, N - rW.length - rG.length - nW.length), new Set(rG.map(g => g.id)));
    return { rW, rG, nW, nG, focus: weakFocus() };
  }
  // 「いま多めに出しているもの」を1行で（ホーム・結果・記録で使う）
  function focusText(focus) {
    // 「品詞」（とくに副詞が入る問題）と「時制」。形のちがい（動詞（過去形））は、かっこの中だけを使う
    return focus.map((x, i) => {
      const right = x.conf && x.conf.right;
      const aim = i === 0 && right ? `（とくに${(right.match(/（(.+)）/) || [])[1] || right}が入る問題）` : '';
      return `「${x.cat.name}」${aim}`;
    }).join('と');
  }

  /* ━━ 7. ミミ ━━ */
  const mimi = window.createMimi({ calm });
  const screens = {};
  document.querySelectorAll('.screen').forEach(screen => { screens[screen.id.slice(2)] = screen; });
  let current = null;
  const bubble = () => (current ? screens[current].querySelector('.bubble') : null);
  const srSay = $('sr-say');
  let talkUntil = 0; // ミミの声（ピピッ）が鳴り終わる時刻
  function say(text, vars) {
    const line = fmt(text, vars);
    srSay.textContent = line; // 読み上げソフトには1文まとめて伝える
    const tl = mimi.say(bubble(), line, { blip: i => sound.play('blip', i) });
    talkUntil = tl && tl.talkEnd && store.data.settings.voice ? performance.now() + tl.talkEnd * 1000 : 0;
    return tl;
  }
  // 英語の読み上げを始めるまでの秒数。ミミの声と重なると聞き取りにくいので、鳴り終わってから読む
  const afterTalk = base => Math.max(base, (talkUntil - performance.now()) / 1000 + .15);
  function fmt(line, vars = {}) {
    const name = store.data.profile.name.trim();
    return line.replace(/\{name\}、?/g, name ? `${name}さん、` : '').replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? '');
  }
  document.querySelectorAll('.mimi-spot').forEach(spot => {
    const poke = () => { mimi.poke(); sound.play('pop'); if (current !== 'quiz' || round?.answered) say(pick(LINES.poke)); };
    spot.addEventListener('click', poke);
    spot.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); poke(); } });
  });

  /* ━━ 7-2. ミミの着せ替え（レベルや連続日数のごほうび） ━━
     アイテムは closet.js。持っている物・着ている物は store.data.closet。
     季節の物（サンタ帽）は、その月だけ使える（持ち物には入れず、月で決める） */
  const CLOSET = window.TOEIC_CLOSET || { items: [], tabs: [] };
  const ITEM = new Map(CLOSET.items.map(it => [it.id, it]));
  const isBasic = it => !Object.keys(it.unlock).length; // はじめから持っている物（いつものネクタイ・毛の色）
  const inSeason = it => new Date().getMonth() + 1 === it.unlock.season;
  function earned(it) {
    const u = it.unlock;
    if (u.season) return inSeason(it);
    if (u.level) return levelInfo(store.data.xp).level >= u.level;
    if (u.streak) return Math.max(store.data.streak.best || 0, currentStreak()) >= u.streak;
    if (u.perfect) return Boolean(store.data.closet.perfect);
    if (u.words) return WORDS.filter(wordLearned).length >= u.words;
    return true;
  }
  const owns = it => isBasic(it) || (it.unlock.season ? inSeason(it) : store.data.closet.owned.includes(it.id));
  // 新しく条件を満たした物を持ち物に入れ、入れた物を返す（結果の画面で知らせる）
  function syncCloset() {
    const c = store.data.closet;
    const added = CLOSET.items.filter(it => !isBasic(it) && !it.unlock.season && !c.owned.includes(it.id) && earned(it));
    added.forEach(it => { c.owned.push(it.id); c.fresh.push(it.id); });
    if (added.length) store.save();
    return added;
  }
  // いま着ている物。持っていない物・季節が終わった物は着ない
  function outfit() {
    const wear = store.data.closet.wear || {};
    const worn = slot => { const it = ITEM.get(wear[slot]); return it && it.slot === slot && owns(it) ? it : null; };
    const tie = worn('tie'), fur = worn('fur');
    return { head: worn('head'), face: worn('face'), neck: worn('neck'), hand: worn('hand'), tie: tie ? tie.color : '', fur: fur ? fur.fur : null };
  }
  const applyOutfit = () => mimi.dress(outfit());
  const isWorn = it => {
    const id = store.data.closet.wear[it.slot];
    if (it.slot === 'tie' || it.slot === 'fur') return id ? id === it.id : isBasic(it);
    return id === it.id;
  };
  const unlockText = it => {
    const u = it.unlock;
    if (u.level) return `Lv.${u.level}でもらえる`;
    if (u.streak) return `${u.streak}日連続でもらえる`;
    if (u.perfect) return '実戦20問で満点をとるともらえる';
    if (u.words) return `単語${u.words}語をぜんぶ定着させるともらえる`;
    if (u.season) return `${u.season}月だけ使える`;
    return '';
  };
  // 一覧の小さな絵：そのアイテムだけを着たミミの、アイテムのあたりを切り取る
  const THUMB_VIEW = { head: '14 -34 172 140', face: '22 40 156 92', neck: '30 98 140 112', hand: '140 122 70 70', tie: '58 106 84 70', fur: '0 0 200 214' };
  function thumb(it) {
    const box = make('span', 'closet-thumb');
    const wear = it.slot === 'tie' ? { tie: it.color } : it.slot === 'fur' ? { fur: it.fur } : { [it.slot]: it };
    box.innerHTML = window.mimiStatic(wear, THUMB_VIEW[it.slot]);
    return box;
  }
  const countable = () => CLOSET.items.filter(it => !isBasic(it));

  let closetTab = 'band';
  function openCloset() {
    stopRound();
    show('closet');
    // 新しい物があるタブから見せる
    const fresh = store.data.closet.fresh.map(id => ITEM.get(id)).filter(Boolean);
    if (fresh.length) closetTab = fresh[0].tab;
    renderCloset();
    say(fresh.length ? `新しいのが${fresh.length}つあるよ。どれにしようかな。` : pick(['どれを着ようかな。', 'にあうの、選んでね。', '今日はどれにする？']));
  }
  function renderCloset() {
    const c = store.data.closet;
    $('closet-count').textContent = `${countable().filter(owns).length} / ${countable().length}`;
    $('closet-tabs').replaceChildren(...CLOSET.tabs.map(t => {
      const b = make('button', 'closet-tab', t.name);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(t.id === closetTab));
      if (c.fresh.some(id => ITEM.get(id)?.tab === t.id)) b.append(make('i', 'dot'));
      b.addEventListener('click', () => { if (closetTab !== t.id) { closetTab = t.id; renderCloset(); } });
      return b;
    }));
    $('closet-grid').replaceChildren(...CLOSET.items.filter(it => it.tab === closetTab).map(it => {
      const have = owns(it);
      const b = make('button', `closet-item${have ? '' : ' locked'}`);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(have && isWorn(it)));
      b.append(thumb(it), make('b', null, it.name));
      if (!have) b.append(make('small', null, unlockText(it)));
      else if (c.fresh.includes(it.id)) b.append(make('small', 'new', '新しい'));
      b.addEventListener('click', () => wearItem(it));
      return b;
    }));
    // このタブの新しい物は、見たので印を消す（次に開いたときから）
    const before = c.fresh.length;
    c.fresh = c.fresh.filter(id => ITEM.get(id)?.tab !== closetTab);
    if (c.fresh.length !== before) store.save();
  }
  function wearItem(it) {
    if (!owns(it)) { mimi.setMood('think', { after: 1.6, then: 'smile' }); say(`${unlockText(it)}よ。いっしょにがんばろう！`); return; }
    const wear = store.data.closet.wear;
    const was = isWorn(it);
    // ネクタイと毛の色はいつも1つ。ほかは、着ている物をもう一度押すとはずす
    if (it.slot === 'tie' || it.slot === 'fur') wear[it.slot] = it.id;
    else wear[it.slot] = was ? null : it.id;
    store.save();
    applyOutfit();
    renderCloset();
    if (was && it.slot !== 'tie' && it.slot !== 'fur') { say('はずしたよ。'); return; }
    mimi.setMood('joy', { after: 1.4, then: 'smile' });
    mimi.hop(14);
    sound.play('pop');
    say(pick(['にあう？', 'どうかな？', 'これ、好き！', `${it.name}、いいね！`]));
  }
  $('closet-back').addEventListener('click', openProfile);
  $('closet-open').addEventListener('click', openCloset);
  $('result-closet-go').addEventListener('click', openCloset);
  $('closet-reset').addEventListener('click', () => {
    store.data.closet.wear = {};
    store.save();
    applyOutfit();
    renderCloset();
    say('いつものミミにもどったよ。');
  });
  // プロフィールの「ミミのきせかえ」の札
  function renderClosetCard() {
    const c = store.data.closet;
    const have = countable().filter(owns);
    $('closet-note').textContent = have.length
      ? `持っている物 ${have.length} / ${countable().length}。レベルが上がったり、続けて勉強したりすると増えていきます。`
      : `Lv.2 で最初のアイテムがもらえます。レベルが上がったり、続けて勉強したりすると増えていきます（全${countable().length}こ）。`;
    $('closet-new').hidden = !c.fresh.length;
    $('closet-new').textContent = `新しい ${c.fresh.length}`;
    const peek = (c.fresh.length ? c.fresh.map(id => ITEM.get(id)) : have.slice().reverse()).filter(Boolean).slice(0, 5);
    $('closet-peek').replaceChildren(...peek.map(thumb));
    $('closet-peek').hidden = !peek.length;
  }
  // 結果の画面：新しくもらった着せ替えを見せる（レベルアップの演出が終わるころに）
  function showNewItems(added) {
    const box = $('result-closet');
    box.hidden = !added.length;
    if (!added.length) return;
    $('result-closet-list').replaceChildren(...added.map(it => {
      const item = make('span', 'closet-got-item');
      item.append(thumb(it), make('span', null, it.name));
      return item;
    }));
    const line = added.length === 1 ? `「${added[0].name}」をもらったよ！着てみる？` : `新しい着せ替えを${added.length}つもらったよ！`;
    if (calm()) { gsap.delayedCall(2.4, () => say(line)); return; }
    gsap.fromTo(box, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: .45, ease: 'power3.out', delay: 2.2, clearProps: 'transform,opacity' });
    gsap.delayedCall(2.4, () => { say(line); mimi.setMood('joy', { after: 1.6, then: 'smile' }); });
  }
  syncCloset();
  applyOutfit();

  /* ━━ 8. 背景の動き（いちばん奥。ゆっくり漂う） ━━ */
  let ambient = [];
  function setupAmbient() {
    ambient.forEach(tween => tween.kill());
    ambient = [];
    const box = $('floaters');
    if (!box.children.length) {
      ['A', 'B', 'C', 'D', '?', '5', '★', '!', 'Q'].forEach((glyph, i) => {
        const span = make('span', null, glyph);
        span.style.left = `${(i * 37 + 7) % 92}%`;
        span.style.top = `${(i * 53 + 11) % 86 + 6}%`;
        span.style.fontSize = `${1.2 + (i % 3) * .55}rem`;
        box.append(span);
      });
    }
    const floaters = [...box.children];
    const blobs = [...document.querySelectorAll('.blob')];
    gsap.set([...floaters, ...blobs], { x: 0, y: 0, rotation: 0, scale: 1 });
    if (calm()) return;
    floaters.forEach((span, i) => ambient.push(gsap.to(span, {
      x: gsap.utils.random(-40, 40), y: gsap.utils.random(-60, 60), rotation: gsap.utils.random(-25, 25),
      duration: gsap.utils.random(7, 13), ease: 'sine.inOut', yoyo: true, repeat: -1, delay: -i,
    })));
    blobs.forEach((blob, i) => ambient.push(gsap.to(blob, {
      x: (i % 2 ? -1 : 1) * gsap.utils.random(40, 90), y: gsap.utils.random(-60, 60), scale: gsap.utils.random(.9, 1.15),
      duration: gsap.utils.random(14, 20), ease: 'sine.inOut', yoyo: true, repeat: -1,
    })));
  }

  /* ━━ 9. 画面の切り替え ━━ */
  // 下のタブ（左から）：プロフィール・文法・ホーム・単語・設定
  const TABBED = ['profile', 'grammar', 'home', 'words', 'settings'];
  const tabsEl = $('tabs');
  const tabButtons = [...tabsEl.querySelectorAll('.tab')];
  let pillPlaced = false;

  function placePill(name, animate) {
    const tab = tabButtons.find(t => t.dataset.go === name);
    if (!tab || tabsEl.hidden) return;
    const pill = $('tab-pill');
    const x = tab.offsetLeft + tab.offsetWidth / 2 - pill.offsetWidth / 2;
    if (!animate || !pillPlaced || calm()) { gsap.set(pill, { x }); pillPlaced = true; return; }
    gsap.timeline()
      .to(pill, { x, duration: .55, ease: 'elastic.out(1, .75)' })
      .fromTo(pill, { scaleX: 1.4 }, { scaleX: 1, duration: .5, ease: 'power3.out' }, 0);
    gsap.fromTo(tab.querySelector('.icon'), { y: 0 }, { keyframes: { y: [0, -6, 0] }, duration: .42, ease: 'power2.out' });
  }

  function show(name) {
    const next = screens[name];
    const same = current === name;
    for (const [key, screen] of Object.entries(screens)) screen.hidden = key !== name;
    document.body.dataset.screen = name;
    closeGloss();
    const tabbed = TABBED.includes(name);
    const wasHidden = tabsEl.hidden;
    tabsEl.hidden = !tabbed;
    document.body.classList.toggle('no-tabs', !tabbed);
    if (tabbed) {
      tabButtons.forEach(t => (t.dataset.go === name ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current')));
      placePill(name, !wasHidden);
    }
    if (!same) { window.scrollTo(0, 0); hush(); }
    const spot = next.querySelector('.mimi-spot');
    const moved = spot && mimi.el.parentNode !== spot;
    if (moved) spot.append(mimi.el);
    if (!same) {
      next.querySelectorAll('.bubble').forEach(b => { b.querySelector('.bubble-text').textContent = ''; gsap.set(b, { opacity: 0 }); });
      if (moved && current) mimi.hop(12);
      enter(next);
      // 押したボタンが前の画面ごと隠れたら、キーボードや読み上げソフトの位置を新しい画面へ移す
      const active = document.activeElement;
      if (active && active !== document.body && active.closest('.screen[hidden]')) {
        next.tabIndex = -1;
        next.focus({ preventScroll: true });
      }
    }
    current = name;
    syncHistory(name);
  }

  /* Android の戻るボタン（とブラウザの「戻る」）。
     ホーム以外の画面にいるあいだは、履歴に「しおり」を1つだけ置く。戻るを押すとしおりが消えて popstate が届くので、
     そのとき1つ上の画面へ移る。ホームで戻ると、Android のふつうの動きどおりアプリを閉じる */
  let guarded = Boolean(history.state && history.state.mimi); // 再読み込みしたとき、しおりの上にいることがある
  let dropping = false; // こちらから history.back() でしおりを片づけている最中
  let guardLater = false; // 片づけている最中に別の画面へ移ったら、片づけが終わってからしおりを置く
  function syncHistory(name) {
    const root = name === 'home' || name === 'welcome';
    // history.back() は少しあとで効く。そのあいだに pushState すると、戻りすぎてアプリの外へ出てしまう
    if (dropping) { guardLater = !root; return; }
    if (!root && !guarded) {
      history.pushState({ mimi: 1 }, '');
      guarded = true;
    } else if (root && guarded) {
      guarded = false;
      dropping = true;
      history.back();
    }
  }
  window.addEventListener('popstate', e => {
    if (dropping) {
      dropping = false;
      if (guardLater) { guardLater = false; history.pushState({ mimi: 1 }, ''); guarded = true; }
      return;
    }
    if (e.state && e.state.mimi) { guarded = true; return; } // 「進む」でしおりへ戻ってきた
    guarded = false;
    goUp();
  });
  function goUp() {
    if (document.getElementById('ask').open) return;
    if (current === 'quiz') { askQuit(); return; }
    if (current === 'cards') { openWords(); return; }
    if (current === 'lesson') { openGrammar(); return; }
    if (current === 'closet') { openProfile(); return; }
    if (['words', 'grammar', 'profile', 'settings', 'result'].includes(current)) goHome(current === 'result');
  }

  // 画面に入るときの動き：上のまとまりから順に、下から浮かび上がる（合計0.4秒以内）
  function enter(screen) {
    const items = [...screen.querySelectorAll('.rise')].filter(node => !node.closest('[hidden]'));
    if (!items.length) return;
    if (calm()) { gsap.fromTo(items, { opacity: 0 }, { opacity: 1, duration: .2, clearProps: 'opacity' }); return; }
    gsap.fromTo(items, { y: 18, opacity: 0 }, {
      y: 0, opacity: 1, duration: .5, ease: 'power3.out', stagger: Math.min(.06, .4 / items.length), clearProps: 'transform,opacity',
    });
  }

  tabButtons.forEach(tab => tab.addEventListener('click', () => {
    const go = tab.dataset.go;
    if (go === current) return;
    ({ home: goHome, words: openWords, grammar: openGrammar, profile: openProfile, settings: openSettings })[go]();
  }));
  window.addEventListener('resize', () => { if (TABBED.includes(current)) placePill(current, false); });

  /* ━━ 10. 小さな部品：輪・帯・数字・紙吹雪 ━━ */
  function setRing(el, frac, { dur = .9, from = 0 } = {}) {
    frac = clamp(frac, 0, 1);
    el.style.visibility = frac > 0 || from > 0 ? 'visible' : 'hidden';
    if (hasDraw) {
      gsap.fromTo(el, { drawSVG: `0% ${from * 100}%` }, { drawSVG: `0% ${Math.max(frac * 100, .01)}%`, duration: calm() ? 0 : dur, ease: 'power3.out' });
      return;
    }
    const len = 2 * Math.PI * Number(el.getAttribute('r'));
    el.style.strokeDasharray = `${len * frac} ${len}`;
  }
  const setBar = (el, frac, dur = .8, delay = 0) => gsap.to(el, { scaleX: clamp(frac, 0, 1), duration: calm() ? 0 : dur, delay, ease: 'power3.out' });
  function countTo(el, to, { from = 0, dur = .8, delay = 0, format = v => String(Math.round(v)) } = {}) {
    const box = { v: from };
    el.textContent = format(calm() ? to : from);
    if (calm()) return;
    gsap.to(box, { v: to, duration: dur, delay, ease: 'power2.out', onUpdate: () => { el.textContent = format(box.v); } });
  }

  const fx = $('fx');
  const BITS = ['#f2b43c', '#8a7d70', '#4fae86', '#efb3a6', '#ddd2c2', '#ffffff']; // 山吹・トープ・翡翠・ほおの色・グレージュ・白（くすんだ色にそろえる）
  function confetti(x, y, { count = 18, spread = 70, up = -90, power = 1 } = {}) {
    if (calm()) return;
    for (let i = 0; i < count; i++) {
      const bit = make('i', i % 3 === 0 ? 'bit round' : 'bit');
      bit.style.background = BITS[i % BITS.length];
      fx.append(bit);
      gsap.set(bit, { x: x + gsap.utils.random(-14, 14), y, rotation: gsap.utils.random(0, 360), scale: gsap.utils.random(.55, 1.15) });
      const life = gsap.utils.random(1, 1.5);
      if (hasPhysics) {
        gsap.to(bit, {
          duration: life, ease: 'none', rotation: `+=${gsap.utils.random(-540, 540)}`,
          physics2D: { velocity: gsap.utils.random(320, 640) * power, angle: up + gsap.utils.random(-spread, spread), gravity: 1150 },
          onComplete: () => bit.remove(),
        });
      } else {
        gsap.to(bit, { duration: life, x: `+=${gsap.utils.random(-140, 140)}`, y: `+=${gsap.utils.random(80, 240)}`, ease: 'power1.in', onComplete: () => bit.remove() });
      }
      gsap.to(bit, { opacity: 0, duration: .35, delay: life - .4 });
    }
  }
  function confettiFrom(el, opts) {
    const r = el.getBoundingClientRect();
    confetti(r.left + r.width * gsap.utils.random(.3, .7), r.top + r.height * .35, opts);
  }
  function floatText(el, text) {
    if (calm()) return;
    const r = el.getBoundingClientRect();
    const tag = make('span', 'plus', text);
    fx.append(tag);
    gsap.set(tag, { x: r.right - 90, y: r.top + 6 });
    gsap.timeline({ onComplete: () => tag.remove() })
      .fromTo(tag, { scale: .6, opacity: 0 }, { scale: 1, opacity: 1, duration: .25, ease: 'back.out(3)' })
      .to(tag, { y: '-=46', duration: .9, ease: 'power2.out' }, 0)
      .to(tag, { opacity: 0, duration: .3 }, .65);
  }
  function ripple(btn, e) {
    if (calm() || btn.getAttribute('aria-disabled') === 'true') return;
    const r = btn.getBoundingClientRect();
    const dot = make('span', 'ripple');
    dot.style.left = `${e.clientX - r.left}px`;
    dot.style.top = `${e.clientY - r.top}px`;
    btn.append(dot);
    gsap.fromTo(dot, { scale: 0, opacity: .16 }, { scale: Math.max(r.width, r.height) / 9, opacity: 0, duration: .6, ease: 'power2.out', onComplete: () => dot.remove() });
  }

  // ボタンの軽い音
  document.addEventListener('click', e => {
    if (e.target.closest('.btn, .tile, .tab, .opt, .seg button, .set-btns button, .round-btn, .switch, .say-btn')) sound.play('tap');
  });
  // 押した感じ：指が触れたら is-pressed を付け、離したら（短いタップでも0.11秒は見せてから）外す。
  // iPhone の Safari は :active がほとんど出ないので、CSS の :active と同じ見た目をこのクラスでも出す
  const PRESSABLE = '.btn, .round-btn, .tile, .opt, .choice, .set-btns button, .seg button, .say-btn';
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest(PRESSABLE);
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    el.classList.add('is-pressed');
    const start = performance.now();
    const release = () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      setTimeout(() => el.classList.remove('is-pressed'), Math.max(0, 110 - (performance.now() - start)));
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
  });
  document.addEventListener('touchstart', () => {}, { passive: true }); // iPhone で :active を効かせる

  // 音と読み上げを使える状態にする。ブラウザは、画面を押すまで音を出させない。
  // iPhone の Safari や Android は、指が触れた瞬間（pointerdown）ではなく、離したとき（touchend・click）を「押した」と数える。
  // 別のアプリから戻った直後なども音が止められていることがあるので、止まっていれば押すたびに戻す（効果音を切っていても）
  const wakeAudio = e => {
    sound.ready();
    if (e.type !== 'pointerdown') speech.prime();
  };
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach(type => document.addEventListener(type, wakeAudio, { capture: true, passive: true }));
  // BGM も画面を押してから鳴らす（ブラウザは押す前に音を出させない）。止まっていたら、押すたびにまた試す
  document.addEventListener('pointerdown', () => bgm.start(), { capture: true });

  /* ━━ 11. はじめての案内 ━━ */
  let welcomeStep = 0;
  const WELCOME = [
    { say: 'はじめまして！ミミだよ。TOEIC 750点まで、いっしょにがんばろうね。', build: box => {
      const go = make('button', 'btn wide', 'よろしくね！');
      go.type = 'button';
      go.addEventListener('click', () => nextWelcome());
      box.append(go);
    } },
    { say: 'なんて呼べばいい？', build: box => {
      const input = make('input', 'field');
      input.maxLength = 12;
      input.placeholder = '呼び名（あとで変えられます）';
      input.autocomplete = 'nickname';
      input.value = store.data.profile.name;
      const ok = make('button', 'btn wide', 'これで決定');
      ok.type = 'button';
      const skip = make('button', 'btn ghost wide', '呼び名なしで進む');
      skip.type = 'button';
      ok.addEventListener('click', () => { store.data.profile.name = input.value.trim().slice(0, 12); nextWelcome(); });
      skip.addEventListener('click', () => { store.data.profile.name = ''; nextWelcome(); });
      input.addEventListener('keydown', e => { if (e.key === 'Enter') ok.click(); });
      box.append(input, ok, skip);
    } },
    { say: 'いまのTOEICのスコアはどれくらい？', key: 'now', opts: [['none', 'まだ受けたことがない'], ['~550', '550点くらいまで'], ['550-650', '550〜650点'], ['650-', '650点より上']] },
    { say: '目標は何点にする？', key: 'goal', opts: [[650, '650点'], [700, '700点'], [750, '750点', 'おすすめ'], [800, '800点以上']] },
    { say: '1日にどれくらいやる？', key: 'daily', opts: [[10, '10問', '約5分'], [20, '20問', '約10分'], [30, '30問', '約15分']] },
    { say: '準備できた！{name}、まずは今日のレッスンをやってみよう。', build: box => {
      const go = make('button', 'btn wide', '今日のレッスンをはじめる');
      go.type = 'button';
      go.addEventListener('click', () => finishWelcome(true));
      const home = make('button', 'btn ghost wide', 'ホームを見る');
      home.type = 'button';
      home.addEventListener('click', () => finishWelcome(false));
      box.append(go, home);
    } },
  ];
  function startWelcome() {
    welcomeStep = 0;
    show('welcome');
    renderWelcome(true);
  }
  function renderWelcome(first) {
    const step = WELCOME[welcomeStep];
    const box = $('welcome-step');
    const fill = () => {
      box.replaceChildren();
      if (step.opts) {
        const list = make('div', 'opts');
        step.opts.forEach(([value, label, note]) => {
          const btn = make('button', 'opt');
          btn.type = 'button';
          btn.append(make('span', null, label));
          if (note) btn.append(make('small', null, note));
          btn.setAttribute('aria-pressed', String(store.data.profile[step.key] === value));
          btn.addEventListener('click', () => {
            store.data.profile[step.key] = value;
            list.querySelectorAll('.opt').forEach(o => o.setAttribute('aria-pressed', String(o === btn)));
            gsap.fromTo(btn, { scale: .96 }, { scale: 1, duration: .5, ease: 'elastic.out(1, .5)' });
            gsap.delayedCall(calm() ? 0 : .28, nextWelcome);
          });
          list.append(btn);
        });
        box.append(list);
      } else step.build(box);
      if (!calm()) gsap.from(box.querySelectorAll('.btn, .opt, .field'), { y: 16, opacity: 0, duration: .4, ease: 'power3.out', stagger: .06, delay: first ? .5 : .05 });
      const input = box.querySelector('.field');
      if (input && !first) setTimeout(() => input.focus({ preventScroll: true }), 350);
    };
    const dots = $('welcome-dots');
    dots.replaceChildren(...WELCOME.map((_, i) => make('i', i === welcomeStep ? 'on' : '')));
    if (first || calm()) fill();
    else gsap.to(box, { opacity: 0, y: -10, duration: .15, ease: 'power2.in', onComplete: () => { gsap.set(box, { opacity: 1, y: 0 }); fill(); } });
    if (first) {
      mimi.enter();
      gsap.delayedCall(.55, () => say(step.say));
      gsap.delayedCall(1.25, () => mimi.wave());
    } else {
      say(step.say);
      if (welcomeStep === WELCOME.length - 1) mimi.cheer({ height: 34 });
      else mimi.hop(14);
    }
  }
  function nextWelcome() {
    if (welcomeStep >= WELCOME.length - 1) return;
    welcomeStep++;
    store.save();
    renderWelcome(false);
  }
  function finishWelcome(start) {
    store.data.onboarded = true;
    store.save();
    if (start) startDaily();
    else goHome();
  }

  /* ━━ 12. ホーム ━━ */
  let greeted = false;
  function timeSlot(h = new Date().getHours()) {
    if (h >= 5 && h < 11) return 'morning';
    if (h >= 11 && h < 17) return 'day';
    if (h >= 17 && h < 23) return 'evening';
    return 'night';
  }
  function homeLine(after) {
    const goal = store.data.profile.daily;
    if (!greeted) {
      greeted = true;
      if (prevVisit != null && dayNo() - prevVisit >= 2) return pick(LINES.back);
      const streak = currentStreak();
      if (streak >= 2) return fmt(pick(LINES.streak), { n: streak });
    }
    // 着せ替えを始めたことを、最初のアイテムを持っている人に一度だけ伝える
    if (!store.data.closet.intro && store.data.closet.owned.length) {
      store.data.closet.intro = true;
      store.save();
      return '着せ替えができるようになったよ！プロフィールの「きせかえる」から選んでね。';
    }
    if (todayStat().q >= goal) return pick(LINES.goalDone);
    if (after) return pick(['おかえり！つづけてやる？', 'いい調子！次は何をやろうか。', 'ひと休みしたら、またやろうね。']);
    return pick(LINES.hello[timeSlot()]);
  }
  function goHome(after = false) {
    stopRound();
    show('home');
    renderHome();
    say(homeLine(after));
    if (!after) mimi.wave();
  }
  function renderHome() {
    const d = store.data;
    const goal = d.profile.daily;
    const now = new Date();
    const today = todayStat();
    $('home-date').textContent = `${now.getMonth() + 1}月${now.getDate()}日（${'日月火水木金土'[now.getDay()]}）`;
    const hello = { morning: 'おはよう', day: 'こんにちは', evening: 'こんばんは', night: 'こんばんは' }[timeSlot()];
    // 名前があれば「おはよう、○○さん」と1行で。名前は途中で折り返さない（CSS の .hello-name）
    const helloEl = $('home-hello');
    if (d.profile.name) helloEl.replaceChildren(`${hello}、`, make('span', 'hello-name', `${d.profile.name}さん`));
    else helloEl.textContent = hello;
    const lv = levelInfo(d.xp);
    $('home-lv-n').textContent = `Lv.${lv.level}`;
    setBar($('home-lvbar'), lv.progress);
    $('home-streak-n').textContent = String(currentStreak());

    const plan = composeDaily();
    const done = today.q >= goal;
    $('today-sub').textContent = done ? '今日の目標は達成！おかわりもできるよ' : `あと${goal - today.q}問で今日の目標`;
    const chips = [];
    if (plan.rW.length + plan.rG.length) chips.push(`復習 ${plan.rW.length + plan.rG.length}`);
    if (plan.nW.length) chips.push(`新しい単語 ${plan.nW.length}`);
    if (plan.nG.length) chips.push(`文法 ${plan.nG.length}`);
    $('today-chips').replaceChildren(...chips.map(text => make('span', null, text)));
    // 苦手な分野を多めにしているときは、それも見せる
    if (plan.focus.length && plan.nG.length) $('today-chips').append(make('span', 'chip-focus', `苦手な${plan.focus[0].cat.name}を多めに`));
    $('today-goal').textContent = `/${goal}問`;
    countTo($('today-num'), today.q);
    setRing($('today-ring'), today.q / goal);
    $('today-go-label').textContent = done ? 'もう1セットやる' : today.q > 0 ? 'つづきをやる' : 'はじめる';

    const learned = WORDS.filter(wordLearned).length;
    const studied = WORDS.filter(w => store.data.words[w.id]).length;
    const mastered = GRAMMAR.filter(gramMastered).length;
    const due = dueWords().length + dueGrammar().length;
    // 定着（3回続けて正解）は時間がかかるので、学習を始めた語の数もいっしょに見せる
    $('tile-words').textContent = `定着 ${learned} / ${WORDS.length}語（学習 ${studied}）`;
    $('path-title').textContent = `${d.profile.goal}点への道のり`;
    $('tile-grammar').textContent = `正解 ${mastered} / ${GRAMMAR.length}問`;
    $('tile-review').textContent = due ? `${due}問たまっています` : 'いまはありません';
    $('tile-review-btn').disabled = !due;
    $('tile-drill').textContent = `1問${timerSec() || 20}秒・時間を計る`;
    $('home-tip').textContent = LINES.tips[dayNo() % LINES.tips.length];
    $('path-words-n').textContent = `${learned}/${WORDS.length}`;
    $('path-grammar-n').textContent = `${mastered}/${GRAMMAR.length}`;
    setBar($('path-words'), learned / WORDS.length, .9, .15);
    setBar($('path-grammar'), mastered / GRAMMAR.length, .9, .25);
  }
  $('today-go').addEventListener('click', () => startDaily());
  document.querySelectorAll('#s-home .tile').forEach(tile => tile.addEventListener('click', () => {
    ({ words: openWords, grammar: openGrammar, review: startReview, drill: startDrill })[tile.dataset.act]();
  }));

  /* ━━ 13. 問題の組み立て ━━ */
  const WORD_CHARS = "A-Za-zÀ-ÿ'-";
  const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function stemOf(en) {
    return en.length > 4 ? en.replace(/(e|y)$/, '') : en;
  }
  // 例文：単語ごとの span.w に分け（タップで意味が出る）、見出し語（活用した形も）に印をつける。
  // 印の語をタップすると、単語帳の意味が出る（wordRef）
  function exampleNode(w) {
    const p = make('p', 'tapw');
    p.lang = 'en';
    const re = new RegExp(`(^|[^${WORD_CHARS}])(${escapeRe(stemOf(w.en))}[A-Za-zÀ-ÿ]*)`, 'i');
    const m = w.ex.match(re);
    if (!m) { addWords(p, w.ex); return p; }
    const start = m.index + m[1].length;
    addWords(p, w.ex.slice(0, start));
    const mark = make('mark');
    const head = make('span', 'w', m[2]);
    head.wordRef = w;
    mark.append(head);
    p.append(mark);
    addWords(p, w.ex.slice(start + m[2].length));
    return p;
  }
  // 意味が重なる語（「空いている」と「空いている、利用できる」など）は、選択肢に並べない
  const senses = ja => ja.replace(/（[^）]*）/g, '').split(/[、,]/).map(s => s.trim()).filter(Boolean);
  function overlaps(a, b) {
    const sa = senses(a.ja);
    return senses(b.ja).some(s => sa.includes(s));
  }
  // 前にこの語と取りちがえた語（store の mix）は、まちがえやすさを確かめるため、選択肢に入れる（2つまで）
  function wordChoices(w, field) {
    const fits = x => x.pos === w.pos && x.id !== w.id && x[field] !== w[field] && !overlaps(w, x);
    const pool = WORDS.filter(fits);
    const near = pool.filter(x => SETS[x.set].level === SETS[w.set].level);
    const mixed = wordLearned(w) ? [] : (store.data.words[w.id]?.mix || []).map(id => WORD.get(id)).filter(x => x && fits(x)).slice(0, 2);
    const picks = [];
    for (const x of [...mixed, ...shuffle(near.length >= 6 ? near : pool)]) {
      if (picks.length === 3) break;
      if (picks.some(p => p.id === x.id || p[field] === x[field] || overlaps(p, x))) continue;
      picks.push(x);
    }
    return shuffle([{ text: w[field], right: true, word: w }, ...picks.map(x => ({ text: x[field], right: false, word: x }))]);
  }
  function wordMode(w, fresh) {
    const b = store.data.words[w.id]?.b || 0;
    if (fresh || b < 1) return 'meaning';
    const modes = ['meaning', 'reverse'];
    if (b >= 2 && speech.supported && store.data.settings.speak) modes.push('listen');
    return pick(modes);
  }
  function buildQuestion(item) {
    if (item.type === 'intro') return { kind: 'intro', item, word: item.word, tag: item.again ? 'もう一度　新しい単語' : '新しい単語', tagClass: 'sun' };
    if (item.type === 'grammar') {
      const g = item.g;
      const name = CAT.get(g.cat).name;
      return {
        kind: 'grammar', item, g, timed: round.seconds > 0,
        // 文法は全部 Part 5 なので、札には分野の名前だけを出す（実戦20問は本番と同じく分野を伏せる）
        tag: item.similar ? `類題　${name}` : item.again ? `もう一度　${name}` : round.drill ? 'Part 5' : name,
        tagClass: item.similar || item.again ? 'bad' : '',
        choiceLang: 'en',
        // oi は grammar.js の並びでの番号（0が正解）。まちがえ方の記録に使う
        choices: shuffle(g.opts.map((text, i) => ({ text, right: i === 0, oi: i, note: g.notes[i] || null }))),
      };
    }
    const w = item.word;
    const mode = item.mode || wordMode(w, item.fresh);
    const tag = item.again ? 'もう一度　単語' : item.review ? '復習　単語' : '単語';
    const tagClass = item.review || item.again ? 'bad' : 'sun';
    if (mode === 'reverse') return { kind: 'reverse', item, word: w, tag, tagClass, choiceLang: 'en', choices: wordChoices(w, 'en') };
    return { kind: mode, item, word: w, tag, tagClass, choiceLang: 'ja', choices: wordChoices(w, 'ja') };
  }

  /* ━━ 14. 問題を解く ━━ */
  let round = null;
  const quizEls = { card: $('qcard'), choices: $('choices'), explain: $('explain'), foot: $('quiz-foot'), next: $('quiz-next') };

  function startRound({ title, kind, items, seconds = timerSec(), drill = false, focus = [] }) {
    if (!items.length) return;
    stopRound();
    round = {
      title, kind, items, drill, seconds, focus,
      i: -1, results: [], combo: 0, best: 0, xp: 0, added: 0,
      xpBefore: store.data.xp, dayBefore: todayStat().q, q: null, answered: false, busy: false,
    };
    show('quiz');
    nextQuestion();
  }
  function stopRound() {
    stopTimer();
    hush();
    mimi.lockGaze(null);
    mimi.hurry(false);
  }

  function sayButton(text, rate) {
    const btn = make('button', 'say-btn');
    btn.type = 'button';
    btn.setAttribute('aria-label', '発音を聞く');
    btn.append(icon('sound'));
    btn.addEventListener('click', e => { e.stopPropagation(); speakWith(btn, text, rate); });
    return btn;
  }
  function speakWith(btn, text, rate) {
    cancelSpeakLater(); // 自分で押したときは、予約していた読み上げより優先する
    if (btn) btn.classList.add('on');
    const ok = speech.speak(text, { rate, onEnd: () => { if (btn) btn.classList.remove('on'); } });
    if (!ok) {
      if (btn) btn.classList.remove('on');
      say('この端末では読み上げが使えないみたい。');
    }
  }
  // 文を単語ごとの span.w に分ける（タップで意味を出す・入るときの動きに使う）
  function addWords(parent, chunk, className = 'w') {
    chunk.split(/(\s+)/).forEach(part => {
      if (!part) return;
      if (/^\s+$/.test(part)) parent.append(part);
      else parent.append(make('span', className, part));
    });
  }
  // 解説の文：空欄に正解を入れて <b> で囲む。正解の単語をタップすると、その選択肢の品詞と意味が出る
  function filledSentence(text, answer, note) {
    const p = make('p', 'tapw');
    p.lang = 'en';
    const [before, after = ''] = text.split('-------');
    addWords(p, before);
    const b = make('b');
    addWords(b, answer, 'w ans');
    b.querySelectorAll('.ans').forEach(span => { span.answerNote = note; });
    p.append(b);
    addWords(p, after);
    return p;
  }
  function sentenceNode(text, fill) {
    const p = make('p', 'qtext tapw');
    p.lang = 'en';
    const [before, after = ''] = text.split('-------');
    addWords(p, before);
    const blank = make('span', 'blank', fill || ' ');
    blank.setAttribute('aria-label', fill || '空欄');
    p.append(blank);
    addWords(p, after);
    return p;
  }

  /* ━━ 14b. 単語の意味の吹き出し（問題文の単語をタップ） ━━
     意味は js/gloss.js。2語以上の決まった言い方（TOEIC_PHRASES）は、文の中にそろって見えているときだけ出す。
     答える前は空欄があるので、空欄をまたぐ言い方（responsible for など、答えにつながるもの）は出ない */
  const glossEl = make('div', 'gloss');
  glossEl.hidden = true;
  glossEl.setAttribute('role', 'status');
  document.body.append(glossEl);
  let glossFor = null;
  const cleanWord = raw => raw.replace(/^[^A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ]+$/g, '');
  function lookUpWord(spans, i) {
    const raw = spans[i].textContent;
    const word = cleanWord(raw);
    if (!word || /\d/.test(raw)) return null; // 5th や 8:15 などの数字はのぞく
    const prev = i > 0 ? cleanWord(spans[i - 1].textContent).toLowerCase() : '';
    const base = word.replace(/'s$/i, '');
    // 例文の見出し語：単語帳の意味を出す
    const ref = spans[i].wordRef;
    if (ref) return { word: base, ja: ref.ja, lemma: ref.en, pos: POS_JA[ref.pos], own: null };
    if (/^(mr|ms|mrs|dr)$/.test(prev) && /^[A-Z]/.test(word)) return { word: base, name: true };
    const entry = GLOSS[base.toLowerCase()];
    // gloss.js になければ、単語帳の300語（同じつづり）の意味を使う
    const own = WORD_BY_EN.get(base.toLowerCase());
    if (!entry && own) return { word: base, ja: own.ja, lemma: own.en, pos: POS_JA[own.pos], own };
    if (!entry) return null;
    const [pos, ja, lemma] = entry.split('|');
    return {
      word: base, ja, lemma,
      pos: pos.split(',').map(code => GLOSS_POS[code] || code).join('・'),
      own: WORD_BY_EN.get((lemma || base).toLowerCase()) || WORD_BY_EN.get(base.toLowerCase()) || null,
    };
  }
  // この単語を含む決まった言い方（長いものが先）。spans には空欄も入れて、空欄をまたぐ言い方が見つからないようにする
  function phraseAt(spans, i) {
    const keys = spans.map(s => (s.classList.contains('blank') ? '\u0000' : cleanWord(s.textContent).toLowerCase()));
    for (const ph of PHRASES) {
      for (let j = 0; j < ph.words.length; j++) {
        const start = i - j;
        if (start < 0 || start + ph.words.length > keys.length) continue;
        if (ph.words.every((w, k) => keys[start + k] === w)) return { ...ph, from: start, to: start + ph.words.length };
      }
    }
    return null;
  }
  function closeGloss() {
    if (glossEl.hidden) return;
    glossEl.hidden = true;
    document.querySelectorAll('.w.g-on, .w.g-ph').forEach(s => s.classList.remove('g-on', 'g-ph'));
    glossFor = null;
  }
  function openGloss(span) {
    if (glossFor === span) { closeGloss(); return; }
    const spans = [...span.closest('p').querySelectorAll('.w, .blank')];
    const i = spans.indexOf(span);
    const note = span.answerNote || null;
    const info = note ? null : lookUpWord(spans, i);
    const phrase = phraseAt(spans, i);
    if (!note && !info && !phrase) return;
    closeGloss();
    glossFor = span;
    span.classList.add('g-on');
    if (phrase) spans.slice(phrase.from, phrase.to).forEach(s => s.classList.add('g-ph'));
    const box = [];
    const head = make('p', 'gloss-head');
    const en = make('b', null, note ? span.closest('b').textContent : info ? info.word : cleanWord(span.textContent));
    en.lang = 'en';
    head.append(en);
    if (info && info.lemma && info.lemma.toLowerCase() !== info.word.toLowerCase()) {
      const base = make('small', null, '元の形 ');
      const b = make('span', null, info.lemma);
      b.lang = 'en';
      base.append(b);
      head.append(base);
    }
    box.push(head);
    const line = make('p', 'gloss-ja');
    if (note) line.append(make('span', `ptag t-${posTone(note.label)}`, note.label), note.ja);
    else if (info && info.name) line.append(make('span', 'ptag', '名前'), '人の名前');
    else if (info) line.append(make('span', `ptag t-${posTone(info.pos)}`, info.pos), info.ja);
    if (line.childNodes.length) box.push(line);
    if (phrase) {
      const ph = make('p', 'gloss-ph');
      const b = make('b', null, phrase.text);
      b.lang = 'en';
      ph.append(b, phrase.ja);
      box.push(ph);
    }
    if (info && info.own) box.push(make('p', 'gloss-own', `単語帳にある語（セット${info.own.set + 1}「${SETS[info.own.set].name}」）`));
    glossEl.replaceChildren(...box);
    glossEl.hidden = false;
    placeGloss(span);
    if (!store.data.hint.glossUsed) { store.data.hint.glossUsed = 1; store.save(); }
    mimi.lookAt(glossEl);
    if (!calm()) gsap.fromTo(glossEl, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: .2, ease: 'power3.out', clearProps: 'opacity,transform' });
  }
  // 単語の上に出す。上に場所がなければ下に。左右は画面からはみ出さないようにずらす
  function placeGloss(span) {
    const r = span.getBoundingClientRect();
    const w = Math.min(320, innerWidth - 24);
    glossEl.style.width = `${w}px`;
    const left = clamp(r.left + r.width / 2 - w / 2, 12, innerWidth - w - 12);
    glossEl.style.left = `${left + scrollX}px`;
    glossEl.style.setProperty('--arrow', `${Math.round(clamp(r.left + r.width / 2 - left, 18, w - 18))}px`);
    const h = glossEl.offsetHeight;
    const top = Math.max(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sa-top')) || 0, 12) + 8;
    const above = r.top - h - 12 > top;
    glossEl.classList.toggle('g-below', !above);
    glossEl.style.top = `${(above ? r.top - h - 10 : r.bottom + 10) + scrollY}px`;
  }
  // タップできる文は .tapw（問題文・解説の文・例文）。単語カードの上では、カードの指の動き（bindDrag）のほうで開く
  document.addEventListener('click', e => {
    const span = e.target.closest('.tapw .w');
    if (!span || span.closest('.flash')) return;
    openGloss(span);
  });
  document.addEventListener('pointerdown', e => {
    if (glossEl.hidden || glossEl.contains(e.target) || e.target.closest('.tapw .w')) return;
    closeGloss();
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeGloss(); });
  // 画面の大きさが変わったら（向きを変えた・バーが出入りした）、閉じずに単語の位置へ置き直す
  window.addEventListener('resize', () => { if (glossFor && glossFor.isConnected) placeGloss(glossFor); else closeGloss(); });

  // 品詞の色分け：名詞・動詞・形容詞・副詞だけ色を変える（形容詞と副詞を見分けやすく）
  function posTone(label) {
    if (/^名詞/.test(label)) return 'n';
    if (/^形容詞/.test(label)) return 'a';
    if (/^副詞/.test(label)) return 'd';
    if (/^(動詞|be動詞|助動詞|to不定詞|動名詞|現在分詞|過去分詞|現在完了|過去完了|未来完了|進行形|受動態|仮定法)/.test(label)) return 'v';
    return 'o';
  }
  // 答えたあと、選択肢の下に品詞と意味を出す。文法は「品詞＋意味」、単語はそれぞれの選択肢の意味（英語なら日本語、日本語なら英語）
  function annotateChoices(q, buttons) {
    q.choices.forEach((choice, i) => {
      let tag = null;
      let text = null;
      let lang = 'ja';
      if (q.kind === 'grammar') {
        if (!choice.note) return;
        tag = choice.note.label;
        text = choice.note.ja;
      } else if (choice.word) {
        text = q.choiceLang === 'en' ? choice.word.ja : choice.word.en;
        lang = q.choiceLang === 'en' ? 'ja' : 'en';
      }
      if (!tag && !text) return;
      const sub = make('span', 'ch-sub');
      sub.lang = 'ja';
      if (tag) sub.append(make('span', `ptag t-${posTone(tag)}`, tag));
      if (text) {
        const s = make('span', 'ch-text', text);
        s.lang = lang;
        sub.append(s);
      }
      buttons[i].querySelector('.txt').append(sub);
      buttons[i].classList.add('ch-has');
    });
    const subs = quizEls.choices.querySelectorAll('.ch-sub');
    if (subs.length && !calm()) gsap.from(subs, { opacity: 0, y: -4, duration: .3, ease: 'power2.out', stagger: .05, delay: .25, clearProps: 'opacity,transform' });
  }

  /* まちがえた問題は、同じ回の少しあと（3問あけて）にもう一度出す。単語は出し方を変えて同じ語、
     文法は同じ分野で正解の品詞が同じ「類題」（なければ同じ問題を最後に）。実戦20問は本番の練習なので足さない。
     1回に足すのは5問まで。足した問題をまちがえても、さらには足さない（その問題は復習に回る） */
  function addFollowUp(q) {
    const item = q.item;
    if (round.drill || item.again || item.similar || item.followed || round.added >= 5) return null;
    let next;
    let at = Math.min(round.items.length, round.i + 4);
    if (q.kind === 'grammar') {
      const inRound = new Set(round.items.filter(it => it.type === 'grammar').map(it => it.g.id));
      const sim = similarGrammar(q.g, inRound);
      if (sim) next = { type: 'grammar', g: sim, similar: q.g.id };
      else { next = { type: 'grammar', g: q.g, again: true, review: true }; at = round.items.length; }
    } else {
      next = { type: 'word', word: q.word, mode: q.kind === 'meaning' ? 'reverse' : 'meaning', again: true, review: true };
    }
    item.followed = true;
    round.added++;
    round.items.splice(at, 0, next);
    return next;
  }

  function renderQuestion(q) {
    closeGloss();
    const card = quizEls.card;
    card.replaceChildren();
    card.append(make('span', `qtag${q.tagClass ? ` ${q.tagClass}` : ''}`, q.tag));
    const w = q.word;
    if (q.kind === 'grammar') {
      card.append(sentenceNode(q.g.q));
    } else if (q.kind === 'meaning' || q.kind === 'intro') {
      const row = make('div', 'qword');
      const b = make('b', null, w.en);
      b.lang = 'en';
      row.append(b, make('span', 'pos', POS_JA[w.pos]), sayButton(w.en, .85));
      card.append(row);
      if (q.kind === 'intro') {
        card.append(make('p', 'intro-meaning', w.ja));
        const ex = make('div', 'ex');
        ex.append(exampleNode(w), make('p', null, w.exJa));
        const exRow = make('div', 'full');
        exRow.append(ex, sayButton(w.ex, .9));
        ex.style.flex = '1';
        card.append(exRow);
      } else card.append(make('p', 'qhint', '意味はどれ？'));
    } else if (q.kind === 'reverse') {
      const row = make('div', 'qword ja');
      row.append(make('b', null, w.ja), make('span', 'pos', POS_JA[w.pos]));
      card.append(row, make('p', 'qhint', '英語でいうと？'));
    } else if (q.kind === 'listen') {
      const row = make('div', 'qword');
      const big = sayButton(w.en, .8);
      big.style.width = big.style.height = '64px';
      row.append(big, make('span', 'pos', POS_JA[w.pos]));
      card.append(row, make('p', 'qhint', '聞こえた単語の意味は？（もう一度聞くには、ボタンを押してね）'));
    }

    const box = quizEls.choices;
    box.replaceChildren();
    box.hidden = q.kind === 'intro';
    if (q.choices) {
      q.choices.forEach((choice, i) => {
        const btn = make('button', 'choice');
        btn.type = 'button';
        if (q.choiceLang === 'en') btn.lang = 'en';
        const mk = document.createElementNS(NS, 'svg');
        mk.setAttribute('class', 'mk');
        mk.setAttribute('viewBox', '0 0 24 24');
        mk.setAttribute('aria-hidden', 'true');
        mk.innerHTML = '<path class="mk-ok" d="M5 12.5l4.5 4.5L19 7.5"/><path class="mk-ng" d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>';
        btn.append(make('span', 'key', 'ABCD'[i]), make('span', 'txt', choice.text), mk);
        btn.addEventListener('pointerdown', e => { ripple(btn, e); if (!round.answered) mimi.lookAt(btn); });
        btn.addEventListener('click', () => answer(i));
        box.append(btn);
      });
    }
    quizEls.explain.replaceChildren();
    // 数え方：覚えるだけのカードは「覚える 3/6」、問題は「5 / 20」（目標の問題数と同じ数え方）
    const intro = q.kind === 'intro';
    const sameKind = item => (item.type === 'intro') === intro;
    const nth = round.items.slice(0, round.i + 1).filter(sameKind).length;
    const all = round.items.filter(sameKind).length;
    $('quiz-count').textContent = intro ? `覚える ${nth}/${all}` : `${nth} / ${all}`;
    setBar($('quiz-bar'), round.i / round.items.length, .5);
  }

  function enterQuestion() {
    if (calm()) return;
    const tl = gsap.timeline();
    tl.fromTo(quizEls.card, { x: 30, opacity: 0 }, { x: 0, opacity: 1, duration: .36, ease: 'power3.out', clearProps: 'transform,opacity' });
    const words = quizEls.card.querySelectorAll('.qtext .w, .qtext .blank');
    if (words.length) tl.from(words, { opacity: 0, y: 6, duration: .26, ease: 'power2.out', stagger: Math.min(.02, .3 / words.length), clearProps: 'transform,opacity' }, .08);
    const choices = quizEls.choices.children;
    if (choices.length) tl.fromTo(choices, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: .32, ease: 'power3.out', stagger: .045, clearProps: 'transform,opacity' }, .12);
  }

  function nextQuestion() {
    if (!round || round.busy) return;
    round.i++;
    if (round.i >= round.items.length) { finishRound(); return; }
    const q = buildQuestion(round.items[round.i]);
    const swap = () => {
      round.busy = false;
      round.q = q;
      round.answered = false;
      renderQuestion(q);
      if (q.kind !== 'intro') hideFoot(); // 新しい単語が続くあいだは「覚えた！」を出したままにする
      enterQuestion();
      beginQuestion(q);
    };
    stopTimer();
    if (round.i === 0 || calm()) { swap(); return; }
    round.busy = true;
    const old = [quizEls.card, quizEls.choices, quizEls.explain];
    gsap.to(old, { x: -28, opacity: 0, duration: .18, ease: 'power2.in', stagger: .03, onComplete: () => { gsap.set(old, { x: 0, opacity: 1 }); swap(); } });
  }

  function beginQuestion(q) {
    round.shownAt = performance.now();
    mimi.setMood(q.kind === 'grammar' ? 'focus' : 'smile');
    mimi.lockGaze(quizEls.card);
    let line;
    const hint = store.data.hint;
    if (round.i === 0 && round.focus.length) line = `今日は苦手な「${round.focus[0].cat.name}」を多めにしたよ。`;
    else if (round.i === 0) line = q.kind === 'grammar' ? pick(LINES.start) : pick(LINES.startWords);
    else if (q.item.similar) line = `さっきと同じ「${CAT.get(q.g.cat).name}」の問題だよ。今度はいける！`;
    else if (q.item.again && q.kind === 'intro') line = 'さっきの単語、もう一度見ておこう。';
    else if (q.item.again) line = q.kind === 'grammar' ? 'さっきの問題、もう一度！' : 'さっきの単語、もう一度！';
    else if (q.kind === 'grammar' && !hint.glossUsed && (hint.gloss || 0) < 2) {
      // 単語をタップすると意味が出ることを、はじめの2回だけ伝える
      hint.gloss = (hint.gloss || 0) + 1;
      store.save();
      line = 'わからない単語は、タップすると意味が出るよ。';
    } else if (q.kind === 'grammar') line = round.drill ? pick(['集中！', '落ち着いて。', 'いけるよ！', '前後をよく見て！']) : `ヒント：${CAT.get(q.g.cat).desc}`;
    else line = { meaning: '意味はどれ？', reverse: '英語でいうと？', listen: 'よく聞いてね。', intro: 'まずは覚えよう！あとでテストするね。' }[q.kind];
    say(line);
    if (q.timed) startTimer(round.seconds);
    else $('timer').hidden = true;
    if (store.data.settings.speak && ['meaning', 'intro', 'listen'].includes(q.kind)) {
      speakLater(afterTalk(.35), () => { if (round && round.q === q && !round.answered) speakWith(quizEls.card.querySelector('.say-btn'), q.word.en, .85); });
    }
    if (q.kind === 'intro') showFoot('覚えた！', { rise: false, again: true });
  }

  /* タイマー：線形で減る輪（時間は均等に流れるので、ここだけは linear） */
  const timer = { tl: null, left: 0, shown: 0, hurried: false, held: false };
  function startTimer(sec) {
    stopTimer();
    const el = $('timer');
    el.hidden = false;
    el.classList.remove('warn', 'danger');
    timer.left = sec;
    timer.shown = sec;
    timer.hurried = false;
    $('timer-num').textContent = String(sec);
    const state = { t: sec };
    const bar = $('timer-bar');
    bar.style.visibility = 'visible';
    timer.tl = gsap.timeline({ onComplete: timeUp });
    timer.tl.to(state, { t: 0, duration: sec, ease: 'none', onUpdate: () => tickTimer(state.t) }, 0);
    if (hasDraw) timer.tl.fromTo(bar, { drawSVG: '0% 100%' }, { drawSVG: '0% 0%', duration: sec, ease: 'none' }, 0);
    else {
      const len = 2 * Math.PI * 27;
      bar.style.strokeDasharray = `${len} ${len}`;
      timer.tl.fromTo(bar, { strokeDashoffset: 0 }, { strokeDashoffset: len, duration: sec, ease: 'none' }, 0);
    }
    if (!calm()) gsap.fromTo(el, { scale: .7 }, { scale: 1, duration: .45, ease: 'back.out(2.5)' });
  }
  function tickTimer(t) {
    timer.left = t;
    const s = Math.ceil(t);
    if (s === timer.shown) return;
    timer.shown = s;
    const el = $('timer');
    const num = $('timer-num');
    num.textContent = String(s);
    if (s <= 5 && s > 0) {
      el.classList.add('warn');
      el.classList.toggle('danger', s <= 3);
      sound.play('tick');
      if (!calm()) gsap.fromTo(num, { scale: 1.35 }, { scale: 1, duration: .4, ease: 'back.out(3)' });
      if (!timer.hurried) {
        timer.hurried = true;
        mimi.hurry(true);
        mimi.lookAt(el);
        say(pick(LINES.hurry));
      }
    }
  }
  function stopTimer() {
    if (timer.tl) { timer.tl.kill(); timer.tl = null; }
    mimi.hurry(false);
  }
  function timeUp() {
    timer.tl = null;
    $('timer-num').textContent = '0';
    answer(-1, true);
  }
  // アプリを隠したら止め、戻ったら続ける。ただし「ここでやめる？」を聞いて止めているあいだ（held）は止めたまま
  document.addEventListener('visibilitychange', () => {
    if (!timer.tl) return;
    if (document.hidden) { timer.tl.pause(); speech.stop(); } else if (!timer.held) timer.tl.resume();
  });

  function drawMark(btn, ok) {
    const path = btn.querySelector(ok ? '.mk-ok' : '.mk-ng');
    path.style.visibility = 'visible';
    if (hasDraw && !calm()) gsap.fromTo(path, { drawSVG: '0%' }, { drawSVG: '100%', duration: .38, ease: 'power2.out', delay: .05 });
  }

  function answer(index, timedOut = false) {
    if (!round || round.answered || round.busy) return;
    const q = round.q;
    if (!q || !q.choices) return;
    round.answered = true;
    closeGloss();
    const elapsed = q.timed ? round.seconds - timer.left : (performance.now() - round.shownAt) / 1000;
    stopTimer();
    cancelSpeakLater(); // 問題の単語をまだ読んでいなければ、もう読まない
    mimi.lockGaze(null);
    const buttons = [...quizEls.choices.children];
    const rightIndex = q.choices.findIndex(c => c.right);
    const ok = !timedOut && index === rightIndex;
    buttons.forEach(btn => { btn.setAttribute('aria-disabled', 'true'); });
    const rightBtn = buttons[rightIndex];

    // 記録
    const day = dayStat();
    day.q++;
    if (ok) day.ok++;
    if (q.kind === 'grammar') { day.g = (day.g || 0) + 1; updateBox(store.data.gram, q.g.id, ok, q.timed ? elapsed : null); } else { day.w = (day.w || 0) + 1; updateBox(store.data.words, q.word.id, ok); }
    // 傾向の記録：文法は選んだ選択肢の番号、単語は選んだ語。取りちがえた語は覚えておき、次から選択肢に入れる
    const chosen = index >= 0 ? q.choices[index] : null;
    if (q.kind === 'grammar') logAnswer('g', q.g.id, ok, chosen ? chosen.oi : null);
    else {
      logAnswer('w', q.word.id, ok, chosen && chosen.word ? chosen.word.id : null);
      if (!ok && chosen && chosen.word && chosen.word.id !== q.word.id) {
        const s = store.data.words[q.word.id];
        s.mix = [chosen.word.id, ...(s.mix || []).filter(id => id !== chosen.word.id)].slice(0, 3);
      }
    }
    const follow = ok ? null : addFollowUp(q);
    touchStreak();
    let gain = ok ? 10 : 2;
    const fast = ok && q.timed && elapsed <= round.seconds / 2;
    if (fast) gain += 5;
    if (ok) { round.combo++; round.best = Math.max(round.best, round.combo); } else round.combo = 0;
    const comboBonus = ok && round.combo > 0 && round.combo % 5 === 0;
    if (comboBonus) gain += 10;
    round.xp += gain;
    store.data.xp += gain;
    store.save();
    round.results.push({ item: q.item, q, ok, timedOut, time: elapsed, chosen: index });
    setBar($('quiz-bar'), (round.i + 1) / round.items.length, .5);

    // 見せ方：正解は弾ける、不正解は揺れる。ほかの選択肢は下げて、注目を集める
    buttons.forEach((btn, i) => { if (i !== rightIndex && i !== index) btn.classList.add('is-dim'); });
    rightBtn.classList.add('is-right');
    drawMark(rightBtn, true);
    const blank = quizEls.card.querySelector('.blank');
    if (blank) {
      blank.textContent = q.choices[rightIndex].text;
      blank.classList.add('filled');
      blank.setAttribute('aria-label', q.choices[rightIndex].text);
      if (!calm()) gsap.fromTo(blank, { scale: .7 }, { scale: 1, duration: .5, ease: 'elastic.out(1, .5)' });
    }
    if (ok) {
      sound.play('right', round.combo);
      buzz(8);
      if (!calm()) {
        gsap.fromTo(rightBtn, { scale: .95 }, { scale: 1, duration: .6, ease: 'elastic.out(1, .45)' });
        gsap.fromTo(rightBtn.querySelector('.key'), { scale: .5, rotation: -30 }, { scale: 1, rotation: 0, duration: .45, ease: 'back.out(3)' });
      }
      confettiFrom(rightBtn, { count: Math.min(14 + round.combo * 3, 34), power: comboBonus ? 1.25 : 1 });
      floatText(rightBtn, `+${gain} XP`);
      const spin = comboBonus || (round.combo >= 3 && round.combo % 3 === 0);
      mimi.cheer({ spin, height: 30 + Math.min(round.combo, 5) * 4 });
      const comboLine = { 3: LINES.combo3, 5: LINES.combo5, 10: LINES.combo10 }[round.combo];
      say(comboLine ? pick(comboLine) : fast ? pick(LINES.fast) : pick(LINES.right));
    } else {
      if (timedOut) {
        sound.play('timeout');
        mimi.surprise();
        say(pick(LINES.timeout));
      } else {
        const wrongBtn = buttons[index];
        wrongBtn.classList.add('is-wrong');
        drawMark(wrongBtn, false);
        sound.play('wrong');
        buzz([18, 40, 18]);
        if (!calm()) gsap.fromTo(wrongBtn, { x: 0 }, { x: 9, duration: .4, ease: window.CustomWiggle ? 'errShake' : 'sine.inOut', clearProps: 'transform' });
        mimi.oops();
        if (!follow) say(pick(LINES.wrong));
        else if (follow.similar) say(pick(['だいじょうぶ。あとで同じ型の問題を出すね。', 'ここは大事！少しあとで似た問題を出すよ。']));
        else say(pick(['だいじょうぶ。少しあとで、もう一度出すね。', 'おしい！あとでもう一度いこう。']));
      }
      if (!calm()) gsap.fromTo(rightBtn, { scale: 1 }, { scale: 1.03, duration: .22, yoyo: true, repeat: 3, ease: 'sine.inOut', delay: .35 });
    }
    annotateChoices(q, buttons);
    renderExplain(q, { ok, timedOut, elapsed, gain, rightText: q.choices[rightIndex].text, chosen: timedOut ? null : chosen });
    showFoot(round.i === round.items.length - 1 ? '結果を見る' : 'つぎへ');
    readAfterAnswer(q, q.choices[rightIndex].text);
  }

  // 答えたあと、読み上げる（設定でオフにできる）。効果音とミミの反応のあとに始める。
  // 文法は空欄に正解を入れた文。単語は「単語 → 例文」の順（解説の🔊ボタンも、読んでいるほうが動く）
  function readAfterAnswer(q, rightText) {
    if (!store.data.settings.speakAfter || !speech.supported) return;
    speakLater(afterTalk(.75), () => {
      if (!round || round.q !== q || round.busy || current !== 'quiz') return; // もう次の問題へ進んだ
      const buttons = quizEls.explain.querySelectorAll('.say-btn');
      if (q.kind === 'grammar') {
        speech.speakList([{ text: q.g.q.replace('-------', rightText), rate: .9, btn: buttons[0] }]);
      } else {
        speech.speakList([
          { text: q.word.en, rate: .85, btn: buttons[0] },
          { text: q.word.ex, rate: .9, btn: buttons[1] },
        ]);
      }
    });
  }

  // 文法の選択肢1つと、それがなぜダメか（grammar-why.js）。oi は grammar.js の並びでの番号（0が正解）
  function optWhy(g, oi) {
    const why = g.whyNot[oi - 1];
    if (!why) return null;
    const row = make('span', 'opt-why');
    const word = make('b', null, g.opts[oi]);
    word.lang = 'en';
    row.append(word, why);
    return row;
  }
  // 単語でまちがえたとき：選んだ選択肢が、本当はどの語（の意味）か
  function wordMixNote(q, chosenWord) {
    const p = make('span');
    const en = make('b', null, chosenWord.en);
    en.lang = 'en';
    if (q.choiceLang === 'en') p.append(en, `（${POS_JA[chosenWord.pos]}）は「${chosenWord.ja}」という意味。`);
    else p.append(`「${chosenWord.ja}」は `, en, `（${POS_JA[chosenWord.pos]}）の意味。`);
    return p;
  }

  // 答えたあとの解説。まちがえたときは、選んだ答えがなぜダメかを先に出す（文法は、ほかの選択肢の理由も短く）
  function renderExplain(q, { ok, timedOut, elapsed, gain, rightText, chosen = null }) {
    const box = make('div', `explain${ok ? '' : ' ng'}`);
    const verdict = make('div', 'verdict');
    verdict.append(make('b', null, ok ? '正解！' : timedOut ? '時間切れ' : '不正解'));
    if (q.kind === 'grammar' && q.timed) {
      const t = make('span');
      t.append(icon('clock'), `${elapsed.toFixed(1)}秒`);
      verdict.append(t);
    }
    verdict.append(make('span', 'xp', `+${gain} XP`));
    box.append(verdict);
    if (q.kind === 'grammar') {
      const g = q.g;
      const full = make('div', 'full');
      const p = filledSentence(g.q, rightText, g.notes[0] || null);
      full.append(p, sayButton(g.q.replace('-------', rightText), .9));
      // 訳は英文のすぐ下。その下に選択肢ごとの理由を、ボタンと同じ A〜D の順・同じ色で並べる
      const mine = !ok && chosen && !chosen.right ? chosen.oi : null;
      const whys = make('ul', 'whys');
      q.choices.forEach((c, i) => {
        const tone = c.right ? 'good' : c.oi === mine ? 'bad' : '';
        const row = make('li', tone ? `why-row ${tone}` : 'why-row');
        const head = make('div', 'why-head');
        const word = make('b', 'why-word', c.text);
        word.lang = 'en';
        head.append(word);
        if (tone) head.append(make('span', 'why-tag', c.right ? '正解' : 'あなたの答え'));
        const body = make('div');
        body.append(head);
        const why = c.right ? g.why : g.whyNot[c.oi - 1];
        if (why) body.append(make('p', 'why-text', why));
        row.append(make('span', 'why-key', 'ABCD'[i]), body);
        whys.append(row);
      });
      box.append(full, make('p', 'full-ja', g.ja), whys);
    } else {
      const w = q.word;
      const full = make('div', 'full');
      const head = make('p');
      const en = make('b', null, w.en);
      en.lang = 'en';
      head.append(en, `（${POS_JA[w.pos]}）　${w.ja}`);
      head.style.fontFamily = 'var(--sans)';
      full.append(head, sayButton(w.en, .85));
      box.append(full);
      if (!ok && chosen && chosen.word && chosen.word.id !== w.id) {
        const notes = make('dl', 'notes');
        const dd = make('dd', 'mine');
        dd.append(wordMixNote(q, chosen.word));
        notes.append(make('dt', 'mine', 'あなたの答え'), dd);
        box.append(notes);
      }
      const ex = make('div', 'ex');
      ex.append(exampleNode(w), make('p', null, w.exJa));
      const exRow = make('div', 'full');
      ex.style.flex = '1';
      exRow.append(ex, sayButton(w.ex, .9));
      box.append(exRow);
    }
    quizEls.explain.replaceChildren(box);
    if (!calm()) {
      gsap.fromTo(box, { y: 22, opacity: 0 }, { y: 0, opacity: 1, duration: .42, ease: 'power3.out', delay: .12, clearProps: 'transform,opacity' });
      gsap.from(box.children, { y: 8, opacity: 0, duration: .3, ease: 'power2.out', stagger: .06, delay: .2, clearProps: 'transform,opacity' });
    }
    // 解説が画面の下に隠れるときは、見えるところまで送る
    gsap.delayedCall(.45, () => {
      const r = box.getBoundingClientRect();
      const limit = innerHeight - 96;
      if (r.top > limit - 80) window.scrollTo({ top: scrollY + Math.min(r.top - 140, r.bottom - limit), behavior: calm() ? 'auto' : 'smooth' });
    });
  }

  // rise：下からふわっと出す（答えたあとの「つぎへ」）。解説と同じ動きで、はねさせない。「覚えた！」はその場に出すだけ
  // again：「まだ…」も並べる（新しい単語のカードのとき）
  function showFoot(label, { rise = true, again = false } = {}) {
    const foot = quizEls.foot;
    $('quiz-next-label').textContent = label;
    $('quiz-again').hidden = !again;
    if (!foot.hidden) return;
    foot.hidden = false;
    if (rise && !calm()) {
      const soft = { duration: .42, ease: 'power3.out', delay: .12, overwrite: true };
      // 下の帯ごと薄く出し、ボタンは少しだけ持ち上げる。.btn のばねの transition が重ならないよう、動く間は止める
      quizEls.next.style.transition = 'none';
      gsap.fromTo(foot, { opacity: 0 }, { opacity: 1, ...soft, clearProps: 'opacity' });
      gsap.fromTo(quizEls.next, { y: 22 }, { y: 0, ...soft, clearProps: 'transform,transition' });
    }
    setTimeout(() => { if (!foot.hidden) quizEls.next.focus({ preventScroll: true }); }, 250);
  }
  function hideFoot() { quizEls.foot.hidden = true; $('quiz-again').hidden = true; }

  // 新しい単語を見た：今日のうちにテストで確かめる。
  // unsure（「まだ…」）なら、同じ回の少しあと（3枚あけて）にもう一度カードを見せ、
  // テストで1回正解しても、その日の「苦手を復習」にもう一度出す（hold）
  function learnIntro(q, unsure) {
    const t = dayNo();
    const map = store.data.words;
    const s = map[q.word.id] || (map[q.word.id] = { b: 0, d: t, n: 0, ok: 0 });
    if (unsure) {
      s.b = 0;
      s.d = t;
      s.hold = 1;
      if (!q.item.again) round.items.splice(Math.min(round.items.length, round.i + 4), 0, { type: 'intro', word: q.word, again: true });
    }
    if (!q.item.again) {
      const day = dayStat();
      day.c = (day.c || 0) + 1;
    }
    touchStreak();
    store.save();
    if (unsure) mimi.setMood('gentle', { after: .8, then: 'smile' }); else mimi.hop(10);
    setBar($('quiz-bar'), (round.i + 1) / round.items.length, .5);
    hush();
    nextQuestion();
  }
  quizEls.next.addEventListener('click', () => {
    if (!round || round.busy) return;
    const q = round.q;
    if (q && q.kind === 'intro') { learnIntro(q, false); return; }
    if (q && !round.answered) return;
    hush();
    nextQuestion();
  });
  $('quiz-again').addEventListener('click', () => {
    if (!round || round.busy || !round.q || round.q.kind !== 'intro') return;
    learnIntro(round.q, true);
  });
  // やめる（×ボタンと Android の戻るボタン）。1問も答えていなければ、そのままホームへ
  async function askQuit() {
    if (!round || !round.results.length) { round = null; goHome(); return; }
    const pausedTimer = timer.tl;
    if (pausedTimer) { pausedTimer.pause(); timer.held = true; }
    const yes = await ask('ここでやめる？', 'ここまでに答えた問題は、ちゃんと記録されているよ。', 'やめる');
    timer.held = false;
    if (yes) { finishRound(); return; }
    if (pausedTimer && timer.tl === pausedTimer && !document.hidden) pausedTimer.resume();
    syncHistory('quiz'); // 戻るボタンで消えたしおりを置き直す
  }
  $('quiz-close').addEventListener('click', askQuit);

  /* ━━ 15. 結果 ━━ */
  function finishRound() {
    const r = round;
    stopRound();
    if (!r) { goHome(); return; }
    const n = r.results.length;
    const ok = r.results.filter(x => x.ok).length;
    if (n) {
      store.data.history.unshift({ at: Date.now(), title: r.title, n, ok, xp: r.xp });
      store.data.history.length = Math.min(store.data.history.length, 40);
      store.save();
    }
    // 着せ替え：実戦20問で満点なら「合格お守り」。レベルや連続日数で新しく増えた物は、結果の画面で知らせる
    if (r.kind === 'drill' && n >= 20 && ok === n) store.data.closet.perfect = true;
    const added = syncCloset();
    round = null;
    if (!n) { goHome(); return; }
    show('result');
    renderResult(r, n, ok, added);
  }

  function renderResult(r, n, ok, added = []) {
    showNewItems(added);
    const rate = Math.round((ok / n) * 100);
    // 「実戦20問」のように題名に数が入っているときは、数を重ねて書かない
    const inTitle = r.title.match(/(\d+)問$/);
    $('result-title').textContent = inTitle && Number(inTitle[1]) === n ? r.title : `${r.title}　${n}問`;
    countTo($('result-rate'), rate, { dur: 1 });
    setRing($('result-ring'), rate / 100, { dur: 1.1 });
    const timed = r.results.filter(x => x.q.timed);
    const avg = timed.length ? timed.reduce((s, x) => s + x.time, 0) / timed.length : null;
    const stats = [
      ['正解', `${ok}/${n}`],
      ['平均時間', avg == null ? '—' : `${avg.toFixed(1)}秒`],
      ['最大コンボ', String(r.best)],
    ];
    $('result-stats').replaceChildren(...stats.map(([label, value]) => {
      const box = make('div', 'stat');
      box.append(make('b', null, value), make('small', null, label));
      return box;
    }));
    if (!calm()) gsap.from($('result-stats').children, { scale: .8, opacity: 0, duration: .45, ease: 'back.out(2)', stagger: .08, delay: .35, clearProps: 'transform,opacity' });

    // XP の帯：レベルが上がったら、いっぱいまで伸ばしてから次のレベルへ
    const before = levelInfo(r.xpBefore);
    const after = levelInfo(store.data.xp);
    const bar = $('result-xpbar');
    $('result-lv').textContent = `Lv.${before.level}`;
    countTo($('result-xp'), r.xp, { dur: .9, delay: .4, format: v => `+${Math.round(v)} XP` });
    gsap.set(bar, { scaleX: before.progress });
    const up = after.level > before.level;
    if (calm()) {
      gsap.set(bar, { scaleX: after.progress });
      $('result-lv').textContent = `Lv.${after.level}`;
    } else {
      const tl = gsap.timeline({ delay: .5 });
      if (up) {
        tl.to(bar, { scaleX: 1, duration: .7, ease: 'power2.in' })
          .call(() => levelUp(after.level))
          .set(bar, { scaleX: 0 })
          .to(bar, { scaleX: after.progress, duration: .6, ease: 'power3.out' });
      } else tl.to(bar, { scaleX: after.progress, duration: .9, ease: 'power3.out' });
    }
    if (calm() && up) levelUp(after.level);

    const goal = store.data.profile.daily;
    const reached = r.dayBefore < goal && todayStat().q >= goal;
    $('result-goal').hidden = !reached;
    if (reached && !calm()) {
      gsap.fromTo($('result-goal'), { scale: .5, opacity: 0 }, { scale: 1, opacity: 1, duration: .6, ease: 'elastic.out(1, .5)', delay: 1.1 });
      gsap.delayedCall(1.2, () => { sound.play('fanfare'); confetti(innerWidth / 2, innerHeight * .25, { count: 40, spread: 160, up: -90, power: 1.1 }); });
    }

    // まちがえた問題は、開くと解説が読める
    // 同じ問題を2回まちがえても（もう一度出したとき）、一覧には1つだけ出す
    const missedKeys = new Set();
    const missed = r.results.filter(x => {
      if (x.ok) return false;
      const key = x.q.kind === 'grammar' ? x.q.g.id : x.q.word.id;
      if (missedKeys.has(key)) return false;
      missedKeys.add(key);
      return true;
    });
    const list = $('result-missed');
    list.replaceChildren();
    if (missed.length) {
      list.append(make('h2', 'sec-title', `まちがえた問題（${missed.length}）`));
      // 1問ごとに「あなたの答え」と「正解」を並べる。開くと、選んだ答えがなぜダメかと解説が読める
      const answerLines = (mineText, rightText, lang) => {
        const box = make('span', 'ans');
        box.lang = 'ja';
        const mine = make('small', 'mine');
        mine.append('あなたの答え：');
        const m = make('b', null, mineText);
        if (lang && mineText !== '時間切れ') m.lang = lang;
        mine.append(m);
        const right = make('small');
        right.append('正解：');
        const r = make('b', null, rightText);
        if (lang) r.lang = lang;
        right.append(r);
        box.append(mine, right);
        return box;
      };
      missed.forEach(x => {
        const det = make('details');
        const sum = make('summary');
        const chosen = x.timedOut || x.chosen < 0 ? null : x.q.choices[x.chosen];
        const right = x.q.choices.find(c => c.right);
        if (x.q.kind === 'grammar') {
          const g = x.q.g;
          sum.lang = 'en';
          sum.append(g.q, answerLines(chosen ? chosen.text : '時間切れ', right.text, 'en'));
          det.append(sum);
          const row = chosen ? optWhy(g, chosen.oi) : null;
          if (row) {
            const p = make('p', 'mine');
            p.append(row);
            det.append(p);
          }
          det.append(make('p', null, `正解の理由：${g.why}`), make('p', null, `訳：${g.ja}`));
        } else {
          const w = x.q.word;
          // 問題に出した形（日本語から選んだときは日本語）で見せる
          const reverse = x.q.choiceLang === 'en';
          const head = make('span', null, reverse ? w.ja : w.en);
          head.lang = reverse ? 'ja' : 'en';
          sum.append(head, answerLines(chosen ? chosen.text : '時間切れ', right.text, reverse ? 'en' : 'ja'));
          det.append(sum);
          if (chosen && chosen.word && chosen.word.id !== w.id) {
            const p = make('p', 'mine');
            p.append(wordMixNote(x.q, chosen.word));
            det.append(p);
          }
          const line = make('p');
          const en = make('b', null, w.en);
          en.lang = 'en';
          line.append(en, `（${POS_JA[w.pos]}）　${w.ja}`);
          det.append(line, exampleNode(w), make('p', null, w.exJa));
        }
        list.append(det);
      });
    }
    $('result-retry').hidden = !missed.length;
    $('result-retry').onclick = () => startRound({
      title: 'まちがえた問題', kind: 'retry', seconds: r.seconds,
      items: shuffle(missed.map(x => (x.q.kind === 'grammar'
        ? { type: 'grammar', g: x.q.g, review: true }
        : { type: 'word', word: x.q.word, review: true }))),
    });
    // 次のレッスンで多めに出すもの（苦手の傾向から）
    const next = focusText(weakFocus());
    $('result-next').hidden = !next;
    $('result-next-text').textContent = next ? `次のレッスンでは、${next}を多めに出すね。まちがえ方は「プロフィール」で見られるよ。` : '';

    const tier = rate === 100 ? 'perfect' : rate >= 80 ? 'great' : rate >= 60 ? 'good' : 'keep';
    gsap.delayedCall(calm() ? 0 : .3, () => {
      say(pick(LINES.result[tier]));
      if (tier === 'perfect' || tier === 'great') {
        mimi.cheer({ spin: tier === 'perfect', height: 44 });
        if (tier === 'perfect') confetti(innerWidth / 2, innerHeight * .3, { count: 36, spread: 150, power: 1.15 });
      } else if (tier === 'good') { mimi.setMood('proud', { after: 2, then: 'smile' }); mimi.hop(12); } else mimi.setMood('gentle');
    });
  }

  function levelUp(level) {
    $('result-lv').textContent = `Lv.${level}`;
    sound.play('levelUp');
    if (calm()) return;
    const badge = make('div', 'lvup', `Lv.${level} にアップ！`);
    fx.append(badge);
    gsap.timeline({ onComplete: () => badge.remove() })
      .fromTo(badge, { xPercent: -50, yPercent: -50, scale: .3, rotation: -12, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: .6, ease: 'elastic.out(1, .5)' })
      .to(badge, { y: -30, opacity: 0, duration: .4, ease: 'power2.in' }, '+=1.1');
    confetti(innerWidth / 2, innerHeight * .4, { count: 44, spread: 180, power: 1.2 });
    mimi.cheer({ spin: true, height: 58 });
    gsap.delayedCall(.2, () => say(fmt(pick(LINES.levelUp), { n: level })));
  }
  $('result-home').addEventListener('click', () => goHome(true));

  /* ━━ 16. 今日のレッスン・復習・実戦 ━━ */
  function startDaily() {
    const p = composeDaily();
    const items = [
      ...p.nW.map(word => ({ type: 'intro', word })),
      ...p.rW.map(word => ({ type: 'word', word, review: true })),
      ...interleave(p.nG.map(g => ({ type: 'grammar', g })), p.rG.map(g => ({ type: 'grammar', g, review: true }))),
      ...shuffle(p.nW).map(word => ({ type: 'word', word, fresh: true })),
    ];
    startRound({ title: '今日のレッスン', kind: 'daily', items, focus: p.nG.length ? p.focus : [] });
  }
  function startReview() {
    const items = interleave(dueGrammar().map(g => ({ type: 'grammar', g, review: true })), dueWords().map(word => ({ type: 'word', word, review: true }))).slice(0, 20);
    if (!items.length) { say('いまは復習する問題がないよ。えらい！'); return; }
    startRound({ title: '苦手を復習', kind: 'review', items });
  }
  function startGrammarReview() {
    const items = dueGrammar().slice(0, 20).map(g => ({ type: 'grammar', g, review: true }));
    if (!items.length) { say('いまは復習する問題がないよ。'); return; }
    startRound({ title: '文法の復習', kind: 'review', items });
  }
  function startDrill() {
    const items = shuffle(nextGrammar(20, new Set(), undefined, { adaptive: false })).map(g => ({ type: 'grammar', g }));
    startRound({ title: '実戦20問', kind: 'drill', items, seconds: timerSec() || 20, drill: true });
  }
  function startCatQuiz(catId) {
    const map = store.data.gram;
    const list = GRAMMAR.filter(g => g.cat === catId);
    // まちがえ方で多い「正解の品詞」の問題を先に（副詞の所で形容詞を選びがちなら、副詞が入る問題から）
    const aims = aimsByCat();
    const unseen = list.filter(g => !map[g.id]).sort((a, b) => aimHit(b, aims) - aimHit(a, aims));
    const wrong = list.filter(g => map[g.id] && map[g.id].last === 0);
    const rest = list.filter(g => map[g.id] && map[g.id].last === 1).sort((a, b) => map[a.id].at - map[b.id].at);
    const items = [...unseen, ...wrong, ...rest].slice(0, 10).map(g => ({ type: 'grammar', g }));
    // 題名に問題数は入れない（まちがえると類題が足されて10問より増えるので、結果では実際に解いた数を出す）
    startRound({ title: `${CAT.get(catId).name}の練習`, kind: 'cat', items });
  }

  /* ━━ 17. 単語の一覧とカード ━━ */
  function openWords() {
    stopRound();
    show('words');
    renderWords();
    say(pick(['今日はどのセットにする？', 'カードで覚えて、テストで確かめよう。', '印のついたセットがおすすめだよ。']));
  }
  function renderWords() {
    const learned = WORDS.filter(wordLearned).length;
    $('words-sum').textContent = `定着 ${learned} / ${WORDS.length}語　20語ずつ ${SETS.length}セット`;
    const next = setOrder().find(set => set.words.some(w => !wordLearned(w)));
    const box = $('words-list');
    box.replaceChildren();
    LEVELS.forEach(level => {
      const head = make('div', 'level-head');
      // 「Lv.」は自分のレベル（Lv.3 など）とまぎれるので、単語の段階は「ステップ」と呼び、丸の中に番号だけを出す
      const badge = make('b');
      badge.append(make('span', 'sr', 'ステップ'), make('span', 'step-no', level.level));
      head.append(badge, make('h2', null, level.name), make('small', null, level.note));
      const list = make('div', 'sets');
      SETS.filter(set => set.level === level.level).forEach(set => {
        const done = set.words.filter(wordLearned).length;
        const seen = set.words.filter(w => store.data.words[w.id]).length;
        const row = make('div', `set${set === next ? ' next' : ''}`);
        const name = make('div', 'set-name');
        name.append(make('small', null, `セット ${set.no}`));
        const title = make('b', null, set.name);
        if (set === next) title.append(make('span', 'badge-next', 'おすすめ'));
        name.append(title);
        const btns = make('div', 'set-btns');
        const cards = make('button', null, 'カード');
        cards.type = 'button';
        cards.addEventListener('click', () => startCards(set.index));
        const test = make('button', 'alt', 'テスト');
        test.type = 'button';
        test.addEventListener('click', () => startSetTest(set.index));
        btns.append(cards, test);
        // 棒：濃い色が定着、その後ろの薄い色が学習ずみ（一度でも出た語）
        const meter = make('div', 'set-meter');
        const bar = make('i', 'bar');
        const seenBar = make('i', 'seen');
        seenBar.style.width = `${(seen / 20) * 100}%`;
        const fill = make('i');
        bar.append(seenBar, fill);
        const label = make('span', null, `定着 ${done}/20`);
        if (seen > done) label.append(make('small', null, `（学習 ${seen}）`));
        meter.append(bar, label);
        row.append(name, btns, meter);
        list.append(row);
        setBar(fill, done / 20, .8, .2);
      });
      box.append(head, list);
    });
  }
  function startSetTest(index) {
    const set = SETS[index];
    const t = dayNo();
    const map = store.data.words;
    const order = [...set.words].sort((a, b) => {
      const sa = map[a.id]; const sb = map[b.id];
      const due = s => (s && s.d <= t ? 0 : s ? 2 : 1); // 復習の時期が来た語 → まだ出していない語 → 先の語
      return (due(sa) - due(sb)) || ((sa?.b ?? 0) - (sb?.b ?? 0));
    });
    const items = shuffle(order.slice(0, 10)).map(word => ({ type: 'word', word }));
    startRound({ title: `セット${set.no}のテスト`, kind: 'set', items });
  }

  let deck = null;
  function startCards(index, only) {
    stopRound();
    const set = SETS[index];
    const map = store.data.words;
    const words = only || [...set.words].sort((a, b) => (map[a.id]?.b ?? -1) - (map[b.id]?.b ?? -1));
    deck = { set, words, i: 0, know: 0, again: [], flipped: false, busy: false, card: null };
    $('deck').querySelectorAll('.flash').forEach(old => old.remove()); // 途中でやめた前のカードを残さない
    show('cards');
    $('deck-done').hidden = true;
    $('deck').hidden = false;
    $('deck-actions').hidden = false;
    say(pick(LINES.cards));
    renderCard();
  }
  function renderCard() {
    closeGloss();
    if (deck.card) deck.card.remove();
    deck.card = null;
    deck.flipped = false;
    $('cards-count').textContent = `${Math.min(deck.i + 1, deck.words.length)} / ${deck.words.length}`;
    setBar($('cards-bar'), deck.i / deck.words.length, .5);
    if (deck.i >= deck.words.length) { doneCards(); return; }
    const w = deck.words[deck.i];
    const card = make('div', 'flash');
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', `${w.en}。タップで意味を表示`);
    const inner = make('div', 'flash-in');
    const front = make('div', 'face front');
    const big = make('b', 'big', w.en);
    big.lang = 'en';
    front.append(make('span', 'pos', POS_JA[w.pos]), big, make('span', 'hint', 'タップでめくる　左右にスワイプ'));
    const back = make('div', 'face back');
    const ex = make('div', 'ex');
    ex.append(exampleNode(w), make('p', null, w.exJa));
    const backWord = make('b', null, w.en);
    backWord.lang = 'en';
    backWord.style.fontSize = '1.2rem';
    back.append(backWord, make('p', 'meaning', w.ja), ex);
    inner.append(front, back);
    card.append(inner, make('span', 'stamp know', '覚えた'), make('span', 'stamp again', 'まだ'));
    $('deck').append(card);
    deck.card = card;
    bindDrag(card);
    if (!calm()) gsap.fromTo(card, { y: 26, scale: .93, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: .45, ease: 'back.out(1.5)' });
    if (store.data.settings.speak) speakLater(afterTalk(.3), () => { if (deck && deck.card === card) speech.speak(w.en, { rate: .85 }); });
  }
  function flipCard() {
    if (!deck || !deck.card || deck.busy) return;
    closeGloss();
    deck.flipped = !deck.flipped;
    const inner = deck.card.querySelector('.flash-in');
    sound.play('flip');
    if (calm()) { gsap.set(inner, { rotationY: deck.flipped ? 180 : 0 }); return; }
    gsap.to(inner, { rotationY: deck.flipped ? 180 : 0, duration: .6, ease: 'back.out(1.4)' });
    gsap.fromTo(deck.card, { scale: 1 }, { scale: 1.04, duration: .16, yoyo: true, repeat: 1, ease: 'power1.out' });
    if (deck.flipped) mimi.setMood('think', { after: 1, then: 'smile' });
  }
  function bindDrag(card) {
    let start = null; let dx = 0; let dy = 0; let moved = false; let lastX = 0; let lastT = 0; let vx = 0;
    const stamps = { know: card.querySelector('.stamp.know'), again: card.querySelector('.stamp.again') };
    card.addEventListener('pointerdown', e => {
      if (deck.busy) return;
      // 裏（例文がある面）で例文の単語に触れたら、めくらずに意味を出す（end で判断）
      start = { x: e.clientX, y: e.clientY, word: deck.flipped ? e.target.closest('.tapw .w') : null };
      dx = 0; dy = 0; moved = false; lastX = e.clientX; lastT = performance.now(); vx = 0;
      try { card.setPointerCapture(e.pointerId); } catch { /* 指が離れた後などは捕まえられない */ }
      gsap.killTweensOf(card);
    });
    card.addEventListener('pointermove', e => {
      if (!start) return;
      dx = e.clientX - start.x;
      dy = e.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) > 8) moved = true;
      if (!moved) return;
      const now = performance.now();
      vx = (e.clientX - lastX) / Math.max(1, now - lastT);
      lastX = e.clientX; lastT = now;
      gsap.set(card, { x: dx, y: dy * .2, rotation: dx * .06 });
      gsap.set(stamps.know, { opacity: clamp(dx / 110, 0, 1) });
      gsap.set(stamps.again, { opacity: clamp(-dx / 110, 0, 1) });
    });
    const end = () => {
      if (!start) return;
      const word = start.word;
      start = null;
      if (!moved) { if (word) openGloss(word); else flipCard(); return; }
      if (Math.abs(dx) > 100 || Math.abs(vx) > .6) { swipe(Math.abs(vx) > .6 ? Math.sign(vx) : Math.sign(dx)); return; }
      gsap.to(card, { x: 0, y: 0, rotation: 0, duration: .6, ease: 'elastic.out(1, .55)' });
      gsap.to([stamps.know, stamps.again], { opacity: 0, duration: .2 });
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', end);
  }
  function swipe(dir) {
    if (!deck || !deck.card || deck.busy) return;
    deck.busy = true;
    const card = deck.card;
    const w = deck.words[deck.i];
    hush();
    sound.play('whoosh');
    markCard(w, dir > 0);
    if (dir > 0) { mimi.hop(10); mimi.setMood('joy', { after: .8, then: 'smile' }); } else mimi.setMood('gentle', { after: 1, then: 'smile' });
    const done = () => { deck.busy = false; deck.i++; renderCard(); };
    if (calm()) { done(); return; }
    gsap.to(card.querySelector(dir > 0 ? '.stamp.know' : '.stamp.again'), { opacity: 1, duration: .1 });
    gsap.to(card, { x: dir * (innerWidth * .8 + 220), y: '+=50', rotation: dir * 26, duration: .42, ease: 'power2.in', onComplete: done });
  }
  function markCard(w, know) {
    const t = dayNo();
    const map = store.data.words;
    const s = map[w.id];
    if (know) {
      if (!s) map[w.id] = { b: 1, d: t + 1, n: 0, ok: 0 };
      else if (s.b < 1) { s.b = 1; s.d = t + 1; }
      deck.know++;
    } else {
      if (!s) map[w.id] = { b: 0, d: t, n: 0, ok: 0, hold: 1 };
      else { s.b = 0; s.d = t; s.hold = 1; }
      deck.again.push(w);
    }
    const day = dayStat();
    day.c = (day.c || 0) + 1;
    touchStreak();
    store.save();
  }
  function doneCards() {
    $('deck').hidden = true;
    $('deck-actions').hidden = true;
    const panel = $('deck-done');
    panel.hidden = false;
    countTo($('done-know'), deck.know, { dur: .7 });
    countTo($('done-again'), deck.again.length, { dur: .7 });
    $('done-again-btn').hidden = !deck.again.length;
    if (!calm()) gsap.fromTo(panel, { y: 24, scale: .95, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: .5, ease: 'back.out(1.6)' });
    mimi.cheer({ height: 32 });
    sound.play('fanfare');
    say(pick(LINES.cardsDone));
  }
  $('card-know').addEventListener('click', () => swipe(1));
  $('card-again').addEventListener('click', () => swipe(-1));
  $('card-say').addEventListener('click', () => { if (deck && deck.words[deck.i]) { cancelSpeakLater(); speech.speak(deck.words[deck.i].en, { rate: .85 }); } });
  $('cards-close').addEventListener('click', openWords);
  $('done-test').addEventListener('click', () => startSetTest(deck.set.index));
  $('done-again-btn').addEventListener('click', () => startCards(deck.set.index, deck.again));
  $('done-back').addEventListener('click', openWords);

  /* ━━ 18. 文法の一覧とミニ講義 ━━ */
  function openGrammar() {
    stopRound();
    show('grammar');
    renderGrammar();
    say(pick(['はじめての分野は、先にミニ講義があるよ。', '苦手な分野から攻めるのもいいね。', '実戦20問は本番と同じ時間で解く練習だよ。']));
  }
  function renderGrammar() {
    const map = store.data.gram;
    const mastered = GRAMMAR.filter(gramMastered).length;
    $('grammar-sum').textContent = `正解 ${mastered} / ${GRAMMAR.length}問　${CATS.length}分野`;
    $('g-drill-sub').textContent = `全分野から・1問${timerSec() || 20}秒`;
    const due = dueGrammar().length;
    $('g-review-sub').textContent = due ? `${due}問` : 'いまはありません';
    $('g-review').disabled = !due;
    const box = $('cats');
    box.replaceChildren();
    CATS.forEach(cat => {
      const list = GRAMMAR.filter(g => g.cat === cat.id);
      const ok = list.filter(gramMastered).length;
      const row = make('div', 'cat');
      const name = make('div', 'cat-name');
      name.append(make('b', null, cat.name), make('small', null, cat.desc));
      const btns = make('div', 'set-btns');
      const learn = make('button', 'alt', '講義');
      learn.type = 'button';
      learn.addEventListener('click', () => openLesson(cat.id, false));
      const go = make('button', null, '10問');
      go.type = 'button';
      go.addEventListener('click', () => (store.data.seenLesson[cat.id] ? startCatQuiz(cat.id) : openLesson(cat.id, true)));
      btns.append(learn, go);
      const meter = make('div', 'set-meter');
      const bar = make('i', 'bar');
      const fill = make('i');
      bar.append(fill);
      const tried = list.filter(g => map[g.id]).length;
      meter.append(bar, make('span', null, `正解 ${ok}/${list.length}${tried ? '' : '（まだ）'}`));
      row.append(name, btns, meter);
      box.append(row);
      setBar(fill, ok / list.length, .8, .2);
    });
  }
  $('g-drill').addEventListener('click', startDrill);
  $('g-review').addEventListener('click', startGrammarReview);

  let lesson = null;
  function openLesson(catId, thenQuiz) {
    stopRound();
    const cat = CAT.get(catId);
    lesson = { cat, i: 0, thenQuiz };
    store.data.seenLesson[catId] = 1;
    store.save();
    show('lesson');
    $('lesson-title').textContent = `${cat.name}のコツ`;
    say(pick(LINES.lesson));
    renderLesson(0);
  }
  function renderLesson(dir) {
    const card = $('lcard');
    const c = lesson.cat.lesson[lesson.i];
    const last = lesson.i === lesson.cat.lesson.length - 1;
    const fill = () => {
      const ex = make('p', 'lex', c.ex);
      ex.lang = 'en';
      card.replaceChildren(make('p', 'lno', `コツ ${lesson.i + 1}`), make('h2', null, c.h), make('p', 'lp', c.p), ex);
      $('lesson-count').textContent = `${lesson.i + 1} / ${lesson.cat.lesson.length}`;
      $('lesson-prev').disabled = lesson.i === 0;
      $('lesson-next').textContent = last ? '問題を解く（10問）' : 'つぎへ';
    };
    if (!dir || calm()) { fill(); return; }
    mimi.hop(8);
    gsap.to(card, {
      x: -30 * dir, opacity: 0, duration: .16, ease: 'power2.in', onComplete: () => {
        fill();
        gsap.fromTo(card, { x: 30 * dir, opacity: 0 }, { x: 0, opacity: 1, duration: .36, ease: 'power3.out', clearProps: 'transform,opacity' });
        gsap.from(card.children, { y: 10, opacity: 0, duration: .3, ease: 'power2.out', stagger: .06, delay: .05, clearProps: 'transform,opacity' });
      },
    });
  }
  $('lesson-next').addEventListener('click', () => {
    if (!lesson) return;
    if (lesson.i === lesson.cat.lesson.length - 1) { startCatQuiz(lesson.cat.id); return; }
    lesson.i++;
    renderLesson(1);
  });
  $('lesson-prev').addEventListener('click', () => {
    if (!lesson || lesson.i === 0) return;
    lesson.i--;
    renderLesson(-1);
  });
  $('lesson-close').addEventListener('click', openGrammar);

  /* ━━ 19. プロフィール（記録）と設定 ━━ */
  function openProfile() {
    stopRound();
    show('profile');
    renderProfile();
    const days = Object.values(store.data.days).filter(x => (x.q || 0) + (x.c || 0) > 0).length;
    const streak = currentStreak();
    say(streak >= 2 ? `${streak}日続いてるね！この調子。` : days ? `これまでに${days}日勉強したね。記録は、がんばった証だよ。` : 'ここに勉強の記録がたまっていくよ。');
  }
  function renderProfile() {
    const d = store.data;
    const all = Object.values(d.days);
    const total = all.reduce((s, x) => s + (x.q || 0), 0);
    const right = all.reduce((s, x) => s + (x.ok || 0), 0);
    const name = d.profile.name.trim();
    $('profile-title').textContent = name ? `${name}さん` : 'プロフィール';
    $('records-sum').textContent = `Lv.${levelInfo(d.xp).level}（${d.xp.toLocaleString()} XP）　目標 ${d.profile.goal}点`;
    const tiles = [
      [`${currentStreak()}日`, `連続・最高${d.streak.best}日`],
      [String(total), '解いた問題'],
      [total ? `${Math.round((right / total) * 100)}%` : '—', '正答率'],
    ];
    renderClosetCard();
    $('records-summary').replaceChildren(...tiles.map(([value, label]) => {
      const box = make('div', 'stat');
      box.append(make('b', null, value), make('small', null, label));
      return box;
    }));

    const now = new Date();
    calMonth = { y: now.getFullYear(), m: now.getMonth() };
    renderCalendar();
    renderWeak();

    const cats = $('records-cats');
    cats.replaceChildren();
    CATS.forEach(cat => {
      const states = GRAMMAR.filter(g => g.cat === cat.id).map(g => d.gram[g.id]).filter(Boolean);
      const n = states.reduce((s, x) => s + x.n, 0);
      const ok = states.reduce((s, x) => s + x.ok, 0);
      const row = make('div', 'catbar');
      const bar = make('i', 'bar good');
      const fill = make('i');
      bar.append(fill);
      row.append(make('span', null, cat.name), bar, make('b', null, n ? `${Math.round((ok / n) * 100)}%` : '—'));
      cats.append(row);
      setBar(fill, n ? ok / n : 0, .8, .2);
    });

    const hist = $('records-hist');
    hist.replaceChildren();
    if (!d.history.length) hist.append(make('li', 'empty', 'まだ記録がありません。'));
    d.history.slice(0, 8).forEach(h => {
      const li = make('li');
      const at = new Date(h.at);
      const left = make('span', null, h.title);
      left.append(make('small', null, `${at.getMonth() + 1}/${at.getDate()} ${pad(at.getHours())}:${pad(at.getMinutes())}`));
      li.append(left, make('b', null, `${h.ok}/${h.n}`));
      hist.append(li);
    });
  }

  function openSettings() {
    stopRound();
    show('settings');
    // 前に開いた引き継ぎコードの欄は閉じておく（消した記録のコードが残って見えないように）
    $('transfer').hidden = true;
    $('transfer-text').value = '';
    transferNote('');
    transferMode = null;
    renderSettings();
    say(pick(['音や1日の目標は、ここで変えられるよ。', '機種変更の前は、引き継ぎコードを作っておいてね。']));
  }
  function renderSettings() {
    const d = store.data;
    $('set-name').value = d.profile.name;
    document.querySelectorAll('.seg').forEach(seg => {
      const value = String({ daily: d.profile.daily, timer: d.settings.timer, motion: d.settings.motion }[seg.dataset.set]);
      seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === value)));
    });
    document.querySelectorAll('[data-toggle]').forEach(sw => sw.setAttribute('aria-checked', String(Boolean(d.settings[sw.dataset.toggle]))));
    $('set-accent').querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === (d.settings.accent || 'sumi'))));
    $('about-version').textContent = `バージョン ${VERSION}　単語 ${WORDS.length}語　文法 ${GRAMMAR.length}問`;
    renderExportLast();
    renderInstall();
  }
  // 苦手の傾向：いまの力が低い分野・まちがえ方・まちがえやすい単語。ここに出ているものを、次のレッスンで多めに出す
  function renderWeak() {
    const box = $('records-weak');
    box.replaceChildren();
    const focus = weakFocus();
    const conf = confusions().slice(0, 4);
    const words = weakWords(5);
    if (!focus.length && !conf.length && !words.length) {
      box.append(make('p', 'empty', 'まだ目立つ苦手はありません。問題を解くと、まちがえ方の傾向がここにまとまります。'));
      return;
    }
    const lead = make('p', 'weak-lead');
    lead.textContent = focus.length
      ? `次のレッスンでは、${focusText(focus)}を多めに出します。まちがえた問題は、同じ回の少しあとにもう一度（文法は類題で）出します。`
      : 'まちがえた問題は、同じ回の少しあとにもう一度（文法は類題で）出します。';
    box.append(lead);
    if (focus.length) {
      box.append(make('h3', 'weak-h', '力をつけたい分野'));
      focus.forEach(x => {
        const row = make('div', 'catbar');
        const bar = make('i', 'bar bad');
        const fill = make('i');
        bar.append(fill);
        // 右の数字は「いまの力」（最近の答えを重く見た正答率）。下の小さい字は直近の結果そのもの
        const name = make('span', null, x.cat.name);
        if (x.rn) name.append(make('small', null, `直近${x.rn}問で${x.rok}問正解`));
        row.append(name, bar, make('b', null, `${Math.round(x.acc * 100)}%`));
        box.append(row);
        setBar(fill, x.acc, .8, .2);
      });
    }
    if (conf.length) {
      box.append(make('h3', 'weak-h', 'まちがえ方（最近3週間）'));
      const ul = make('ul', 'weak-list');
      conf.forEach(c => {
        const li = make('li');
        const text = make('span');
        text.append(make('span', `ptag t-${posTone(c.right)}`, c.right), ' が入る所で ', make('span', `ptag t-${posTone(c.chose)}`, c.chose), ' を選んだ');
        text.append(make('small', null, CAT.get(c.cat).name));
        li.append(text, make('b', null, `${c.n}回`));
        ul.append(li);
      });
      box.append(ul);
    }
    if (words.length) {
      box.append(make('h3', 'weak-h', 'まちがえやすい単語'));
      const ul = make('ul', 'weak-list');
      words.forEach(w => {
        const s = store.data.words[w.id];
        const li = make('li');
        const text = make('span');
        const en = make('b', 'weak-en', w.en);
        en.lang = 'en';
        text.append(en, `　${w.ja}`);
        const partner = s.mix && WORD.get(s.mix[0]);
        if (partner) {
          const small = make('small', null, 'まちがえた相手：');
          const p = make('span', null, `${partner.en}（${partner.ja}）`);
          small.append(p);
          text.append(small);
        }
        li.append(text, make('b', null, `${s.n - s.ok}回`));
        ul.append(li);
      });
      box.append(ul);
    }
  }
  function renderExportLast() {
    const at = store.data.lastExport;
    const days = at ? Math.floor((Date.now() - at) / 864e5) : null;
    const date = at ? new Date(at) : null;
    $('export-last').textContent = !at
      ? 'まだ引き継ぎコードを作っていません。'
      : `前回コードを作った日：${date.getMonth() + 1}月${date.getDate()}日${days >= 14 ? '（そろそろ新しいコードを作っておくと安心です）' : ''}`;
  }
  // ふつうの月のカレンダー（月曜はじまり）。問題を解くかカードをめくった日に色をつける
  let calMonth = null;
  const studied = key => {
    const stat = store.data.days[key];
    return Boolean(stat && ((stat.q || 0) + (stat.c || 0) > 0));
  };
  function renderCalendar(dir = 0) {
    const { y, m } = calMonth;
    const now = new Date();
    const todayKey = dayKey(now);
    const isThisMonth = y === now.getFullYear() && m === now.getMonth();
    $('cal-title').textContent = `${y}年${m + 1}月`;
    $('cal-next').disabled = isThisMonth;
    const cal = $('records-cal');
    cal.replaceChildren();
    const blanks = (new Date(y, m, 1).getDay() + 6) % 7;
    for (let i = 0; i < blanks; i++) cal.append(make('i'));
    const days = new Date(y, m + 1, 0).getDate();
    let count = 0;
    for (let day = 1; day <= days; day++) {
      const date = new Date(y, m, day);
      const key = dayKey(date);
      const cell = make('span', null, String(day));
      if (studied(key)) { cell.classList.add('done'); count++; }
      if (key === todayKey) cell.classList.add('cal-today');
      if (date > now) cell.classList.add('future');
      cell.setAttribute('aria-label', `${m + 1}月${day}日${cell.classList.contains('done') ? '、勉強した日' : ''}`);
      cal.append(cell);
    }
    const note = $('cal-note');
    note.replaceChildren();
    if (count) note.append(`${isThisMonth ? '今月' : `${m + 1}月`}は `, make('b', null, String(count)), ' 日勉強しました');
    else note.textContent = isThisMonth ? '今月はまだ勉強した日がありません。今日から始めよう！' : `${m + 1}月に勉強した日はありません`;
    if (calm()) return;
    if (dir) gsap.fromTo(cal, { x: 24 * dir, opacity: 0 }, { x: 0, opacity: 1, duration: .32, ease: 'power3.out', clearProps: 'transform,opacity' });
    const done = cal.querySelectorAll('.done');
    if (done.length) gsap.from(done, { scale: 0, duration: .45, ease: 'back.out(2.5)', stagger: .03, delay: dir ? .1 : .3, clearProps: 'transform' });
  }
  $('cal-prev').addEventListener('click', () => {
    calMonth = calMonth.m === 0 ? { y: calMonth.y - 1, m: 11 } : { y: calMonth.y, m: calMonth.m - 1 };
    renderCalendar(-1);
  });
  $('cal-next').addEventListener('click', () => {
    if ($('cal-next').disabled) return;
    calMonth = calMonth.m === 11 ? { y: calMonth.y + 1, m: 0 } : { y: calMonth.y, m: calMonth.m + 1 };
    renderCalendar(1);
  });

  $('set-name').addEventListener('input', e => { store.data.profile.name = e.target.value.trim().slice(0, 12); store.save(); });
  document.querySelectorAll('.seg').forEach(seg => seg.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const key = seg.dataset.set;
    if (key === 'daily') store.data.profile.daily = Number(btn.dataset.v);
    else if (key === 'timer') store.data.settings.timer = Number(btn.dataset.v);
    else store.data.settings.motion = btn.dataset.v;
    store.save();
    seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    if (key === 'motion') applyMotion();
    if (!calm()) gsap.fromTo(btn, { scale: .85 }, { scale: 1, duration: .5, ease: 'elastic.out(1, .5)' });
    mimi.hop(8);
  }));
  document.querySelectorAll('[data-toggle]').forEach(sw => sw.addEventListener('click', () => {
    const key = sw.dataset.toggle;
    store.data.settings[key] = !store.data.settings[key];
    store.save();
    sw.setAttribute('aria-checked', String(store.data.settings[key]));
    if (key === 'voice' && store.data.settings.voice) say('この声、聞こえる？');
    if (key === 'music') { if (store.data.settings.music) bgm.start(); else bgm.stop(); }
  }));
  $('sound-try').addEventListener('click', () => sound.play('levelUp', null, { force: true }));
  // テーマの色：押した色をすぐに画面全体へ
  $('set-accent').addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    store.data.settings.accent = btn.dataset.v;
    store.save();
    applyAccent();
    $('set-accent').querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b === btn)));
    if (!calm()) gsap.fromTo(btn.querySelector('i'), { scale: .8 }, { scale: 1, duration: .5, ease: 'elastic.out(1, .5)', clearProps: 'transform' });
    mimi.hop(8);
    say(pick(['この色、いいね！', 'いい感じ！', '気分が変わるね。']));
  });
  function applyMotion() {
    syncMotion();
    setupAmbient();
    mimi.startIdle();
  }

  /* 引き継ぎコード：記録を文字にして、別の端末やホーム画面アプリへ移す。
     形は「MIMI2:本文の文字数:本文」。本文は記録（JSON）を圧縮して base64 にしたもの。文字数を入れておくので、
     コピーや貼り付けで途中が切れたら、そうとわかる。圧縮（CompressionStream）が使えない端末では前の形「MIMI1:本文」。
     どちらの形も読める。コードは長いので、ファイルに保存（iPhone は共有シート、ほかはダウンロード）もできる */
  let transferMode = null;
  const b64FromBytes = bytes => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const bytesFromB64 = b64 => Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  async function encode(obj) {
    const json = new TextEncoder().encode(JSON.stringify(obj));
    if (window.CompressionStream) {
      try {
        const body = b64FromBytes(await pipe(json, new CompressionStream('deflate-raw')));
        return `MIMI2:${body.length}:${body}`;
      } catch { /* 圧縮できなければ前の形で */ }
    }
    return `MIMI1:${b64FromBytes(json)}`;
  }
  // 読めないときは、どこが悪いかがわかる文を投げる
  async function decode(raw) {
    // iPhone が最初の「MIMI」を小文字にしたり、「:」を全角の「：」にしたりすることがあるので、最初の部分はゆるく読む
    const text = String(raw).replace(/\s+/g, '')
      .replace(/^mimi([12])[:：]/i, 'MIMI$1:')
      .replace(/^(MIMI2:\d+)：/, '$1:');
    if (!text) throw new Error('引き継ぎコードを貼り付けてください。');
    let m = text.match(/^MIMI2:(\d+):([A-Za-z0-9+/=]*)/);
    if (m) {
      const len = Number(m[1]);
      const body = m[2];
      if (body.length < len) throw new Error(`コードが途中で切れています（${len.toLocaleString()}文字のうち${body.length.toLocaleString()}文字しかありません）。最後までコピーしてください。`);
      if (!window.DecompressionStream) throw new Error('この端末のブラウザでは、このコードを読めません。iOS や Chrome を新しくしてください。');
      try {
        return JSON.parse(new TextDecoder().decode(await pipe(bytesFromB64(body.slice(0, len)), new DecompressionStream('deflate-raw'))));
      } catch { throw new Error('コードの中身が読み取れませんでした。コードの途中が書きかわっていないか確かめてください。'); }
    }
    m = text.match(/^MIMI1:([A-Za-z0-9+/=]+)/);
    if (m) {
      try { return JSON.parse(new TextDecoder().decode(bytesFromB64(m[1]))); } catch {
        throw new Error('コードが途中で切れているようです。最後までコピーしてください。');
      }
    }
    throw new Error('コードの最初の部分（「MIMI」で始まるところ）がありません。最初から最後まで、全部コピーしてください。');
  }
  const transferNote = text => { $('transfer-note').textContent = text; };
  const codeFileName = () => `mimis-toeic-${dayKey()}.txt`;
  $('export-btn').addEventListener('click', async () => {
    transferMode = 'export';
    const code = await encode(store.data);
    $('transfer').hidden = false;
    $('transfer-text').value = code;
    $('transfer-text').readOnly = true;
    $('transfer-go').textContent = 'コピーする';
    $('transfer-file').textContent = 'ファイルに保存';
    transferNote(`${code.length.toLocaleString()}文字のコードです。メモに保存するときは、最初の「MIMI」から最後まで全部入っているか確かめてください。LINE などに送ると途中で切れることがあるので、「ファイルに保存」が確実です。`);
    store.data.lastExport = Date.now();
    store.save();
    renderExportLast();
  });
  $('import-btn').addEventListener('click', () => {
    transferMode = 'import';
    $('transfer').hidden = false;
    $('transfer-text').value = '';
    $('transfer-text').readOnly = false;
    $('transfer-text').focus();
    $('transfer-go').textContent = '読み込む';
    $('transfer-file').textContent = 'ファイルから読み込む';
    transferNote('引き継ぎコードを貼り付けるか、保存したファイルを選んでください。いまの記録は置きかわります。');
  });
  async function importCode(text) {
    let next;
    try { next = await decode(text); } catch (e) { transferNote(e.message); return; }
    if (!next || next.v !== 1) { transferNote('このコードは Mimi\'s TOEIC の記録ではないようです。'); return; }
    if (!(await ask('記録を読み込む？', 'いまの端末の記録は、コードの記録に置きかわります。', '読み込む'))) return;
    store.replace(next);
    store.data.lastVisit = dayNo();
    store.save();
    $('transfer').hidden = true;
    $('transfer-text').value = '';
    // 読み込んだ記録の設定（動き・BGM・テーマの色）と着せ替えを、すぐ使う
    applyMotion();
    applyAccent();
    syncCloset();
    applyOutfit();
    if (store.data.settings.music === false) bgm.stop();
    goHome();
    say('記録を引き継いだよ。おかえり！');
  }
  $('transfer-go').addEventListener('click', async () => {
    const text = $('transfer-text').value;
    if (transferMode !== 'export') { importCode(text); return; }
    try {
      await navigator.clipboard.writeText(text);
      transferNote(`コピーしました（${text.length.toLocaleString()}文字）。貼り付けたあと、最初の「MIMI」から最後まで入っているか確かめてください。`);
    } catch {
      // コピーできなかったときは、全部を選んだ状態にして、自分でコピーしてもらう
      const box = $('transfer-text');
      box.readOnly = false;
      box.focus();
      box.setSelectionRange(0, box.value.length);
      transferNote('コードを全部選びました。出てきたメニューの「コピー」を押してください。');
    }
  });
  $('transfer-file').addEventListener('click', async () => {
    if (transferMode !== 'export') { $('transfer-input').click(); return; }
    const file = new File([$('transfer-text').value], codeFileName(), { type: 'text/plain' });
    // iPhone・Android は共有シート（「ファイルに保存」や AirDrop）。使えないときはダウンロード
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Mimi\'s TOEIC の引き継ぎコード' });
        transferNote('保存しました。新しいアプリでは「コードを読み込む」→「ファイルから読み込む」で、このファイルを選んでください。');
        return;
      } catch (e) { if (e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(file);
    const link = make('a');
    link.href = url;
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    transferNote(`「${file.name}」として保存しました。新しいアプリでは「コードを読み込む」→「ファイルから読み込む」で選んでください。`);
  });
  $('transfer-input').addEventListener('change', async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let text = '';
    try { text = await file.text(); } catch { transferNote('ファイルを開けませんでした。'); return; }
    $('transfer-text').value = text.trim();
    importCode(text);
  });
  $('erase-btn').addEventListener('click', async () => {
    if (!(await ask('記録をすべて消す？', '単語・文法の記録、XP、連続日数が消えて、元に戻せません。', '消す'))) return;
    store.reset();
    store.data.lastVisit = dayNo();
    store.save();
    applyAccent();
    applyOutfit();
    greeted = false;
    startWelcome();
  });

  /* ━━ 20. 確認の小窓 ━━ */
  function ask(title, text, yes = 'はい') {
    const dialog = $('ask');
    if (!dialog.showModal) return Promise.resolve(window.confirm(`${title}\n${text}`));
    $('ask-title').textContent = title;
    $('ask-text').textContent = text;
    $('ask-yes').textContent = yes;
    return new Promise(resolve => {
      const finish = value => {
        $('ask-yes').onclick = null;
        $('ask-no').onclick = null;
        dialog.onclose = null;
        if (dialog.open) dialog.close();
        resolve(value);
      };
      $('ask-yes').onclick = () => finish(true);
      $('ask-no').onclick = () => finish(false);
      dialog.onclose = () => finish(false);
      dialog.showModal();
      if (!calm()) gsap.fromTo(dialog, { scale: .9, opacity: 0 }, { scale: 1, opacity: 1, duration: .35, ease: 'back.out(2)', clearProps: 'transform,opacity' });
    });
  }

  /* ━━ 21. キーボード ━━ */
  document.addEventListener('keydown', e => {
    if ((e.target.matches && e.target.matches('input, textarea')) || e.metaKey || e.ctrlKey || e.altKey) return;
    if ($('ask').open) return; // 「ここでやめる？」などを聞いているあいだは、後ろの問題に答えない
    if (current === 'quiz' && round) {
      const i = ['1', '2', '3', '4'].indexOf(e.key) >= 0 ? ['1', '2', '3', '4'].indexOf(e.key) : ['a', 'b', 'c', 'd'].indexOf(e.key.toLowerCase());
      if (i >= 0 && !round.answered && round.q?.choices) { e.preventDefault(); answer(i); }
    } else if (current === 'cards' && deck && !$('deck').hidden) {
      if (e.key === 'ArrowRight') swipe(1);
      else if (e.key === 'ArrowLeft') swipe(-1);
      else if (e.key === ' ') { e.preventDefault(); flipCard(); }
    }
  });

  /* ━━ 22. 画面の端（Android のホーム画面アプリ）と、確かめるための表示 ━━ */
  function measureBars() {
    const probe = getComputedStyle($('saProbe'));
    const bottom = parseFloat(probe.paddingBottom) || 0;
    const homeApp = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    document.documentElement.classList.toggle('home-app', homeApp);
    // Android の Chrome は、上下のバーを theme-color で塗り、ページはその裏に届かない
    document.documentElement.classList.toggle('bars-themed', homeApp && navigator.standalone !== true && bottom === 0 && matchMedia('(pointer: coarse)').matches);
  }
  window.addEventListener('resize', measureBars);
  // 上の端のぼかし（.topfade）は、スクロールしたときだけ出す（止まっているときに1行目がにじまないように）
  const markScrolled = () => document.documentElement.classList.toggle('scrolled', window.scrollY > 4);
  window.addEventListener('scroll', markScrolled, { passive: true });
  markScrolled();
  function showDebug() {
    if ($('dbg')) return;
    const probe = getComputedStyle($('saProbe'));
    const lines = [
      `画面 ${screen.width}×${screen.height}`,
      `表示域 ${innerWidth}×${innerHeight}（html ${document.documentElement.clientHeight}）`,
      `visualViewport ${window.visualViewport ? Math.round(visualViewport.height) : '-'}`,
      `ホーム画面から ${matchMedia('(display-mode: standalone)').matches || navigator.standalone ? 'はい' : 'いいえ'}`,
      `余白 上${probe.paddingTop} 下${probe.paddingBottom}`,
      `上の帯 ${Math.round(document.querySelector('.topcover').getBoundingClientRect().height)}px`,
      `下のバー ${document.documentElement.classList.contains('bars-themed') ? 'ブラウザが塗る' : 'アプリが描く'}`,
      `動きを減らす ${calm() ? 'はい' : 'いいえ'}`,
    ];
    const box = make('pre');
    box.id = 'dbg';
    box.textContent = lines.join('\n');
    Object.assign(box.style, { position: 'fixed', left: '8px', top: 'calc(var(--sa-top) + 8px)', zIndex: 99, margin: 0, padding: '10px 12px', background: 'rgba(0,0,0,.78)', color: '#fff', font: '12px/1.5 ui-monospace,monospace', borderRadius: '10px', whiteSpace: 'pre-wrap' });
    box.addEventListener('click', () => box.remove());
    document.body.append(box);
    const frame = make('div');
    Object.assign(frame.style, { position: 'fixed', inset: '0', border: '2px solid red', pointerEvents: 'none', zIndex: 98 });
    box.addEventListener('click', () => frame.remove());
    document.body.append(frame);
  }
  let dateTaps = [];
  $('home-date').addEventListener('click', () => {
    const now = Date.now();
    dateTaps = [...dateTaps.filter(t => now - t < 2000), now];
    if (dateTaps.length >= 5) { dateTaps = []; showDebug(); }
  });

  /* ━━ 23. アプリとして使う（PWA） ━━ */
  // ストア版（Capacitor）ではファイルがアプリの中にあるので、Service Worker と「ホーム画面に追加」は使わない
  const isOwnPage = window.top === window.self && /^https?:$/.test(location.protocol) && !isNative;
  const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isAppleTouch = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let installEvent = null;
  function renderInstall() {
    const apple = isOwnPage && isAppleTouch && !isInstalled();
    $('install-card').hidden = !(installEvent || apple);
    $('install-btn').hidden = !installEvent;
    $('install-note').hidden = !apple;
  }
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; renderInstall(); });
  window.addEventListener('appinstalled', () => { installEvent = null; renderInstall(); });
  $('install-btn').addEventListener('click', () => { const e = installEvent; installEvent = null; renderInstall(); if (e) e.prompt(); });
  // 新しい版が届いたら知らせる。Service Worker は届いた版をすぐ有効にするので、読み込み直せば新しい版になる。
  // 問題の途中で勝手に読み込み直すと困るので、ボタンを押したときだけ読み込み直す
  function showUpdateToast() {
    const toast = $('toast');
    if (!toast.hidden) return;
    toast.hidden = false;
    if (!calm()) gsap.fromTo(toast, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: .45, ease: 'back.out(1.6)', clearProps: 'transform,opacity' });
  }
  $('toast-go').addEventListener('click', () => location.reload());
  $('toast-x').addEventListener('click', () => { $('toast').hidden = true; });
  if (isOwnPage && 'serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller); // 初めて開いたときは知らせない
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) showUpdateToast(); });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').then(reg => {
        // アプリを開いたまま何日も使う人のために、画面に戻ってきたときにも新しい版を確かめる
        document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
        setTimeout(saveVoices, 8000);
      }).catch(() => { /* 使えなくても普通のページとして動く */ });
    });
  }
  // 英語の音声（約770個・約8MB）を、通信のあるときに1つずつ端末に保存しておく（通信がなくても鳴るように）。
  // データを節約する設定の端末では、鳴らしたものだけが保存される（sw.js）
  function saveVoices() {
    if (!window.caches || !VOICE_FILES.size || (navigator.connection && navigator.connection.saveData)) return;
    caches.open('toeic-mimi-voice-3').then(async cache => { // sw.js の VOICE_CACHE と同じ名前
      const have = new Set((await cache.keys()).map(r => r.url.slice(-12, -4)));
      for (const key of VOICE_FILES) {
        if (have.has(key)) continue;
        if (!navigator.onLine || document.hidden) return; // 次に開いたときに続きから
        try { await cache.add(`voice/${key}.mp3`); } catch { return; }
      }
    }).catch(() => {});
  }
  // 記録が端末の空き容量の整理で消されにくくなるよう、残しておきたいことをブラウザに伝える
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted().then(done => (done ? null : navigator.storage.persist())).catch(() => {});
  }

  /* ━━ 24. はじめる ━━ */
  syncThemeColor();
  measureBars();
  syncMotion();
  setupAmbient();
  mimi.startIdle();
  reduceQuery.addEventListener?.('change', applyMotion);
  if (store.data.onboarded) {
    goHome();
    // ホーム画面のアイコンを長押ししたときのメニュー（manifest の shortcuts）から開いたとき
    const go = new URLSearchParams(location.search).get('go');
    const open = { daily: startDaily, words: openWords, grammar: openGrammar, review: startReview }[go];
    if (go) history.replaceState(history.state, '', location.pathname + location.hash);
    if (open) open();
  } else startWelcome();
  if (location.hash === '#debug') showDebug();

  // 自動テスト用の入口。テストのときだけ外から渡される
  if (window.__TOEIC_HOOK__) {
    window.__TOEIC_HOOK__({
      store, mimi, sound, speech, WORDS, GRAMMAR, SETS, CATS, composeDaily, levelInfo, wordChoices, overlaps, senses,
      startDaily, startDrill, startCatQuiz, startCards, openLesson, goHome, openWords, openGrammar, openProfile, openSettings, openCloset, syncCloset, outfit, applyAccent,
      answer: (i, timedOut) => answer(i, timedOut), rightIndex: () => round?.q?.choices?.findIndex(c => c.right) ?? -1,
      next: () => quizEls.next.click(), currentRound: () => round, currentScreen: () => current, deck: () => deck,
      catSkills, confusions, weakFocus, weakWords, nextGrammar, similarGrammar, openGloss, closeGloss,
      // 文法の文の単語で、意味（gloss.js）がないもの。選択肢の注（grammar-notes.js）が4つそろっていない問題
      glossMissing: () => {
        const missing = new Set();
        for (const g of GRAMMAR) {
          const spans = [...sentenceNode(g.q).querySelectorAll('.w, .blank')];
          spans.forEach((s, i) => { if (s.classList.contains('w') && cleanWord(s.textContent) && !lookUpWord(spans, i)) missing.add(`${g.id}:${s.textContent}`); });
        }
        // 単語の例文も同じように調べる
        for (const w of WORDS) {
          const spans = [...exampleNode(w).querySelectorAll('.w')];
          spans.forEach((s, i) => { if (cleanWord(s.textContent) && !/\d/.test(s.textContent) && !lookUpWord(spans, i)) missing.add(`${w.id}:${s.textContent}`); });
        }
        return [...missing];
      },
      exampleNode,
      notesMissing: () => GRAMMAR.filter(g => g.notes.length !== g.opts.length).map(g => g.id),
      // まちがいの選択肢の理由（grammar-why.js）が3つそろっていない問題
      whyMissing: () => GRAMMAR.filter(g => g.whyNot.filter(Boolean).length !== g.opts.length - 1).map(g => g.id),
    });
  }
})();
