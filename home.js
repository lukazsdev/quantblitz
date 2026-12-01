// quant blitz: the home page. No libraries.
//
//   wall    the hero's field of mental-maths problems that solve themselves (2D canvas)
//   race    a 30-second race against three computer players, drawn like the app's race screen
//   stage   the phone whose screen follows the feature being read
//   path    the app's lesson path, drawn as the page scrolls
//
// With Reduce Motion on, nothing moves: the wall is drawn once, the race still plays (it only moves
// when the player does) and everything else is simply shown.
(() => {
  'use strict';

  const root = document.documentElement;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const rand = (low, high) => low + Math.floor(Math.random() * (high - low + 1));
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const APP_STORE = 'https://apps.apple.com/app/quant-blitz-interview-prep/id6820223409';
  const GOOGLE_PLAY = 'https://play.google.com/store/apps/details?id=com.qdevblitz.app';

  // The same ranges as the classic timed arithmetic tests: sums and differences to 100, and times
  // tables of 2 to 12 against 2 to 100, with division as the inverse.
  function makeProblem() {
    const kind = rand(0, 3);
    if (kind === 0) {
      const a = rand(2, 100);
      const b = rand(2, 100);
      return { q: `${a} + ${b}`, a: String(a + b) };
    }
    if (kind === 1) {
      const a = rand(2, 100);
      const b = rand(2, 100);
      return { q: `${a + b} − ${a}`, a: String(b) };
    }
    const a = rand(2, 12);
    const b = rand(2, 100);
    return kind === 2
      ? { q: `${a} × ${b}`, a: String(a * b) }
      : { q: `${a * b} ÷ ${a}`, a: String(b) };
  }

  // One listener for scrolling and resizing, shared by everything that follows the page.
  const followers = [];
  let followFrame = 0;
  function follow(fn) {
    followers.push(fn);
    fn();
  }
  function followNow() {
    followFrame = 0;
    for (const fn of followers) fn();
  }
  function queueFollow() {
    if (!followFrame) followFrame = requestAnimationFrame(followNow);
  }
  addEventListener('scroll', queueFollow, { passive: true });
  addEventListener('resize', queueFollow);

  // ---------------------------------------------------------------- headline

  // Wraps each word so it can rise into place behind its own mask. The bolt stays with the last word.
  function splitWords(heading) {
    let count = 0;
    const walk = (node) => {
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE) {
          const pieces = document.createDocumentFragment();
          for (const part of child.textContent.split(/(\s+)/)) {
            if (!part) continue;
            if (/^\s+$/.test(part)) {
              pieces.appendChild(document.createTextNode(' '));
              continue;
            }
            const word = document.createElement('span');
            const inner = document.createElement('span');
            word.className = 'w';
            inner.textContent = part;
            inner.style.setProperty('--w', count++);
            word.appendChild(inner);
            pieces.appendChild(word);
          }
          node.replaceChild(pieces, child);
        } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName === 'EM') {
          walk(child);
        }
      }
    };
    walk(heading);
    const bolt = $('.bolt', heading);
    const last = $$('.w', heading).pop();
    if (bolt && last) {
      const keep = document.createElement('span');
      keep.style.whiteSpace = 'nowrap';
      last.replaceWith(keep);
      keep.append(last, bolt);
    }
  }

  // ---------------------------------------------------------------- the wall

  const IDLE = 0;
  const SOLVING = 1;
  const LIT = 2;
  const DONE = 3;

  function startWall(canvas, moving) {
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const host = canvas.parentElement;
    let width = 0;
    let height = 0;
    let cellWidth = 0;
    let rowHeight = 0;
    let glyph = 0;
    let font = '';
    let cells = [];
    let wave = null;
    let frame = 0;
    let last = 0;
    let drip = 0;
    let visible = false;
    const pointer = { x: 0, y: 0, fresh: false };

    function build() {
      const box = host.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = box.width;
      height = box.height;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const small = width < 640;
      cellWidth = small ? 128 : 166;
      rowHeight = small ? 30 : 36;
      font = `500 ${small ? 11 : 13}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
      ctx.font = font;
      ctx.textBaseline = 'middle';
      glyph = ctx.measureText('0').width;

      // Problems behind the text are kept faint so the words stay easy to read.
      const quiet = $$('[data-quiet]', host).map((el) => {
        const r = el.getBoundingClientRect();
        return {
          left: r.left - box.left - 30,
          top: r.top - box.top - 20,
          right: r.right - box.left + 30,
          bottom: r.bottom - box.top + 20,
        };
      });

      cells = [];
      const rows = Math.ceil(height / rowHeight);
      const columns = Math.ceil(width / cellWidth) + 1;
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const x = column * cellWidth - (row % 2 ? cellWidth / 2 : 0);
          const y = row * rowHeight;
          const cx = x + cellWidth / 2;
          const cy = y + rowHeight / 2;
          const hushed = quiet.some(
            (q) => cx > q.left && cx < q.right && cy > q.top && cy < q.bottom,
          );
          const problem = makeProblem();
          cells.push({
            x,
            y,
            cx,
            cy,
            q: problem.q,
            a: problem.a,
            shown: '',
            tick: -1,
            state: Math.random() < 0.3 ? DONE : IDLE,
            time: 0,
            wait: 2 + Math.random() * 10,
            gain: hushed ? 0.36 : 1,
          });
        }
      }
      ctx.clearRect(0, 0, width, height);
      for (const cell of cells) paint(cell);
    }

    function paint(cell) {
      ctx.clearRect(cell.x, cell.y, cellWidth, rowHeight);
      let glow = 0;
      if (cell.state === SOLVING) glow = (cell.time / 0.3) * 0.7;
      else if (cell.state === LIT) glow = (1 - cell.time / 1.6) ** 2;
      const head = `${cell.q} = `;
      const y = cell.y + rowHeight / 2;
      ctx.fillStyle = `rgba(138, 150, 163, ${(0.15 + glow * 0.6) * cell.gain})`;
      ctx.fillText(head, cell.x + 6, y);
      if (cell.state === IDLE) return;
      const answer = cell.state === SOLVING ? cell.shown : cell.a;
      const alpha = cell.state === DONE ? 0.3 : cell.state === SOLVING ? 0.6 : 0.3 + glow * 0.7;
      ctx.fillStyle = `rgba(0, 214, 143, ${alpha * cell.gain})`;
      ctx.fillText(answer, cell.x + 6 + head.length * glyph, y);
    }

    function fire(cell, even) {
      if (!cell || cell.state === SOLVING || cell.state === LIT) return;
      if (cell.state === DONE) {
        if (!even) return;
        const problem = makeProblem();
        cell.q = problem.q;
        cell.a = problem.a;
      }
      cell.state = SOLVING;
      cell.time = 0;
      cell.tick = -1;
    }

    function step(now) {
      frame = requestAnimationFrame(step);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.font = font;
      ctx.textBaseline = 'middle';

      drip -= dt;
      if (drip <= 0) {
        drip = 0.04 + Math.random() * 0.11;
        fire(cells[rand(0, cells.length - 1)], false);
      }
      if (wave) {
        const before = wave.radius;
        wave.radius += dt * 1150;
        for (const cell of cells) {
          const distance = Math.hypot(cell.cx - wave.x, cell.cy - wave.y);
          if (distance >= before && distance < wave.radius) fire(cell, true);
        }
        if (before > Math.hypot(width, height)) wave = null;
      }
      if (pointer.fresh) {
        pointer.fresh = false;
        for (const cell of cells) {
          if (Math.abs(cell.cx - pointer.x) < 120 && Math.abs(cell.cy - pointer.y) < 56) {
            fire(cell, false);
          }
        }
      }

      for (const cell of cells) {
        if (cell.state === IDLE) continue;
        if (cell.state === DONE) {
          cell.wait -= dt;
          if (cell.wait <= 0) {
            const problem = makeProblem();
            cell.q = problem.q;
            cell.a = problem.a;
            cell.state = IDLE;
            paint(cell);
          }
          continue;
        }
        cell.time += dt;
        if (cell.state === SOLVING) {
          if (cell.time >= 0.3) {
            cell.state = LIT;
            cell.time = 0;
          } else {
            const tick = Math.floor(cell.time / 0.05);
            if (tick !== cell.tick) {
              cell.tick = tick;
              let digits = '';
              for (let i = 0; i < cell.a.length; i++) digits += rand(0, 9);
              cell.shown = digits;
            }
          }
        } else if (cell.time >= 1.6) {
          cell.state = DONE;
          cell.wait = 4 + Math.random() * 10;
        }
        paint(cell);
      }
    }

    function run(on) {
      if (on && !frame) {
        last = performance.now();
        frame = requestAnimationFrame(step);
      } else if (!on && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    }

    build();
    if (document.fonts && document.fonts.load) {
      document.fonts.load('500 13px "JetBrains Mono"').then(build, () => {});
    }
    let resizeFrame = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => {
        const box = host.getBoundingClientRect();
        if (Math.abs(box.width - width) > 1 || Math.abs(box.height - height) > 1) build();
      });
    }).observe(host);

    if (moving) {
      new IntersectionObserver((entries) => {
        visible = entries[0].isIntersecting;
        run(visible);
      }).observe(host);
      addEventListener(
        'pointermove',
        (event) => {
          if (!visible || event.pointerType === 'touch') return;
          const box = canvas.getBoundingClientRect();
          pointer.x = event.clientX - box.left;
          pointer.y = event.clientY - box.top;
          pointer.fresh = true;
        },
        { passive: true },
      );
    }

    return {
      // A ring that sweeps out from a point on the screen and solves everything it passes.
      wave(clientX, clientY) {
        const box = canvas.getBoundingClientRect();
        wave = { x: clientX - box.left, y: clientY - box.top, radius: 0 };
      },
    };
  }

  // ---------------------------------------------------------------- the race

  function startRace(moving) {
    const game = $('#game');
    const chart = $('#g-chart');
    if (!game || !chart) return;
    const ctx = chart.getContext('2d');
    const ui = {
      bar: $('#g-bar'),
      clock: $('#g-clock'),
      score: $('#g-score'),
      place: $('#g-place'),
      move: $('#g-move'),
      problem: $('#g-problem'),
      answer: $('#g-answer'),
      streak: $('#g-streak'),
      pad: $('#g-pad'),
      start: $('#g-start'),
      again: $('#g-again'),
      done: $('#g-done'),
      rank: $('#g-rank'),
      sub: $('#g-sub'),
      say: $('#g-say'),
    };
    const LENGTH = 30;
    const STEP = 0.1;
    const FIELD = [
      { name: 'rapid-fermi', color: '#a78bfa', rate: 0.42 },
      { name: 'keen-euler', color: '#7aa2ff', rate: 0.33 },
      { name: 'calm-bayes', color: '#ff9f5a', rate: 0.25 },
    ];
    const FLAME =
      '<svg viewBox="0 0 12 14" width="9" height="11" aria-hidden="true"><path fill="currentColor" d="M6.3 0c.5 2.6 3.5 3.9 3.5 7.6a3.8 3.8 0 0 1-7.6 0c0-1.3.5-2.4 1.300-3.200.2 1 .7 1.600 1.400 1.800C4.700 4 5.300 1.900 6.300 0z"/></svg>';
    const ORDINALS = ['1st', '2nd', '3rd', '4th'];
    const gap = (rate) => (0.45 + Math.random() * 1.1) / rate;

    let state = 'idle'; // idle (the card plays itself) | count | run | done
    let racers = [];
    let you = null;
    let ghost = null;
    let problem = null;
    let typed = '';
    let time = 0;
    let sampled = 0;
    let streak = 0;
    let place = 1;
    let range = 3;
    let hold = 0;
    let countFrom = 0;
    let frame = 0;
    let last = 0;
    let visible = false;
    let chartWidth = 0;
    let chartHeight = 0;
    let wrongTimer = 0;
    let moveTimer = 0;

    function setState(next) {
      state = next;
      game.dataset.state = next;
    }

    function nextProblem() {
      const before = problem && problem.q;
      do problem = makeProblem();
      while (problem.q === before);
      ui.problem.textContent = problem.q;
    }

    function reset(selfPlaying) {
      racers = FIELD.map((bot) => ({
        ...bot,
        score: 0,
        next: gap(bot.rate) * (0.5 + Math.random() * 0.5),
        history: [0],
      }));
      you = { name: 'you', color: '#00d68f', score: 0, history: [0] };
      racers.push(you);
      ghost = selfPlaying ? { from: 0, until: gap(0.36) } : null;
      time = 0;
      sampled = 0;
      streak = 0;
      place = 1;
      range = 3;
      typed = '';
      clearTimeout(wrongTimer);
      ui.answer.className = 'answer';
      ui.answer.textContent = '';
      ui.score.textContent = '0';
      ui.streak.textContent = '';
      ui.place.textContent = 'you 1st of 4';
      ui.move.classList.remove('is-on');
      nextProblem();
      showClock();
    }

    function showClock() {
      const left = LENGTH - time;
      ui.bar.style.transform = `scaleX(${left / LENGTH})`;
      ui.clock.textContent = `0:${String(Math.ceil(left)).padStart(2, '0')}`;
      game.toggleAttribute('data-urgent', state === 'run' && left <= 5);
    }

    function showPlace() {
      const now = 1 + racers.filter((racer) => racer.score > you.score).length;
      if (now === place) return;
      const up = now < place;
      place = now;
      ui.place.textContent = `you ${ORDINALS[place - 1]} of 4`;
      ui.move.textContent = `${up ? '▲ up' : '▼ down'} to ${ORDINALS[place - 1]}`;
      ui.move.dataset.dir = up ? 'up' : 'down';
      ui.move.classList.add('is-on');
      clearTimeout(moveTimer);
      moveTimer = setTimeout(() => ui.move.classList.remove('is-on'), 1600);
    }

    function correct() {
      you.score++;
      streak++;
      typed = '';
      ui.score.textContent = String(you.score);
      ui.streak.innerHTML = streak >= 3 ? `${FLAME} ×${streak}` : '';
      ui.answer.textContent = '';
      ui.answer.className = 'answer';
      void ui.answer.offsetWidth;
      ui.answer.classList.add('is-right');
      nextProblem();
      showPlace();
    }

    function wrong() {
      streak = 0;
      typed = '';
      ui.streak.textContent = '';
      ui.answer.className = 'answer is-wrong';
      clearTimeout(wrongTimer);
      wrongTimer = setTimeout(() => {
        ui.answer.classList.remove('is-wrong');
        if (!typed) ui.answer.textContent = '';
      }, 300);
    }

    function press(key) {
      if (state !== 'run') return;
      if (ui.answer.classList.contains('is-wrong')) {
        clearTimeout(wrongTimer);
        ui.answer.classList.remove('is-wrong');
      }
      if (key === 'back') typed = typed.slice(0, -1);
      else if (typed.length < 6) typed += key;
      ui.answer.textContent = typed;
      if (typed === problem.a) correct();
      else if (typed.length >= problem.a.length) wrong();
    }

    function advance(dt) {
      time = Math.min(LENGTH, time + dt);
      for (const racer of racers) {
        if (racer === you) continue;
        while (racer.next <= time) {
          racer.score++;
          racer.next += gap(racer.rate);
        }
      }
      if (ghost) {
        if (time >= ghost.until) {
          correct();
          ghost.from = time;
          ghost.until = time + gap(0.36);
        } else {
          // The self-playing card types its answer over the second half of each think.
          const through = (time - ghost.from) / (ghost.until - ghost.from);
          const digits = clamp(
            Math.floor(((through - 0.45) / 0.55) * (problem.a.length + 1)),
            0,
            problem.a.length,
          );
          const text = problem.a.slice(0, digits);
          if (text !== typed) {
            typed = text;
            ui.answer.textContent = text;
          }
        }
      }
      while (sampled + STEP <= time + 1e-9) {
        sampled += STEP;
        for (const racer of racers) racer.history.push(racer.score);
      }
      showPlace();
      showClock();
    }

    function finish() {
      setState('done');
      showClock();
      ui.rank.textContent = ORDINALS[place - 1];
      ui.sub.textContent = `${you.score} ${you.score === 1 ? 'answer' : 'answers'} in 30 seconds`;
      ui.done.hidden = false;
      ui.say.textContent = `Race over. You finished ${ORDINALS[place - 1]} of 4 with ${you.score} correct.`;
    }

    function begin() {
      ui.done.hidden = true;
      reset(false);
      setState('count');
      countFrom = performance.now();
      ui.problem.textContent = '3';
      ui.say.textContent = 'The race starts in three seconds.';
      // Keep the whole card on screen: the problem and the keys are needed together.
      const box = game.getBoundingClientRect();
      if (box.top < 64 || box.bottom > innerHeight) {
        const top = box.height > innerHeight - 76 ? box.bottom - innerHeight + 8 : box.top - 76;
        scrollBy({ top, behavior: moving ? 'smooth' : 'auto' });
      }
      kick();
    }

    // The chart: each racer's lead over the average score, as in the app's race screen.
    function sizeChart() {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      chartWidth = chart.clientWidth;
      chartHeight = chart.clientHeight;
      chart.width = Math.round(chartWidth * ratio);
      chart.height = Math.round(chartHeight * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function draw(settle) {
      const w = chartWidth;
      const h = chartHeight;
      if (!w || !you) return;
      ctx.clearRect(0, 0, w, h);
      const left = 1;
      const right = w - 102;
      const top = 18;
      const bottom = h - 16;
      const middle = (top + bottom) / 2;

      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(138, 150, 163, 0.1)';
      ctx.beginPath();
      for (let i = 0; i <= 3; i++) {
        const x = Math.round(left + ((right - left) * i) / 3) + 0.5;
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(138, 150, 163, 0.26)';
      ctx.beginPath();
      ctx.moveTo(left, Math.round(middle) + 0.5);
      ctx.lineTo(w, Math.round(middle) + 0.5);
      ctx.stroke();
      ctx.font = '500 9px "JetBrains Mono", ui-monospace, Menlo, monospace';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(138, 150, 163, 0.55)';
      ctx.fillText('ahead of the pack', left + 2, 7);
      ctx.fillText('behind', left + 2, h - 6);

      const samples = you.history.length;
      const mean = new Array(samples);
      let peak = 0;
      for (let k = 0; k < samples; k++) {
        let sum = 0;
        for (const racer of racers) sum += racer.history[k];
        mean[k] = sum / racers.length;
        for (const racer of racers) peak = Math.max(peak, Math.abs(racer.history[k] - mean[k]));
      }
      const meanNow = racers.reduce((sum, racer) => sum + racer.score, 0) / racers.length;
      for (const racer of racers) peak = Math.max(peak, Math.abs(racer.score - meanNow));
      const wanted = Math.max(3, peak * 1.25);
      range = settle ? wanted : range + (wanted - range) * 0.12;

      const total = LENGTH / STEP;
      const xAt = (k) => left + ((right - left) * k) / total;
      const yAt = (lead) => middle - (lead / range) * ((bottom - top) / 2);
      const head = time / STEP;

      const ends = [];
      for (const racer of [...racers].sort((a, b) => (a === you) - (b === you))) {
        const mine = racer === you;
        ctx.beginPath();
        for (let k = 0; k < samples; k++) {
          const x = xAt(k);
          const y = yAt(racer.history[k] - mean[k]);
          if (k) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        const endY = yAt(racer.score - meanNow);
        ctx.lineTo(xAt(head), endY);
        ctx.lineJoin = 'round';
        ctx.lineWidth = mine ? 2.4 : 1.15;
        ctx.strokeStyle = racer.color;
        ctx.globalAlpha = mine ? 1 : 0.9;
        ctx.shadowColor = mine ? 'rgba(0, 214, 143, 0.9)' : 'transparent';
        ctx.shadowBlur = mine ? 9 : 0;
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
        ends.push({ racer, mine, y: endY, labelY: endY });
      }

      // Names sit at the end of each line, nudged apart where they would overlap.
      ends.sort((a, b) => a.labelY - b.labelY);
      for (let i = 1; i < ends.length; i++) {
        ends[i].labelY = Math.max(ends[i].labelY, ends[i - 1].labelY + 11);
      }
      const over = ends[ends.length - 1].labelY - (h - 16);
      if (over > 0) for (const end of ends) end.labelY -= over;
      const x = xAt(head);
      for (const end of ends) {
        ctx.fillStyle = end.racer.color;
        ctx.beginPath();
        ctx.arc(x, end.y, end.mine ? 3.2 : 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = `${end.mine ? 700 : 500} 9.5px "JetBrains Mono", ui-monospace, Menlo, monospace`;
        ctx.fillStyle = end.mine ? '#00d68f' : 'rgba(182, 192, 203, 0.82)';
        ctx.fillText(`${end.racer.name} ${end.racer.score}`, x + 9, end.labelY);
      }
    }

    function tick(now) {
      frame = 0;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (state === 'count') {
        const left = 3 - Math.floor((now - countFrom) / 650);
        if (left <= 0) {
          setState('run');
          ui.problem.textContent = problem.q;
          ui.say.textContent = '';
        } else {
          ui.problem.textContent = String(left);
        }
      } else if (state === 'run') {
        advance(dt);
        if (time >= LENGTH) finish();
      } else if (state === 'idle' && ghost) {
        if (hold > 0) {
          hold -= dt;
          if (hold <= 0) reset(true);
        } else {
          advance(dt);
          if (time >= LENGTH) hold = 2.2;
        }
      }
      draw(false);
      kick();
    }

    function kick() {
      const wanted =
        state === 'count' || state === 'run' || (state === 'idle' && ghost && visible && moving);
      if (wanted && !frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }

    ui.pad.addEventListener('pointerdown', (event) => {
      const key = event.target.closest('button');
      if (!key) return;
      event.preventDefault();
      press(key.dataset.key);
    });
    ui.pad.addEventListener('click', (event) => {
      const key = event.target.closest('button');
      if (key && event.detail === 0) press(key.dataset.key);
    });
    addEventListener('keydown', (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (state === 'done' && event.key === 'Enter' && document.activeElement === document.body) {
        begin();
        return;
      }
      if (state !== 'run') return;
      const key = /^[0-9]$/.test(event.key) ? event.key : event.key === 'Backspace' ? 'back' : '';
      if (!key) return;
      event.preventDefault();
      press(key);
      const button = $(`[data-key="${key}"]`, ui.pad);
      if (button) {
        button.classList.add('is-down');
        setTimeout(() => button.classList.remove('is-down'), 90);
      }
    });
    ui.start.addEventListener('click', begin);
    ui.again.addEventListener('click', begin);

    sizeChart();
    reset(true);
    if (!moving) {
      // Reduce Motion: show a finished race instead of one that plays itself.
      while (time < LENGTH) advance(STEP);
      ghost = null;
    }
    draw(true);
    new ResizeObserver(() => {
      sizeChart();
      draw(true);
    }).observe(chart);
    new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
      kick();
    }).observe(game);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => draw(true));
  }

  // ---------------------------------------------------------------- the stage

  function startStage() {
    const features = $$('.feat');
    const shots = $$('#stage .screen img');
    const counter = $('#stage-n');
    if (!features.length || shots.length !== features.length) return;
    let shown = 0;
    follow(() => {
      if (innerWidth < 900) return;
      const middle = innerHeight / 2;
      let best = 0;
      let nearest = Infinity;
      features.forEach((feature, index) => {
        const box = feature.getBoundingClientRect();
        const distance = Math.abs((box.top + box.bottom) / 2 - middle);
        if (distance < nearest) {
          nearest = distance;
          best = index;
        }
      });
      if (best === shown) return;
      shown = best;
      features.forEach((feature, index) => feature.classList.toggle('is-on', index === best));
      shots.forEach((shot, index) => shot.classList.toggle('is-on', index === best));
      if (counter) counter.textContent = String(best + 1).padStart(2, '0');
    });
  }

  // ---------------------------------------------------------------- the path

  function startPath(moving) {
    const wrap = $('#steps');
    if (!wrap) return;
    const steps = $$('.step', wrap);
    const nodes = $$('.node', wrap);
    const base = $('.trace-base', wrap);
    const glow = $('.trace-glow', wrap);
    let total = 0;
    let marks = [];

    function update() {
      if (!total) return;
      if (!moving) {
        glow.style.strokeDashoffset = '0';
        return;
      }
      const box = wrap.getBoundingClientRect();
      const through = clamp((innerHeight * 0.66 - box.top) / box.height, 0, 1);
      const drawn = total * through;
      glow.style.strokeDashoffset = String(total - drawn);
      steps.forEach((step, index) => {
        step.classList.toggle('is-done', through > 0.01 && drawn >= marks[index] - 3);
      });
    }

    // Straight runs joined by rounded corners, the way the app draws its path.
    function layout() {
      const box = wrap.getBoundingClientRect();
      const points = nodes.map((node) => {
        const r = node.getBoundingClientRect();
        return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 };
      });
      let d = `M${points[0].x} ${points[0].y}`;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const across = b.x - a.x;
        if (Math.abs(across) < 2) {
          d += ` V${b.y}`;
          continue;
        }
        const turn = (a.y + b.y) / 2;
        const radius = Math.min(22, Math.abs(across) / 2, (b.y - a.y) / 4);
        const side = Math.sign(across);
        d += ` V${turn - radius} Q${a.x} ${turn} ${a.x + side * radius} ${turn}`;
        d += ` H${b.x - side * radius} Q${b.x} ${turn} ${b.x} ${turn + radius} V${b.y}`;
      }
      base.setAttribute('d', d);
      glow.setAttribute('d', d);
      total = glow.getTotalLength();
      glow.style.strokeDasharray = `${total} ${total}`;
      marks = points.map((point) => {
        let best = 0;
        let nearest = Infinity;
        for (let k = 0; k <= 300; k++) {
          const at = (total * k) / 300;
          const on = glow.getPointAtLength(at);
          const distance = (on.x - point.x) ** 2 + (on.y - point.y) ** 2;
          if (distance < nearest) {
            nearest = distance;
            best = at;
          }
        }
        return best;
      });
      update();
    }

    layout();
    new ResizeObserver(layout).observe(wrap);
    follow(update);
  }

  // ---------------------------------------------------------------- smaller pieces

  function startNav() {
    const nav = $('#nav');
    const bar = $('#progress');
    follow(() => {
      const room = document.documentElement.scrollHeight - innerHeight;
      if (nav) nav.classList.toggle('is-stuck', scrollY > 12);
      if (bar) bar.style.transform = `scaleX(${room > 0 ? clamp(scrollY / room, 0, 1) : 0})`;
    });
    // On a phone the nav button goes straight to that phone's store.
    const agent = navigator.userAgent;
    const store = /iPhone|iPad|iPod/.test(agent)
      ? APP_STORE
      : /Android/.test(agent)
        ? GOOGLE_PLAY
        : '';
    if (store) for (const link of $$('[data-store]')) link.href = store;
  }

  function startReveals() {
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-in');
          watcher.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    );
    for (const el of $$('.reveal')) watcher.observe(el);
  }

  // The clips only play while they are on screen.
  function startVideos() {
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const video = entry.target;
          if (entry.isIntersecting) {
            const playing = video.play();
            if (playing && playing.catch) playing.catch(() => {});
          } else {
            video.pause();
          }
        }
      },
      { threshold: 0.3 },
    );
    for (const video of $$('video')) watcher.observe(video);
  }

  // The sample question, answered the way the app does it.
  function startSample() {
    const quiz = $('.q-card');
    if (!quiz) return;
    quiz.addEventListener('click', (event) => {
      const picked = event.target.closest('.opt');
      if (!picked || quiz.classList.contains('answered')) return;
      const right = picked.dataset.correct === 'true';
      picked.classList.add(right ? 'right' : 'wrong');
      if (!right) $('.opt[data-correct]', quiz).classList.add('right');
      for (const option of $$('.opt', quiz)) option.disabled = true;
      const verdict = $('.verdict', quiz);
      verdict.textContent = right ? 'Correct' : 'Not quite: it’s $4.25';
      verdict.style.color = right ? 'var(--green)' : 'var(--red)';
      quiz.classList.add('answered');
    });
  }

  // ---------------------------------------------------------------- go

  const moving = !reduceMotion;
  if (moving) $$('[data-split]').forEach(splitWords);
  root.classList.add(moving ? 'fx' : 'still');

  startNav();
  startSample();
  startRace(moving);
  startStage();
  startPath(moving);
  const wall = startWall($('#wall'), moving);
  const closingWall = startWall($('#wall-2'), moving);

  if (moving) {
    startReveals();
    startVideos();

    // The bolt strikes, and the strike sweeps across the wall.
    const bolt = $('#bolt');
    if (wall && bolt) {
      setTimeout(() => {
        const box = bolt.getBoundingClientRect();
        wall.wave(box.left + box.width / 2, box.top + box.height / 2);
      }, 760);
    }
    const closing = $('#get');
    if (closingWall && closing) {
      const watcher = new IntersectionObserver(
        (entries) => {
          if (!entries[0].isIntersecting) return;
          const box = closing.getBoundingClientRect();
          closingWall.wave(box.left + box.width / 2, box.top + box.height / 2);
        },
        { threshold: 0.45 },
      );
      watcher.observe(closing);
    }
  }
})();
