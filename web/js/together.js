// Together tab, in two views (the one picked is remembered in this browser):
//   Summary   games, win rate and time played together, win and loss streaks, how much of your team's kills and damage
//             the two of you account for, and milestones
//   Pairings  who carried (whose game score was higher), your best and cursed champion pairs, and your most played ones

const TOGETHER_VIEWS = [['summary','Summary'], ['pairings','Pairings']];
let togetherView = store.get('duo_together_view') || 'summary';
if(!TOGETHER_VIEWS.some(v=>v[0]===togetherView)) togetherView = 'summary';

// The games you played together as {x: player 1's row, y: player 2's}, oldest first. Remakes are left out.
function sharedGames(p1, p2){
  const theirs = Object.fromEntries(p2.games.map(x=>[x.matchId, x]));
  return p1.games.filter(x=>!x.remake && theirs[x.matchId]).map(x=>({x, y:theirs[x.matchId]})).sort((a,b)=>a.x.start-b.x.start);
}
const dayText = ts => new Date(ts).toLocaleDateString(undefined, {month:'short', day:'numeric', year:'numeric'});

// Win and loss streaks, oldest game first. Remakes are skipped (they neither keep nor break a streak).
function streaks(games){
  const g = games.filter(x=>!x.remake).sort((a,b)=>a.start-b.start);
  let run = 0, from = null, bestW = {n:0}, bestL = {n:0};
  g.forEach((x,i)=>{
    if(i && x.win === g[i-1].win) run++; else { run = 1; from = x.start; }
    const best = x.win ? bestW : bestL;
    if(run > best.n) Object.assign(best, {n:run, from, to:x.start});
  });
  return {current: g.length ? {n:run, win:g[g.length-1].win} : null, bestW, bestL};
}
function streakTiles(games){
  const s = streaks(games);
  if(!s.current) return '';
  const when = b => b.n ? (b.n > 1 ? `${fmtDate(b.from)} – ${fmtDate(b.to)}` : fmtDate(b.from)) : '';
  const tile = (n, cls, lbl, tip) => `<div title="${esc(tip)}"><div class="n ${cls}">${n}</div><div class="lbl">${lbl}</div></div>`;
  return `<h2 style="margin-top:20px">Streaks</h2><div class="big">
    ${tile(`${s.current.n}${s.current.win?'W':'L'}`, s.current.win?'w':'lo', `current ${s.current.win?'win':'loss'} streak`, '')}
    ${tile(s.bestW.n, 'w', 'longest win streak', when(s.bestW))}
    ${tile(s.bestL.n, 'lo', 'longest loss streak', when(s.bestL))}
  </div>`;
}

// Your share of your team's kills and damage (the two of you against the rest of your team), over every game together.
// The team's totals come from each row's kill participation and damage share (whichever of you has one: a player
// with no kills or assists has a kp of 0).
function duoShare(p1, p2, theirs){
  const t = {k1:0, k2:0, k:0, d1:0, d2:0, d:0};
  p1.games.filter(x=>!x.remake).forEach(x=>{ const y = theirs[x.matchId]; if(!y) return;
    const kills = [x,y].find(r=>r.kp), dmg = [x,y].find(r=>r.dmgShare);
    if(kills){ t.k1 += x.kills; t.k2 += y.kills; t.k += Math.round((kills.kills+kills.assists)/kills.kp); }
    if(dmg){ t.d1 += x.damage; t.d2 += y.damage; t.d += dmg.damage/dmg.dmgShare; }
  });
  const row = (label, a, b, total) => {
    if(!total) return '';
    const us = (a+b)/total;
    return `<div class="sharerow"><div class="m">${label}</div>
      <div class="bar share"><i class="us" style="width:${us*100}%"></i><i class="rest" style="width:${(1-us)*100}%"></i></div>
      <div class="v">${pct(us)}</div>
      <div class="split"><span class="us">You two ${pct(us)}</span> · <span>Rest of the team ${pct(1-us)}</span></div></div>`;
  };
  const rows = row('Kills', t.k1, t.k2, t.k) + row('Damage', t.d1, t.d2, t.d);
  return rows ? `<h2 style="margin-top:20px">Your share of the team</h2>${rows}
    <div class="note">The two of you against the other three on your team: kills and damage to champions, across every game together. An even split between five would be 40%.</div>` : '';
}

// Milestones: the first game together, the biggest games / hours / wins mark reached (and how far to the next), and
// the first pentakill either of you got in a game together. Click the pentakill to open that game.
const MILESTONES = [['games', 'games', [10, 50, 100, 250, 500, 1000, 2500]],
                    ['hours', 'hours', [10, 25, 50, 100, 250, 500, 1000]],
                    ['wins', 'wins', [10, 25, 50, 100, 250, 500, 1000]]];
