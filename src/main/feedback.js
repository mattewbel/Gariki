const fs = require('fs/promises');
const path = require('path');
const capture = require('./capture');
const { kind } = require('./picture');
const { risky, describe, intent, choice, doubts, wantsEnd, goesOn, question, say } = require('./permit');
const NAMES = { codex: 'Codex', claude: 'Claude Code', agy: 'Antigravity' };
const { askPrompt, warmPrompt, workPrompt, parseAnswer, parseResult, mergeList } = require('./protocol');

// A file that is still open somewhere must not hold up the user; the next start of the app clears the folder.
const rm = (p) => fs.rm(p, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});

const LONG = 20000; // ms with several look-ups, then the app asks whether the rest shall wait
// They want it now, whatever it takes. shortcut: the plainest words of each language; the agent understands the others, and then the offer only comes once more than needed.
const AT_ONCE = /지금\s*(바로|당장)|나중\s*말고|right (now|away)|今すぐ|ahora mismo|tout de suite|sofort|jetzt gleich|agora mesmo/i;
// What it looks at, short enough for one line: what it searches for, a file, or the name of a site.
const brief = (what) => { const s = String(what || ''); try { return (/^https?:/i.test(s) ? new URL(s).hostname : s).slice(0, 60); } catch { return ''; } };

// One feedback session: what the user said and drew goes to their agent session, its marks and list come back.
class Feedback {
  constructor({ agent, targets, dir, lang, ui, set = {} }) {
    Object.assign(this, { agent, targets, dir, lang, ui, set }); // targets: the screens and windows they show, see capture.js; set: the user's settings when they began; ui: { compose, clip, marks, list, answer, tell, log, permit, finish, count, busy, error, gone }
    this.list = []; this.inbox = []; this.views = []; this.from = new Map(); this.first = true; this.sharing = true; this.n = 0; // from: which screen a picture shows, and whether they marked something in it
    this.log = []; this.answers = this.tokens = this.settled = this.stops = 0; this.permits = Promise.resolve();
    agent.onUsage = (n) => { this.tokens += n; ui.count(); };
  }

  // Called when a pen stroke ends: remember the view it was drawn on. Returns the id of that view.
  // `entry`: drawn in the window of one list entry. Its marks get a picture of their own. `on`, `at`: the display, and where on it the middle of the stroke is.
  async stroke(entry, on, at) {
    if (!this.sharing || this.shut) return null;
    const { stops } = this, target = under(this.targets.map((t) => ({ target: t, at: capture.locate(t) })), on, at), v = target && await this.#grab(target);
    if (!v || !this.sharing || stops !== this.stops) return null;
    const last = this.views.findLast((x) => x.target === target);
    if (!last?.asked && last?.entry === entry && capture.similar(last, v)) return last.id; // one that is on its way already cannot take a new mark
    v.id = ++this.n; v.entry = entry;
    this.views = [...this.views.slice(-Math.max(7, 1 + this.targets.length)), v]; // shortcut: of more than eight marked pictures in one turn the oldest goes; tell them when somebody marks that many
    return v.id;
  }

  #under(m) { return under(this.targets.map((t) => ({ target: t, at: capture.locate(t) })), m.on, { x: m.x + m.w / 2, y: m.y + m.h / 2 }); }

  async #grab(target) { const v = await capture.grab(target, this.set.shotSize); return v && Object.assign(v, { target }); }

  // Only what they marked goes along with the work, and nothing of a screen they took away since.
  #goes(file) { const s = this.from.get(file); return !!s?.marks && this.targets.includes(s.target); }

  // Another screen, one more, or one less. No picture of what they took away is sent any more, like after share(false). -> the ids of the pictures that are gone.
  show(targets) {
    const off = (v) => !targets.includes(v?.target), gone = this.views.filter(off);
    if (this.targets.some((t) => !targets.includes(t))) this.stops++;
    this.targets = targets; this.views = this.views.filter((v) => !off(v)); if (off(this.seen)) this.seen = null;
    this.changed = true; // the agent hears of it with the next words
    return gone.map((v) => v.id);
  }

