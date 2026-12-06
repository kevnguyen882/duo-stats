// The Together tab's numbers (together.js). Runs inside the page's scope: see run.js.

// one game together: player 1's row and player 2's; pass what a test needs
let nextId = 0;
const row = over => ({matchId: 'g', champion: 'Annie', win: true, remake: false, withDuo: true, start: 0, duration: 1200,
  kills: 5, deaths: 5, assists: 5, kp: 0.5, dmgShare: 0.2, damage: 20000, gold: 12000, pentas: 0, quadras: 0, triples: 0,
  cs: 30, ...over});
function pair(x = {}, y = {}){
  const id = 'g' + (nextId++), start = nextId * 3600e3, win = x.win ?? true;
  return [row({matchId: id, start, win, ...x}), row({matchId: id, start, win, ...y})];
}
function players(games){
  return [{riotId: 'steph#1', games: games.map(g=>g[0]).reverse()}, {riotId: 'kevin#1', games: games.map(g=>g[1]).reverse()}];
}

test('shared games: oldest first, without remakes or games only one of you played', () => {
  const g = [pair({champion: 'Ahri'}), pair({remake: true}), pair({champion: 'Lux'})];
  const [p1, p2] = players(g);
  p1.games.push(row({matchId: 'solo'}));
  assert.deepStrictEqual(sharedGames(p1, p2).map(s=>s.x.champion), ['Ahri', 'Lux']);
});

test('who carried: higher game score, ties, and win rate in those games', () => {
  const big = {kills: 20, damage: 60000, dmgShare: 0.4};
  const shared = sharedGames(...players([pair(big, {}), pair(big, {}, ), pair({win: false, ...big}, {}), pair({}, big), pair({}, {})]));
  const c = whoCarried(shared);
  assert.strictEqual(c.players[0].n, 3); assert.strictEqual(c.players[0].w, 2);
  assert.strictEqual(c.players[1].n, 1); assert.strictEqual(c.players[1].w, 1);
  assert.strictEqual(c.ties.n, 1);
});

test('best and cursed duos: only pairs with 3+ games, best winning half or more, cursed less', () => {
  const p = (a, n, w) => ({a, b: 'Lux', n, w});
  const r = bestAndCursed([p('Ahri', 3, 3), p('Annie', 4, 1), p('Brand', 2, 2), p('Zed', 5, 3), p('Lux', 4, 2), p('Jinx', 3, 1)]);
  assert.deepStrictEqual(r.best.map(x=>x.a), ['Ahri', 'Zed', 'Lux']);
  assert.deepStrictEqual(r.cursed.map(x=>x.a), ['Annie', 'Jinx']);
  assert.deepStrictEqual(bestAndCursed([p('Ahri', 3, 3)]), {best: [p('Ahri', 3, 3)], cursed: []});
});

test('milestones: marks reached with the game that reached them, the next one, and the first pentakill', () => {
  const g = [];
  for(let i = 0; i < 12; i++) g.push(pair({win: i % 2 === 0, duration: 3600}, i === 7 ? {pentas: 1, champion: 'Jinx'} : {}));
  const shared = sharedGames(...players(g));
  const m = milestones(shared);
  const games = m.tracks.find(t=>t.unit === 'games'), hours = m.tracks.find(t=>t.unit === 'hours'), wins = m.tracks.find(t=>t.unit === 'wins');
  assert.strictEqual(m.first, shared[0].x.start);
  assert.deepStrictEqual([games.last, games.at, games.next, games.toGo], [10, shared[9].x.start, 50, 38]);
  assert.deepStrictEqual([hours.last, hours.next, hours.toGo], [10, 25, 13]);
  assert.deepStrictEqual([wins.last, wins.next, wins.toGo], [null, 10, 4]);
  assert.deepStrictEqual([m.penta.who, m.penta.champ, m.penta.game.matchId], [1, 'Jinx', shared[7].x.matchId]);
  assert.strictEqual(milestones([]), null);
});