function milestones(shared){
  if(!shared.length) return null;
  const reached = {}, totals = {games:0, hours:0, wins:0};
  let penta = null;
  shared.forEach(({x, y})=>{
    totals.games++; totals.hours += (x.duration||0)/3600; if(x.win) totals.wins++;
    MILESTONES.forEach(([k,,marks])=>marks.forEach(m=>{ if(totals[k] >= m && !reached[k+m]) reached[k+m] = x.start; }));
    if(!penta && (x.pentas || y.pentas)) penta = {game:x, who: x.pentas ? 0 : 1, champ: x.pentas ? x.champion : y.champion};
  });
  const tracks = MILESTONES.map(([k, unit, marks])=>{
    const done = marks.filter(m=>reached[k+m]), next = marks.find(m=>!reached[k+m]);
    return {unit, last: done[done.length-1] || null, at: reached[k+done[done.length-1]],
            next, toGo: next ? Math.ceil(next - totals[k]) : 0};
  });
  return {first: shared[0].x.start, tracks, penta};
}
function milestoneTiles(p1, p2, shared){
  const m = milestones(shared);
  if(!m) return '';
  const tile = (n, lbl, sub, attrs='') => `<div class="ms" ${attrs}><div class="n">${n}</div><div class="lbl">${lbl}</div><div class="sub">${sub}</div></div>`;
  const names = [shortName(p1.riotId), shortName(p2.riotId)];
  return `<h2 style="margin-top:20px">Milestones</h2><div class="mss">
    ${tile(dayText(m.first), 'first game together', '')}
    ${m.tracks.map(t=>tile(t.last ? t.last.toLocaleString() : '–', t.unit,
        [t.last ? `reached ${dayText(t.at)}` : '', t.next ? `${t.toGo.toLocaleString()} to go to ${t.next.toLocaleString()}` : ''].filter(Boolean).join(' · '))).join('')}
    ${m.penta ? tile(`${icon(m.penta.champ)}`, 'first pentakill together',
        `<span style="color:${COLORS[m.penta.who]}">${esc(names[m.penta.who])}</span> on ${esc(m.penta.champ)} · ${dayText(m.penta.game.start)}`,
        `data-match="${esc(m.penta.game.matchId)}" role="button" tabindex="0" title="Open this game"`)
      : tile('–', 'first pentakill together', 'not yet')}
  </div>`;
}

// Who carried: in each game together, whose game score (as on Best games) was higher, and how often you won those games.
function whoCarried(shared){
  const c = [{n:0, w:0, s:0}, {n:0, w:0, s:0}], ties = {n:0, w:0};
  shared.forEach(({x, y})=>{
    const a = perfScore(x), b = perfScore(y);
    c[0].s += a; c[1].s += b;
    const top = a > b ? c[0] : b > a ? c[1] : ties;
    top.n++; if(x.win) top.w++;
  });
  return {players: c.map(p=>({...p, avg: shared.length ? p.s/shared.length : 0})), ties};
}
function carryPanel(p1, p2, shared){
  if(!shared.length) return '';
  const {players, ties} = whoCarried(shared), total = shared.length;
  const names = [shortName(p1.riotId), shortName(p2.riotId)];
  const side = (p, i) => `<div class="carry" style="--c:${COLORS[i]}"><div class="who">${esc(names[i])}</div>
      <div class="n">${p.n}</div><div class="lbl">game${p.n===1?'':'s'} with the higher score (${pct(p.n/total)})</div>
      <div class="lbl">won <b class="${p.n && p.w/p.n>=.5?'w':'lo'}">${p.n ? pct(p.w/p.n) : '–'}</b> of them · average score ${f0(p.avg)}</div></div>`;
  return `<h2 style="margin-top:0">Who carried</h2>
    <div class="bar carrybar"><i style="width:${players[0].n/total*100}%;background:var(--p1)"></i><i style="width:${ties.n/total*100}%;background:var(--line)"></i><i style="width:${players[1].n/total*100}%;background:var(--p2)"></i></div>
    <div class="carries">${side(players[0], 0)}${side(players[1], 1)}</div>
    <div class="note">Whose game score was higher in each game together${ties.n ? `, with ${ties.n} tie${ties.n===1?'':'s'}` : ''}. The score is the one on Best games.</div>`;
}