  // Kept in memory only, so it is gone when the feedback ends. `item`: said in the window of one list entry.
  #log(who, text, item) { const e = { who, text, item }; this.log.push(e); this.ui.log(e); }
  #tell(text, item) { this.#log('ai', text, item); this.ui.tell(this.replyTo, text); }
  // The app asks this itself, so that work can only start on an answer to this very question. `again`: the answer was not clear.
  // `open` until they answer it or take it back.
  #askEnd(again) {
    if (this.set.finish === 'list') return this.ui.finish(false);
    this.ending = { open: true, list: new Map(this.#agreed().map((x) => [x.id, x.text])), asks: new Set(this.list.filter((x) => x.status === 'asking').map((x) => x.id)) }; this.#tell(say(this.lang)[again ? 'which' : 'end']);
  }
  // Is this a clear answer to our question how to end? Such words sound like the question itself, see #echo in ui/voice.js.
  picks(text) { return !!this.ending?.open && !!choice(text, this.lang); }
  #agreed() { return this.list.filter((x) => x.status === 'agreed'); }
  // `now`: start with what was agreed, without showing the list first. Only when all of it was agreed before we asked: else they look at it first.
  // `look`: something they said may be missing from the list or was said together with a "start". `shut`: they pressed the button, which always shows the list.
  // `asks`: what was still a question when we asked. A new one, or one that was agreed before, is shown first.
  #end(now, { list, asks }) { const agreed = this.#agreed(); if (now && (this.look || this.shut)) { this.lost = true; now = false; } this.ui.finish(now && agreed.length > 0 && !this.list.some((x) => x.status === 'asking' && !asks.has(x.id)) && agreed.every((x) => list.get(x.id) === x.text)); }
  // Off means off: a picture that was being made when they stopped sharing is not sent, even if they share again at once.
  // `shut`: they pressed "end" and only have words left to send. Nothing new of the screen goes with those.
  share(on) { this.sharing = !!on; if (on) this.shut = false; else { this.stops++; this.views = []; this.seen = this.point = null; } }

  // The first question would wait until the agent has read its rules and the whole conversation: 20 seconds and more. So it does that before the user says anything.
  // What they say meanwhile waits: stopped, it would have to begin again. When it fails, the first question brings the rules as before.
  warm() {
    if (!this.first || this.running || this.closed) return;
    this.turn = { warm: true };
    this.running = (async () => {
      const late = setTimeout(() => this.agent.interrupt(), 60000);
      try {
        this.#stage('wake');
        const r = await this.agent.ask({ text: warmPrompt({ lang: this.lang, agent: this.kind, video: !!this.agent.video, style: this.set }), images: [] }, { cancelled: () => this.closed, onApproval: async () => false, onActivity: (a) => this.#stage(a.type === 'tidy' ? 'tidy' : 'wake') });
        if (!r.interrupted) this.first = false;
      } catch { /* the first question tells what is wrong */ } finally { clearTimeout(late); }
      if (this.inbox.length && !this.closed) return this.#answer();
      this.running = null; this.#stage(false);
    })();
  }
  // Getting ready is not an answer: nothing waits for its end but what they said meanwhile.
  get #busy() { return !!this.running && !(this.turn.warm && !this.inbox.length); }

  // The user kept talking while the agent was thinking: stop it and ask again with everything they said.
  // Short answers to our own two questions (allow this? end now?) are handled here and never reach the agent.
  // `to`: the permission card that was open when the user began to speak. `views`: only these pictures belong to it.
  // `more`: words of the same turn follow, about another entry. They may take something back, so nothing ends before them.
  // `rough`: taken before the voice had finished the sentence. "Start now" may have gone on with "no, wait", so they see the list first.
  // 'late': the voice never said that the sentence was over. Probably it was, so nothing is missing, but it allows and starts nothing.
  // `moved`: the agent's frames that they moved, as places on the displays.
  // `dark`: they began to say it while the screen was off.
  say(id, text, item, to, views, more, rough, moved, dark) {
    if (this.closed) return;
    this.replyTo = id; if (more || (rough && rough !== 'late')) this.look = true;
    this.#log('me', text, item);
    const i = intent(text, this.lang), ask = this.asking, ending = this.ending || (this.#busy && this.turn.ending); // still finding out what they meant
    this.ending = this.chosen = null;
    if (ask) {
      if (i === 'deny' || i === 'no') return ask.done(false);
      // Speech is recognised late: right after one request was settled, a "yes" may still belong to that one.
      const late = Date.now() - this.settled < 2500 || (to !== undefined && to !== ask.id);
      if (i === 'allow' && !ask.risky && !late && !rough) return ask.done(true); // rough: it may have gone on with "no"
      if (i === 'allow' || i === 'yes') return this.#tell(ask.risky ? say(this.lang).click : say(this.lang).ask);
      ask.done(false); // they moved on
    } else if (ending?.open) {
      const c = more ? null : choice(text, this.lang), work = c === 'work' && rough !== 'late';
      // What they said just before this may still change the list, so that comes first.
      if (c && this.#busy) return void (this.chosen = { work, ending });
      if (c) return this.#end(work, ending);
      if (i === 'no' || i === 'deny') { ending.open = false; return this.#tell(say(this.lang).goOn); }
      if (i) return this.#askEnd(true); // a plain "yes" chooses neither
    }
    const later = this.#busy && this.turn.offered && !this.turn.cut; // we asked whether the rest of a long search shall wait
    if (later && !ending?.open && goesOn(text, this.lang)) { this.patient = true; this.turn.offered = false; return this.#tell(say(this.lang).still); }
    if (i === 'end' && more) return;
    if (i === 'end') { if (this.#busy && this.set.finish !== 'list') this.endAfter = true; else this.#askEnd(); return; } // nothing to ask: off at once, the running answer still counts
    this.endAfter = wantsEnd(text, this.lang);
    const shared = this.sharing && !dark; // `target`: what a frame they moved stands on now, which may be gone when it is their turn
    this.inbox.push({ id, text, item, ending, later, views: views || this.views.map((v) => v.id), moved: moved?.map((m) => ({ ...m, target: this.#under(m) })), point: this.set.shots === 'marked' || !shared ? null : this.point, shared }); if (shared) this.point = null;
    // About another entry: next in line. While the agent sums up the conversation it is not stopped either: it would have to begin again.
    if (this.running) { if (this.turn.item === item) { this.turn.cut = true; if (!this.turn.tidy && !this.turn.warm) this.agent.interrupt(); } return; }
    this.running = this.#answer();
  }

  async #answer() {
    let batch = [];
    try {
      while (this.inbox.length && !this.closed) {
        // What was said about different entries, or while the screen was off, is asked one after the other.
        const all = [...batch, ...this.inbox.splice(0)], other = all.findIndex((b) => b.item !== all[0].item || b.shared !== all[0].shared);
        batch = other < 0 ? all : all.slice(0, other); if (other > 0) this.inbox.push(...all.slice(other));
        try {
          const { interrupted, again } = await this.#ask(batch.map((b) => b.text).join('\n'), batch[0].item, { ...batch.at(-1), ending: batch.find((b) => b.ending?.open)?.ending, later: batch.some((b) => b.later), views: batch.flatMap((b) => b.views), moved: batch.findLast((b) => b.moved)?.moved }); // words without `moved` left the frames for later, an empty one says that there are none
          if (again) this.inbox.unshift(...batch);
          if (again || !interrupted) batch = [];
          else if (!this.turn.cut && !this.closed) throw new Error('The AI stopped before it answered.'); // by itself, not for new words of theirs
        } catch (e) { batch = []; this.endAfter = false; this.lost = this.wrap; this.missed = this.look = true; if (!this.closed) this.ui.error(e.message); } // what waits behind it still gets its turn; ending does not, or a lost "cancel that" would be worked on
      }
    } finally { this.running = null; this.#stage(false); }
    if (this.wrap) return;
    if (this.chosen && !this.closed) { const { work, ending } = this.chosen; this.chosen = null; return this.#end(work, ending); }
    if (this.endAfter && !this.closed) { const again = this.endAfter === 'again'; this.endAfter = false; this.#askEnd(again); }
  }

  // One at a time, even when the agent asks for several things at once.
  #permit(w) {
    const mine = this.turn, web = ['search', 'fetch'].includes(w.kind) && this.set.web, gone = () => this.closed || this.wrap || mine !== this.turn || mine.cut;
    return (this.permits = this.permits.then(() => gone() || web === 'off' || w.kind === 'edit' /* never before they approved the list */ ? false : web === 'allow' ? true : new Promise((resolve) => {
      const r = risky(w, this.cwd), why = describe(w, this.cwd, this.lang), id = ++this.n;
      this.asking = { id, risky: r, done: (ok) => { this.asking = null; this.settled = Date.now(); this.ui.permit(null); resolve(ok); } };
      this.ui.permit({ ...w, id, risky: r, why });
      this.#tell(question(w, r, this.lang, why));
    })));
  }
  // The buttons of the card.
  permit(id, ok) { if (this.asking?.id === id) this.asking.done(!!ok); }

  // What the user sees while they wait: 'look' while the picture is taken and opened, 'search' while the agent uses a tool,
  // 'answer' while words arrive, 'wake' while it gets ready, and 'think' for everything the agent does not tell us about.
  // `what`: what it looks at.
  #stage(s, what) { if (s !== this.stage || what) this.ui.busy(this.stage = s, brief(what)); }

  // What they marked goes as it was then, everything else they show as it is now.
  // `point`: where the mouse was while the user spoke. Only for a view without pen marks. `only`: ids of the views to use.
  async #images(point, live, only, moved) {
    if (!live()) return [];
    this.#stage('look');
    const drawn = this.views.filter((v) => !only || only.includes(v.id)), off = () => this.wrap || this.shut; // after the end nobody looks at the screen any more
    const pointed = moved.map((m) => m.target); // where the frames are now that they moved
    const rest = off() ? [] : this.targets.filter((t) => !drawn.some((v) => v.target === t) && (this.set.shots !== 'marked' || pointed.includes(t)));
    const fresh = (await Promise.all(rest.map((t) => this.#grab(t)))).filter(Boolean);
    for (const v of fresh) v.id = ++this.n;
    if (rest.length && !fresh.length && !drawn.length) this.ui.gone();
    if (this.wrap || (this.shut && !drawn.length)) { this.lost ||= drawn.length > 0; return []; } // it ended meanwhile: no picture leaves now, and the window that draws the marks is gone
    const views = [...(this.shut ? [] : fresh), ...drawn], over = point && views.findLast((v) => toImage(point, v));
    for (const v of views) v.asked = true;
    this.making = true; // the pen marks are being drawn into the pictures
    const shots = await Promise.all(views.map(async (v) => {
      const p = v === over && toImage(point, v), { png, marks } = await this.ui.compose(v, p);
      const file = path.join(this.dir, `${v.id}-${Date.now()}.${kind(png)}`);
      await fs.writeFile(file, png);
      return { file, marks, view: v, pointer: marks ? null : p };
    })).finally(() => { this.making = false; });
    if (live() && !this.closed) { for (const s of shots) this.from.set(s.file, { target: s.view.target, marks: s.marks }); return shots; }
    await Promise.all(shots.map((s) => fs.rm(s.file))); // stopped while the pictures were being made
    return [];
  }

  // In memory only: it goes to the agent as it is.
  async #clip(live) {
    const data = live() && !this.shut && this.agent.video && await this.ui.clip();
    return data && live() && !this.shut && !this.closed ? data : null;
  }

  async #ask(said, item, { id: replyTo, ending, later, point, views, moved, shared }) {
    const focus = item && this.list.find((x) => x.id === item);
    moved = (moved || []).filter((m) => m.target && this.#under(m) === m.target);
    const turn = (this.turn = { item, ending, said }), { stops } = this, live = () => shared && this.sharing && this.stops === stops; // `shared`: words said while the screen was off never get a picture later
    this.#stage('think');
    const shots = await this.#images(point, live, views, moved), clip = shots.some((s) => s.view.target === this.targets[0]) && await this.#clip(live); // it shows the first of the screens: not when they marked another one only
    return this.#send({ said, focus, replyTo, turn, shots, clip, live, moved, later });
  }

  async #send({ said, focus, replyTo, turn, shots, clip, live, moved = [], later }) {
    let odd = false; // its list changed another entry than the one they spoke about, or named one twice: we cannot know what it meant
    const { ending } = turn, last = shots.at(-1), main = shots.findLast((s) => s.marks) || shots.find((s) => s.pointer) || last; // main: the one the words are about
    if (this.closed) return { interrupted: true };
    this.#stage('think');
    if (await this.agent.again?.()) this.first = true; // it had to begin anew, so it gets the rules and the list again
    if (this.closed || turn.cut) return { interrupted: true }; // they did not want to wait for that, or said more meanwhile
    const facts = (s) => ({ width: s.view.width, height: s.view.height, marks: s.marks, pointer: s.pointer }), many = new Set(shots.map((s) => s.view.target)).size > 1, changed = this.changed && live() && this.targets.map((t) => t.name); // not even a name while nothing is shared
    const image = last && { ...facts(last), marks: shots.some((s) => s.marks), clip: !!clip && this.targets[0].name, ...(many && { pics: shots.map((s) => ({ ...facts(s), name: s.view.target.name })) }) };
    if (main && live()) this.seen = main.view;
    const withdrawn = () => shots.length > 0 && (!live() || (this.shut && (!!clip || !shots.every((s) => this.views.includes(s.view))))); // after the end only what they had marked still goes
    let shown = '', spoken = null, now = '', told = 0, looks = 0, answered = false; const began = Date.now(); // of the message that is coming in: its list, what was read of it, and all of it so far
    // What only an earlier message of this answer had was taken back by a later one. What it said about the entries from before still counts.
    // `undo`: the answer did not come to its end, so its list does not count at all.
    const old0 = this.list; let before = old0, ours; const undo = () => { if (ours && this.list === ours && !this.closed) this.ui.list(this.list = old0); };
    // The words go out as soon as they are complete; the list behind them may still be on its way.
    const speak = (t) => { spoken = t; if (!answered) this.answers++; answered = true; if (t) this.#log('ai', t, focus?.id); this.ui.answer(replyTo, t, shots.map((s) => s.view.id)); };
    const show = (ui) => {
      shown = JSON.stringify(ui);
      if (ui.marks) this.ui.marks(last ? ui.marks.map((m) => { const v = placeOf((shots[m.pic - 1] || last).view); return { ...m, ...toScreen(m, v), on: String(v.display.id), of: v.target.windowId ?? v.target.displayId }; }) : []);
      if (ui.list) {
        const ids = ui.list.map((x) => x.id).filter(Boolean); odd ||= new Set(ids).size < ids.length || (!!focus && ids.length > 0 && (!ids.includes(focus.id) || ui.list.some((x) => x.id !== focus.id && !old0.some((o) => o.id === x.id && o.text === x.text && o.status === x.status))));
        const old = new Map(before.map((x) => [x.id, x.text]));
        const next = focus ? ui.list.filter((x) => x.id === focus.id).slice(0, 1) : ui.list, pic = !focus || image?.marks ? main?.file : null;
        this.list = ours = mergeList(this.list.filter((x) => old.has(x.id)), next).map((x) => (old.get(x.id) === x.text ? x : { ...x, shot: pic || x.shot }));
        this.ui.list(this.list);
      }
    };
    // It uses a tool. The words before that were a message of their own ("I'll look that up"), and the next one has its own words and list. Many of them one after the other would only be chatter.
    const look = () => {
      const { speech } = parseAnswer(now, image);
      if (spoken == null && speech && Date.now() - told > 8000) { told = Date.now(); this.#tell(speech, focus?.id); }
      if (ours && this.list === ours) before = ours;
      now = shown = ''; spoken = null;
      if (++looks > 2 && !turn.offered && !this.patient && !AT_ONCE.test(said) && !this.asking && Date.now() - began > LONG) { turn.offered = true; this.#tell(say(this.lang).later); }
    };
    const text = askPrompt({ said, lang: this.lang, first: this.first, image, video: !!this.agent.video, agent: this.kind, style: this.set, focus, ending: !!ending?.open, later, shows: changed, moved: moved.map((m) => framed(m, shots.map((s) => s.view), many)).filter(Boolean), list: this.list.map(({ id, text: t, status }) => ({ id, text: t, status })) });
    if (withdrawn()) return { again: true };
    const r = await this.agent.ask({ text, images: shots.map((s) => s.file), clip }, {
      cancelled: () => this.closed || withdrawn(),
      onApproval: (w) => this.#permit(w),
      onActivity: (a) => {
        if (a.type === 'tidy') { turn.tidy = true; this.#stage('tidy'); return void setTimeout(() => { if (turn.tidy && !this.closed && !this.wrap) this.#tell(say(this.lang).tidy(NAMES[this.kind])); }, 1500); } // often it is over at once
        if (turn.tidy) { turn.tidy = false; if (turn.cut) this.agent.interrupt(); } // now with everything they said meanwhile
        if (/reason|message/i.test(a.type)) return this.#stage('think');
        if (String(a.command || '').includes(this.dir)) return this.#stage('look');
        if (!a.over && !this.closed && !this.wrap && !turn.cut) look();
        this.#stage('search', a.what);
      },
      onText: (t) => {
        if (this.closed || turn.cut) return;
        this.#stage('answer');
        const a = parseAnswer(now = t, image);
        if (a.spoken && a.speech !== spoken) speak(a.speech);
        if (a.ui && !shown) show(a.ui);
      },
    }).catch((e) => { undo(); throw e; }).finally(() => { turn.tidy = false; }); // no word about it after an error
    if (r.interrupted) undo();
    if (r.interrupted && withdrawn() && !this.closed && !turn.cut) return { again: true }; // ask again without the picture
    // An interrupted question may not have reached the agent, so its rules and views go out again.
    if (r.interrupted || this.closed) return { interrupted: true };
    this.first = this.missed = false; if (changed) this.changed = false; this.views = this.views.filter((v) => !v.asked); // what they drew meanwhile belongs to the next question
    const a = parseAnswer(r.text, image);
    if (a.ui && shown !== JSON.stringify(a.ui)) show(a.ui); // an earlier message of the same answer may have had another list: the last one counts
    if (odd) this.missed = true;
    if (!a.ui?.list || a.ui.broken || odd) { this.look = true; if (this.wrap) this.lost = true; } // we cannot know what their words changed
    if (a.speech !== spoken) speak(a.speech);
    this.ui.count();
    // Their choice counts only as an answer to our own question, asked right before. What only the agent took for "start" opens the list: nothing starts without their own clear words or a click.
    const end = a.ui?.end;
    if (ending?.open && (end === 'work' || end === 'list')) { if (end === 'work' && doubts(said, this.lang)) this.endAfter = 'again'; else if (!this.inbox.length && !this.chosen) this.#end(false, ending); } else if (end && (!ending || ending.open)) this.endAfter = ending ? 'again' : true;
    return {};
  }

  async #approved(ids) {
    await this.running; // an unfinished question must not end up in the session that may edit
    const items = this.list.filter((x) => ids.includes(x.id) && x.status !== 'cancelled');
    return { items, images: !this.sharing || this.set.attach === false ? [] : [...new Set(items.map((x) => x.shot).filter((f) => this.#goes(f)))].slice(-3) };
  }
  // The user can press stop while the agent is still being made ready.
  stop() { this.stopped = true; return this.agent.interrupt(); }
  async work(ids, { model, effort }, cb) {
    const { items, images } = await this.#approved(ids);
    const r = await this.agent.work({ text: workPrompt({ items, lang: this.lang, pics: images.length, results: true, style: this.set }), images, model, effort }, { ...cb, onText: (t) => cb.onText?.(parseResult(t, items).text), cancelled: () => this.stopped });
    return { ...r, ...parseResult(r.text || '', items) };
  }
  // For the user's own window. An agent that can put the list there itself does; else the caller gets the text to paste.
  // `send`: puts the text into the window where the user has this session open (Orca).
  async handOver(ids, added, send) {
    const { items, images } = await this.#approved(ids);
    if (this.agent.handOver && !send) return this.agent.handOver({ text: workPrompt({ items, lang: this.lang, pics: images.length, style: this.set }), images }, { added, cancelled: () => this.stopped });
    const text = workPrompt({ items, lang: this.lang, pics: images.length, shots: images, style: this.set });
    if (!send) await this.agent.close(); // Orca may refuse: then they can still talk on
    if (this.stopped) return { text: '', interrupted: true };
    return send ? { text: '', handed: await send(text), files: images } : { text: '', handed: 'copied', files: images, paste: text };
  }

  // The user pressed "end": nothing new comes in, but the words they already said still reach the list. -> a promise, or null.
  wrapUp() {
    this.wrap = true; this.ending = this.chosen = null; this.endAfter = false; this.asking?.done(false);
    if (this.making) { this.lost = true; this.pause(); return null; } // the window that draws their marks is gone
    return this.#busy ? this.running : null;
  }
  pause() { this.closed = true; this.ending = this.chosen = null; this.endAfter = false; this.asking?.done(false); if (this.running) this.agent.interrupt(); }
  async resume() { await this.running; this.closed = this.wrap = this.lost = this.look = this.shut = false; this.inbox = []; this.views = []; }
  async close() { this.pause(); await this.agent.close();
    if (!this.keep?.length) return rm(this.dir);
    // Text pasted into another app names these pictures; everything else goes now.
    for (const n of await fs.readdir(this.dir).catch(() => [])) if (!this.keep.includes(path.join(this.dir, n))) await rm(path.join(this.dir, n));
  }
}

// The window may have moved since its picture was taken; a resized one no longer matches it.
function placeOf(view) {
  const at = capture.locate(view.target);
  return at && at.rect.width === view.rect.width && at.rect.height === view.rect.height ? { ...view, ...at } : view;
}

// Which of the shown things a pen stroke belongs to. `places`: [{ target, at: locate(target) }], `on`: the display, { x, y }: a place on it.
// shortcut: of two shown windows that overlap there the first one counts; ask Windows which lies on top when that turns out to matter.
function under(places, on, { x, y } = {}) {
  const there = places.filter(({ at }) => at && String(at.display.id) === on);
  const over = ({ at: { rect: r, display: { bounds: b } } }) => x + b.x >= r.x && y + b.y >= r.y && x + b.x < r.x + r.width && y + b.y < r.y + r.height;
  return (there.find((p) => p.target.windowId && over(p)) || there.find((p) => p.target.displayId) || there[0])?.target;
}

// A frame of the agent that the user moved: from its place on the display (`on`) into pixels of the newest picture that shows this place, cut to it. `many`: say which picture. Null: none shows it.
function framed({ n, x, y, w, h, on }, views, many) {
  const i = views.findLastIndex((v) => String(v.display.id) === on && toImage({ x: x + w / 2 + v.display.bounds.x, y: y + h / 2 + v.display.bounds.y }, v)), v = views[i];
  if (!v) return null;
  const kx = v.width / v.rect.width, ky = v.height / v.rect.height, X = (x + v.display.bounds.x - v.rect.x) * kx, Y = (y + v.display.bounds.y - v.rect.y) * ky;
  const left = Math.max(0, Math.round(X)), top = Math.max(0, Math.round(Y));
  return { n, x: left, y: top, w: Math.min(v.width, Math.round(X + w * kx)) - left, h: Math.min(v.height, Math.round(Y + h * ky)) - top, ...(many && { pic: i + 1 }) };
}

// Image pixels to coordinates inside the overlay, which covers the whole display.
function toScreen(m, v) {
  const kx = v.rect.width / v.width, ky = v.rect.height / v.height;
  return { x: v.rect.x - v.display.bounds.x + m.x * kx, y: v.rect.y - v.display.bounds.y + m.y * ky, w: m.w * kx, h: m.h * ky };
}

// The other way round, for the mouse. Null: it was not over what we show.
function toImage(p, v) {
  const x = Math.round((p.x - v.rect.x) * v.width / v.rect.width), y = Math.round((p.y - v.rect.y) * v.height / v.rect.height);
  return x >= 0 && y >= 0 && x < v.width && y < v.height ? { x, y } : null;
}

module.exports = { Feedback, toScreen, toImage, under, framed };
