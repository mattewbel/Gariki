// A minute of practice before the first talk, on a pretend screen with the toolbar of a talk: the button that is next glows, every button says what it is for. No AI and no voice service takes part.
let stopTry = () => {}; // whatever still listens; called whenever another page opens
const TRY_BAR = [['mouse', 'pointer', 'pointer'], ['draw', 'pencil', 'pen'], ['undo', 'arrow-back-up', 'undo'], ['clear', 'eraser', 'clear'], null, ['mic', 'microphone', 'mic'], ['share', 'screen-share', 'share'], ['screens', 'monitor', 'screens'], null, ['capt', 'subtitles', 'caps'], ['lists', 'list', 'list'], ['more', 'dots', 'menu'], ['end', '', 'end'], ['fold', 'minus', 'foldBar']];
function openTry(done, last) {
  stopTry(); show('try');
  const [stage, order, trail, box, say, text, bar, cap, panel, menu] = ['#stage', '#shopOrder', '#stage polyline', '#tryMark', '#tryDo', '#tryText', '#tryBar', '#tryCap', '#tryPanel', '#tryMenu'].map($), k = keyLabel(S.hold), voice = S.me === 'voice';
  const steps = ['draw', 'circle', 'mouse', voice ? 'mic' : 'say', 'lists', ...(S.ai === 'voice' ? ['capt'] : []), 'share', 'more', 'clear', 'end', 'approve', 'done']; // without sound the captions always stay
  let step, pts = null, twice = false; // twice: it was switched off and waits to be switched on again
  const [cafe, one, two, , , open, kinds, about1, about2, price1, price2, total, sum] = L.tryShop;
  $('#shop').replaceChildren(el('header', {}, el('h3', { textContent: cafe }), el('small', { textContent: open })), el('nav', {}, ...kinds.map((x) => el('span', { textContent: x }))),
    ...[[one, about1, price1], [two, about2, price2]].map(([name, about, price]) => el('p', {}, el('i'), el('span', {}, el('b', { textContent: name }), el('small', { textContent: about })), el('span', { className: 'many', textContent: '1' }), el('b', { textContent: price }))),
    el('footer', {}, total, el('b', { textContent: sum })));
  $('#shopCart').textContent = L.tryShop[4]; order.textContent = L.tryShop[3]; order.className = ''; trail.setAttribute('points', ''); trail.style.stroke = penOf(S.penColor); stage.className = '';
  box.hidden = cap.hidden = panel.hidden = menu.hidden = true;
  $('#tryCap span').textContent = L.tryAnswer; panel.replaceChildren(el('b', { textContent: L.list }), el('p', {}, el('b', {}, icon('check'), L.agreed), L.tryItem));
  menu.replaceChildren(el('span', {}, icon('keyboard'), L.type), el('span', {}, icon('volume'), L.soundOff));
  const names = Object.fromEntries(TRY_BAR.filter(Boolean).map(([id, , name]) => [id, L[name]]));
  const buttons = Object.fromEntries(TRY_BAR.filter(Boolean).map(([id, pic]) => [id, el('button', { type: 'button', className: id, title: names[id], ariaLabel: names[id], onclick: () => press(id) }, pic ? icon(pic) : names[id], ['mic', 'share'].includes(id) ? el('span') : null)]));
  bar.replaceChildren(...TRY_BAR.map((b) => (b ? buttons[b[0]] : el('hr'))));
  const light = (id, on, words) => { buttons[id].classList.toggle('off', !on); buttons[id].firstChild.style.setProperty('--i', `url(assets/${TRY_BAR.find((b) => b?.[0] === id)[1]}${on ? '' : '-off'}.svg)`); if (words) buttons[id].lastChild.textContent = words; };
  light('mic', false, L.micOff); light('share', true, L.sharingOn);

  const tell = (id) => text.replaceChildren(el('b', { textContent: names[id] }), L.tryBar[id]);
  const at = (name, words, ...kids) => {
    step = name; twice = false; const n = steps.indexOf(name === 'say' && voice ? 'mic' : name);
    for (const [id, b] of Object.entries(buttons)) b.classList.toggle('next', id === name);
    if (buttons[name]) { tell(name); kids = [el('small', { textContent: L.tryPress })]; setTimeout(() => buttons[name].focus()); } else text.textContent = words;
    say.replaceChildren(...kids); $('#trySteps').replaceChildren(...steps.slice(0, -1).map((_, i) => el('i', { className: i <= n ? 'on' : '' })));
    stage.classList.toggle('draw', name === 'circle');
  };
  const main = (label, onclick) => { const b = el('button', { className: 'main', textContent: label, onclick }); setTimeout(() => b.focus()); return b; };
  // Switched off with the first press and on again with the second.
  const flip = (next, off, on) => { if (twice) { on(); at(next); } else { twice = true; off(); say.replaceChildren(el('small', { textContent: L.tryAgain })); } };
  const does = {
    draw: () => { buttons.draw.classList.add('on'); at('circle', L.tryDraw(k)); },
    mouse: () => { buttons.draw.classList.remove('on'); buttons.mouse.classList.add('on'); if (voice) at('mic'); else write(); },
    mic: () => { light('mic', true, L.micOn); listen(); },
    lists: () => { panel.hidden = false; at(S.ai === 'voice' ? 'capt' : 'share'); },
    capt: () => flip('share', () => { cap.hidden = true; light('capt', false); }, () => { cap.hidden = false; light('capt', true); }),
    share: () => flip('more', () => { stage.classList.add('blind'); light('share', false, L.sharingOff); }, () => { stage.classList.remove('blind'); light('share', true, L.sharingOn); }),
    more: () => { menu.hidden = false; at('clear'); },
    clear: () => { menu.hidden = true; trail.setAttribute('points', ''); box.hidden = true; at('end'); },
    end: () => { if (voice) light('mic', false, L.micOff); cap.hidden = panel.hidden = true; at('approve', L.tryList, el('b', { className: 'gap' }, icon('check'), L.tryItem), main(L.approveN(1), () => { order.className = 'blue'; at('done', L.tryDone, el('span', { className: 'gap' }), main(last, done)); })); },
  };
  const press = (id) => { if (id === step) does[id](); else if (buttons[step]) tell(id); };
  const answered = () => { stopTry(); box.hidden = cap.hidden = false; at('lists'); };
  // Without a microphone they write it, as in a talk by chat.
  const write = (why = '') => {
    stopTry(); if (voice) light('mic', false, L.micOff);
    const i = el('input', { type: 'text', placeholder: L.typeHere, ariaLabel: L.typeHere }), f = el('form', {}, i, el('button', { textContent: L.send }));
    f.onsubmit = (e) => { e.preventDefault(); if (i.value.trim()) answered(); };
    at('say', [why, L.tryType].filter(Boolean).join(' '), f); i.focus();
  };
  // Only how loud it is counts: nothing is written down, kept or sent.
  const listen = async () => {
    const bars = el('span', { className: 'bars' }, el('i'), el('i'), el('i'), el('i')); let off = () => {}, mic, loud = 0, still = 0, open = true;
    at('say', L.trySay, bars, el('span', { className: 'gap' }));
    const end = setTimeout(write, 20000); // no word so far: wrong microphone, or a place where one cannot talk
    stopTry = () => { open = false; clearTimeout(end); off(); mic?.getTracks().forEach((t) => t.stop()); stopTry = () => {}; };
    try {
      mic = await openMic(); if (!open) return mic.getTracks().forEach((t) => t.stop());
      off = meter(new AudioContext(), mic, (v) => { drawBars(bars.children, v); if (!open) return; if (v > 0.35) { loud++; still = 0; } else still++; if (loud >= 5 && still >= 11) answered(); }); // half a second of voice, then a second of silence
    } catch { if (open) write(L.noMic); }
  };
  const spot = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.x, e.clientY - r.y]; };
  stage.onpointerdown = (e) => { if (step !== 'circle' || e.button || bar.contains(e.target)) return; stage.setPointerCapture(e.pointerId); pts = [spot(e)]; };
  stage.onpointermove = (e) => { if (pts) { for (const c of e.getCoalescedEvents?.() || [e]) pts.push(spot(c)); trail.setAttribute('points', pts.join(' ')); } };
  stage.onpointercancel = () => { pts = null; };
  stage.onpointerup = () => {
    if (!pts) return;
    const s = stage.getBoundingClientRect(), r = order.getBoundingClientRect(), [x, y] = [r.x - s.x, r.y - s.y], xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), few = Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys) < 12; pts = null; // only a click
    // Around it, through it or under it: all of them mean the button.
    const hit = Math.min(...xs) < x + r.width && Math.max(...xs) > x && Math.min(...ys) < y + r.height + 12 && Math.max(...ys) > y;
    if (few || !hit) { trail.setAttribute('points', ''); text.textContent = few ? L.tryDraw(k) : L.tryNear; return; }
    at('mouse');
  };
  $('#trySkip').onclick = done;
  at('draw');
}