// Champion pairs: {a, b, n, w} for each pair of champions you played together.
function champPairs(shared){
  const pairs = {};
  shared.forEach(({x, y})=>{ const k = x.champion+'|'+y.champion;
    (pairs[k] = pairs[k] || {a:x.champion, b:y.champion, n:0, w:0}); pairs[k].n++; if(x.win) pairs[k].w++; });
  return Object.values(pairs);
}
// Best and cursed pairs: among pairs with at least PAIR_MIN games, up to 5 that win half their games or more (best
// first) and up to 5 that win less than half (worst first).
const PAIR_MIN = 3;
function bestAndCursed(pairs){
  const ok = pairs.filter(x=>x.n >= PAIR_MIN), wr = x => x.w/x.n, name = x => x.a+x.b;
  return {best: ok.filter(x=>wr(x) >= .5).sort((a,b)=>wr(b)-wr(a) || b.n-a.n || name(a).localeCompare(name(b))).slice(0,5),
          cursed: ok.filter(x=>wr(x) < .5).sort((a,b)=>wr(a)-wr(b) || b.n-a.n || name(a).localeCompare(name(b))).slice(0,5)};
}
function pairTable(p1, p2, rows){
  return `<table><tr><th style="color:var(--p1)">${esc(shortName(p1.riotId))}</th><th style="color:var(--p2)">${esc(shortName(p2.riotId))}</th>
      <th class="num">Games</th><th class="num">Win rate</th></tr>
      ${rows.map(x=>`<tr><td>${icon(x.a)}${esc(x.a)}</td><td>${icon(x.b)}${esc(x.b)}</td><td class="num">${x.n}</td>
        <td class="num ${x.w/x.n>=.5?'w':'lo'}">${pct(x.w/x.n)}</td></tr>`).join('')}</table>`;
}
function pairingsView(p1, p2, shared){
  const pairs = champPairs(shared);
  const top = [...pairs].sort((a,b)=>b.n-a.n || b.w/b.n-a.w/a.n).slice(0,8);
  const {best, cursed} = bestAndCursed(pairs);
  return `${carryPanel(p1, p2, shared)}
    ${best.length || cursed.length ? `<div class="pairgrid">
      <div><h2 style="margin-top:20px">Best duos</h2>${best.length ? pairTable(p1, p2, best) : '<div class="empty">No pair wins half its games yet.</div>'}</div>
      <div><h2 style="margin-top:20px">Cursed duos</h2>${cursed.length ? pairTable(p1, p2, cursed) : '<div class="empty">No pair loses more than it wins. Nice.</div>'}</div>
    </div><div class="note">By win rate, counting pairs you've played together ${PAIR_MIN} or more times: best win half their games or more, cursed win less.</div>`
    : `<div class="note" style="margin-top:20px">Best and cursed duos show once you've played a pair of champions together ${PAIR_MIN} times.</div>`}
    ${top.length ? `<h2 style="margin-top:20px">Most played pairings</h2>${pairTable(p1, p2, top)}` : ''}`;
}

function togetherTab(p1, p2){
  const d = agg(p1.games);
  if(!d) return '<div class="panel empty">No games together yet. Play a game with League open, or try a different queue filter.</div>';
  const theirs = Object.fromEntries(p2.games.map(x=>[x.matchId, x]));
  const shared = sharedGames(p1, p2);
  const summary = `<div class="big">
      <div><div class="n">${d.n}</div><div class="lbl">games together</div></div>
      <div><div class="n ${d.wr>=.5?'w':'lo'}">${pct(d.wr)}</div><div class="lbl">win rate (${d.wins}W ${d.losses}L)</div></div>
      <div><div class="n">${fmtTime(p1.games.reduce((t,g)=>t+(g.duration||0),0))}</div><div class="lbl">played together</div></div>
    </div>
    ${streakTiles(p1.games)}
    ${duoShare(p1, p2, theirs)}
    ${milestoneTiles(p1, p2, shared)}`;
  const views = {summary, pairings: pairingsView(p1, p2, shared)};
  return `<div class="srtools"><div class="seg">${TOGETHER_VIEWS.map(([k,l])=>
      `<button data-togview="${k}" class="${togetherView===k?'on':''}">${l}</button>`).join('')}</div></div>
    ${TOGETHER_VIEWS.map(([k])=>`<div class="panel ${togetherView===k?'':'hidden'}" data-togpane="${k}">${views[k]}</div>`).join('')}`;
}
onClick('[data-togview]', el=>{
  togetherView = el.dataset.togview; store.set('duo_together_view', togetherView);
  document.querySelectorAll('[data-togview]').forEach(b=>b.classList.toggle('on', b === el));
  document.querySelectorAll('[data-togpane]').forEach(p=>p.classList.toggle('hidden', p.dataset.togpane !== togetherView));
});
