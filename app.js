'use strict';
/* Quem cai? — Brasileirão 2026 ao vivo. Dados: API pública da ESPN. */

const API = 'https://site.api.espn.com/apis';
const STANDINGS_URL = `${API}/v2/sports/soccer/bra.1/standings`;
const SCOREBOARD_URL = `${API}/site/v2/sports/soccer/bra.1/scoreboard`;
const REFRESH_MS = 30000;   // busca na ESPN
const RECALC_MS = 5000;     // recalcula a chance com o relógio andando
const TZ = 'America/Sao_Paulo';

const ID = { COR: '874', MIR: '9169', BOT: '6086', INT: '1936', GRE: '6273', REM: '4936', CHA: '9318' };
const FIGHT = [ID.INT, ID.GRE, ID.BOT, ID.MIR, ID.COR];   // 5 times na briga
const RELEGATED = [ID.REM, ID.CHA];                       // já rebaixados
const SPOTS = 2;                                          // vagas restantes na Série B

// UFMG (Probabilidades no Futebol), antes da rodada
const UFMG = { [ID.INT]: 88.8, [ID.GRE]: 65.4, [ID.BOT]: 35.2, [ID.MIR]: 10.5, [ID.COR]: 0.032 };

// Cartões antes da rodada (Lance!, 1/12/2026) — critérios 5 e 6
const CARDS_BASE = { [ID.GRE]: { r: 10, y: 96 }, [ID.MIR]: { r: 10, y: 95 } };
// Confronto direto do 1º turno: Mirassol 2 × 1 Grêmio
const H2H_FIRST = { [ID.GRE]: { pts: 0, sg: -1 }, [ID.MIR]: { pts: 3, sg: 1 } };

const NAMES = {
  819: 'Flamengo', 2029: 'Palmeiras', 2022: 'Cruzeiro', 3445: 'Fluminense', 3458: 'Athletico', 9967: 'Bahia',
  2674: 'Santos', 7632: 'Atlético-MG', 6079: 'Bragantino', 3454: 'Vasco', 2026: 'São Paulo', 3456: 'Coritiba',
  3457: 'Vitória', 874: 'Corinthians', 9169: 'Mirassol', 6086: 'Botafogo', 1936: 'Internacional', 6273: 'Grêmio',
  4936: 'Remo', 9318: 'Chapecoense'
};
const SHORT = { 1936: 'Inter', 9318: 'Chape' };
const crest = id => `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`;
const nm = id => NAMES[id] || id;
const sn = id => SHORT[id] || nm(id);

// Textos exatos de "O que cada time precisa" (resultado final de cada jogo)
const SCEN = {
  [ID.COR]: [
    ['salvo', 'Salvo', 'Salvo com qualquer placar: chega a 47 pontos.'],
    ['salvo', 'Salvo', 'Salvo com qualquer placar: com 45 pontos, Inter e Grêmio (no máximo 44) não alcançam.'],
    ['depende', 'Quase salvo', 'Perdendo por X gols, só cai se acontecerem as três coisas: Botafogo vence, Mirassol não perde e Inter vence por 8 − X gols ou mais (com 7 − X, decide em gols pró). Ex.: perde por 1 → Inter precisaria de 7 gols de diferença.']
  ],
  [ID.MIR]: [
    ['salvo', 'Salvo', 'Salvo com qualquer placar: chega a 47 pontos.'],
    ['salvo', 'Salvo', 'Salvo com qualquer placar: com 45 pontos, fica à frente de Inter e Grêmio (no máximo 44 e 42).'],
    ['depende', 'Depende', 'Por 1 gol: salvo se Botafogo e Inter não vencerem; se só um vencer, empate total com o Grêmio e decide nos cartões; se os dois vencerem, cai. Por 2 a 4 gols: salvo só se Botafogo e Inter não vencerem. Por 5: empate do Botafogo leva a gols pró. Por 6+: empate do Botafogo também derruba.']
  ],
  [ID.BOT]: [
    ['salvo', 'Salvo', 'Salvo com qualquer placar: chega a 46 pontos.'],
    ['depende', 'Depende', 'Cai se o Inter vencer (qualquer placar) ou se o Grêmio vencer por 1 a 4 gols. Salvo se nenhum dos dois vencer. Se só o Grêmio vencer: por 5 gols, decide em gols pró com o Mirassol; por 6+, o Botafogo fica.'],
    ['depende', 'Depende', 'Salvo só se Inter e Grêmio não vencerem. Qualquer vitória de um dos dois, por qualquer placar, rebaixa o Botafogo.']
  ],
  [ID.INT]: [
    ['depende', 'Depende', 'Vencendo por N gols: salvo se o Botafogo não vencer. Se o Botafogo vencer, precisa que o Grêmio vença por até N + 1 gols (por N + 2, decide em gols pró). Se o Grêmio não vencer, só escapa se o Corinthians perder por 8 − N gols ou mais.'],
    ['cai', 'Cai', 'Cai com qualquer placar: com 42 pontos, não alcança Botafogo, Mirassol nem Corinthians.'],
    ['cai', 'Cai', 'Cai com qualquer placar: fica com 41 pontos.']
  ],
  [ID.GRE]: [
    ['depende', 'Depende', 'Vencendo por N gols: salvo se Botafogo e Inter não vencerem. Se só um deles vencer: por 1 gol, decide nos cartões com o Mirassol; por 2+, salvo. Se os dois vencerem (Inter por M gols): precisa de N ≥ M + 3 (com N = M + 2, decide em gols pró).'],
    ['cai', 'Cai', 'Cai com qualquer placar: com 42 pontos, fica abaixo de Botafogo, Mirassol e Corinthians.'],
    ['cai', 'Cai', 'Cai com qualquer placar: fica com 41 pontos.']
  ]
};
const SCEN_ORDER = [ID.COR, ID.MIR, ID.BOT, ID.INT, ID.GRE];
const RESULT_LABEL = ['Se vencer', 'Se empatar', 'Se perder'];

let base = null;     // classificação oficial (id -> stats)
let games = [];      // jogos da rodada
let lastFetch = 0;
let fetchError = false;
let sorteio = new Set(); // times empatados em tudo na tabela ao vivo

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtSg = n => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
const fmtTime = d => d.toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
function fmtPct(p, exact) {
  if (p <= 0) return exact ? '0%' : '≈0%';
  if (p >= 100) return exact ? '100%' : '≈100%';
  if (p < 0.1) return p < 0.01 ? '<0,01%' : p.toFixed(2).replace('.', ',') + '%';
  if (p > 99.9) return '>99,9%';
  return p.toFixed(1).replace('.', ',') + '%';
}
const level = p => p >= 50 ? 'alta' : p >= 10 ? 'media' : 'baixa';

/* ---------- busca ---------- */
async function getJSON(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

async function load() {
  try {
    const [st, sb] = await Promise.all([getJSON(STANDINGS_URL), getJSON(SCOREBOARD_URL)]);
    base = parseStandings(st);
    games = parseScoreboard(sb);
    lastFetch = Date.now();
    fetchError = false;
  } catch (e) {
    console.error(e);
    fetchError = true;
  }
  render();
}

function parseStandings(st) {
  const entries = st.children ? st.children[0].standings.entries : st.standings.entries;
  const out = {};
  for (const e of entries) {
    const s = {};
    for (const x of e.stats) s[x.name] = x.value;
    const id = String(e.team.id);
    out[id] = {
      id, gp: s.gamesPlayed, w: s.wins, d: s.ties, l: s.losses,
      gf: s.pointsFor, ga: s.pointsAgainst, pts: s.points, rank: s.rank
    };
  }
  return out;
}

function parseScoreboard(sb) {
  return (sb.events || []).map(ev => {
    const c = ev.competitions[0];
    const home = c.competitors.find(x => x.homeAway === 'home');
    const away = c.competitors.find(x => x.homeAway === 'away');
    const cards = {};
    for (const d of c.details || []) {
      const t = d.team && String(d.team.id);
      if (!t) continue;
      cards[t] = cards[t] || { y: 0, r: 0 };
      if (d.yellowCard) cards[t].y++;
      if (d.redCard) cards[t].r++;
    }
    const st = c.status || ev.status;
    return {
      id: ev.id, date: new Date(ev.date),
      home: String(home.team.id), away: String(away.team.id),
      hs: +home.score || 0, as: +away.score || 0,
      state: st.type.state, name: st.type.name, clock: st.clock || 0,
      display: st.displayClock, detail: st.type.shortDetail, cards
    };
  });
}

const gameOf = id => games.find(g => g.home === id || g.away === id);
const started = g => g && (g.state === 'in' || g.state === 'post');
const isDecisive = g => FIGHT.includes(g.home) || FIGHT.includes(g.away);
const anyLive = () => games.some(g => isDecisive(g) && g.state === 'in');
const allDone = () => games.filter(isDecisive).length > 0 && games.filter(isDecisive).every(g => g.state === 'post');
const noneStarted = () => games.filter(isDecisive).every(g => g.state === 'pre');

// placar do ponto de vista do time: [gols pró, gols contra]
function scoreFor(id, g, hs = g.hs, as = g.as) { return g.home === id ? [hs, as] : [as, hs]; }

/* ---------- tabela e desempate ---------- */
function applyResult(t, gf, ga) {
  t.gp++; t.gf += gf; t.ga += ga;
  if (gf > ga) { t.w++; t.pts += 3; } else if (gf === ga) { t.d++; t.pts += 1; } else { t.l++; }
}

function cardsOf(id) {
  const b = CARDS_BASE[id]; if (!b) return null;
  const g = gameOf(id); const c = (g && g.cards[id]) || { y: 0, r: 0 };
  return { r: b.r + c.r, y: b.y + c.y };
}

// Compara dois times (negativo = a fica à frente). gm = placar Grêmio × Mirassol usado no confronto direto.
function compare(a, b, gm, tiebreakRandom) {
  if (b.pts !== a.pts) return b.pts - a.pts;
  if (b.w !== a.w) return b.w - a.w;
  const sa = a.gf - a.ga, sb = b.gf - b.ga;
  if (sb !== sa) return sb - sa;
  if (b.gf !== a.gf) return b.gf - a.gf;
  const pair = [a.id, b.id].sort().join();
  if (pair === [ID.GRE, ID.MIR].sort().join() && gm) {
    const h = id => {
      const [f, c] = id === ID.GRE ? [gm[0], gm[1]] : [gm[1], gm[0]];
      return { pts: H2H_FIRST[id].pts + (f > c ? 3 : f === c ? 1 : 0), sg: H2H_FIRST[id].sg + f - c };
    };
    const ha = h(a.id), hb = h(b.id);
    if (hb.pts !== ha.pts) return hb.pts - ha.pts;
    if (hb.sg !== ha.sg) return hb.sg - ha.sg;
    const ca = cardsOf(a.id), cb = cardsOf(b.id);
    if (ca.r !== cb.r) return ca.r - cb.r;
    if (ca.y !== cb.y) return ca.y - cb.y;
  }
  if (tiebreakRandom) return tiebreakRandom[a.id] - tiebreakRandom[b.id];
  if (!tiebreakRandom) sorteio.add(a.id).add(b.id); // empate em todos os critérios
  return a.rank - b.rank;
}

function gmScore() {
  const g = games.find(x => (x.home === ID.GRE && x.away === ID.MIR) || (x.home === ID.MIR && x.away === ID.GRE));
  return g && started(g) ? scoreFor(ID.GRE, g) : null;
}

function liveTable() {
  const t = {};
  for (const id in base) t[id] = { ...base[id] };
  for (const g of games) {
    if (!started(g)) continue;
    for (const id of [g.home, g.away]) {
      const x = t[id];
      if (x && x.gp < 38) { const [f, c] = scoreFor(id, g); applyResult(x, f, c); }
    }
  }
  sorteio = new Set();
  const gm = gmScore();
  const arr = Object.values(t).sort((a, b) => compare(a, b, gm));
  arr.forEach((x, i) => { x.pos = i + 1; });
  return arr;
}

/* ---------- chance de cair (Monte Carlo / Poisson) ---------- */
/* Modelo de gols (estilo Dixon-Coles simplificado / UFMG):
   gols esperados = média da liga × ataque do time × defesa do adversário × mando.
   Ataque e defesa vêm dos gols da temporada, puxados para a média (K jogos "fantasma")
   para não exagerar diferenças. Expulsão: time com menos jogadores ataca menos e sofre mais. */
const HOME_ADV = 1.13;   // ~ razão 1,28 entre gols do mandante e do visitante
const SHRINK_K = 6;      // jogos fantasma na média da liga
const RED_SELF = 0.72, RED_OPP = 1.22; // efeito por expulsão, no tempo que falta

function strengths() {
  const all = Object.values(base);
  const gp = all.reduce((a, t) => a + t.gp, 0);
  const mu = all.reduce((a, t) => a + t.gf, 0) / gp; // gols por time por jogo
  const st = {};
  for (const t of all) {
    st[t.id] = {
      att: (t.gf + SHRINK_K * mu) / (t.gp + SHRINK_K) / mu,
      def: (t.ga + SHRINK_K * mu) / (t.gp + SHRINK_K) / mu
    };
  }
  return { mu, st };
}

// gols esperados nos 90 minutos para mandante e visitante, considerando expulsões já ocorridas
function expectedGoals(g, S) {
  const h = S.st[g.home], a = S.st[g.away];
  let lh = S.mu * h.att * a.def * HOME_ADV;
  let la = S.mu * a.att * h.def / HOME_ADV;
  const rh = (g.cards[g.home] || {}).r || 0, ra = (g.cards[g.away] || {}).r || 0;
  lh *= Math.pow(RED_SELF, rh) * Math.pow(RED_OPP, ra);
  la *= Math.pow(RED_SELF, ra) * Math.pow(RED_OPP, rh);
  return [lh, la];
}
function poisson(l) { const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= Math.random(); } while (p > L); return k - 1; }

function remainingFraction(g) {
  if (g.state === 'post') return 0;
  if (g.state === 'pre') return 1;
  if (g.name === 'STATUS_HALFTIME') return 0.5;
  const elapsed = g.clock / 60 + (Date.now() - lastFetch) / 60000; // relógio andando entre buscas
  return Math.max(0.01, (90 - Math.min(elapsed, 90)) / 90);
}

function chances(N = 20000, fresh = false) {
  const dec = games.filter(isDecisive);
  const baseFight = FIGHT.map(id => base[id]);
  const count = Object.fromEntries(FIGHT.map(id => [id, 0]));
  const rem = dec.map(g => fresh ? 1 : remainingFraction(g));
  const S = strengths();
  const xg = dec.map(g => expectedGoals(g, S));
  for (let s = 0; s < N; s++) {
    const t = {};
    for (const x of baseFight) t[x.id] = { ...x };
    let gm = null;
    dec.forEach((g, i) => {
      const hs = (!fresh && started(g) ? g.hs : 0) + (rem[i] ? poisson(xg[i][0] * rem[i]) : 0);
      const as = (!fresh && started(g) ? g.as : 0) + (rem[i] ? poisson(xg[i][1] * rem[i]) : 0);
      for (const id of [g.home, g.away]) {
        if (t[id] && base[id].gp < 38) { const [f, c] = scoreFor(id, g, hs, as); applyResult(t[id], f, c); }
      }
      if ((g.home === ID.GRE && g.away === ID.MIR) || (g.home === ID.MIR && g.away === ID.GRE)) gm = scoreFor(ID.GRE, g, hs, as);
    });
    const rnd = Object.fromEntries(FIGHT.map(id => [id, Math.random()])); // sorteio
    const sorted = Object.values(t).sort((a, b) => compare(a, b, gm, rnd));
    for (const x of sorted.slice(-SPOTS)) count[x.id]++;
  }
  return Object.fromEntries(FIGHT.map(id => [id, 100 * count[id] / N]));
}

/* Ancoragem na UFMG: no apito inicial o percentual parte exatamente do número da UFMG.
   A diferença entre a UFMG e o nosso modelo (em log-odds) é aplicada com peso igual à
   fração de tempo que ainda falta; no fim dos jogos sobra só o resultado real. */
const logit = p => { const q = Math.min(Math.max(p / 100, 1e-5), 1 - 1e-5); return Math.log(q / (1 - q)); };
const unlogit = x => 100 / (1 + Math.exp(-x));
let preModel = null;
function anchored(p) {
  if (!preModel) preModel = chances(40000, true); // modelo antes do jogo (0 × 0, 90 min)
  const dec = games.filter(isDecisive);
  const w = dec.reduce((a, g) => a + remainingFraction(g), 0) / dec.length;
  const out = {};
  for (const id of FIGHT) {
    if (p[id] <= 0 || p[id] >= 100) { out[id] = p[id]; continue; } // matematicamente decidido
    out[id] = unlogit(logit(p[id]) + w * (logit(UFMG[id]) - logit(preModel[id])));
  }
  return out;
}

let lastChances = null;
function currentChances() {
  if (noneStarted()) return { src: 'ufmg', p: UFMG };
  if (!lastChances || Date.now() - lastChances.at > RECALC_MS - 200) lastChances = { at: Date.now(), p: anchored(chances()) };
  return { src: 'live', p: lastChances.p };
}

/* ---------- render ---------- */
function render() {
  const upd = $('#updated');
  if (!base) { upd.textContent = fetchError ? 'Sem conexão com a ESPN · tentando de novo…' : 'Carregando dados…'; return; }
  upd.textContent = (fetchError ? 'Falha na última busca · ' : '') + 'Atualizado às ' +
    new Date(lastFetch).toLocaleTimeString('pt-BR', { timeZone: TZ });

  const table = liveTable();
  const pos = Object.fromEntries(table.map(x => [x.id, x]));
  const ch = currentChances();
  const live = anyLive(), done = allDone(), pre = noneStarted();
  const kickoff = games.length ? fmtTime(games[0].date) : '21h30';

  // selo do cabeçalho
  const badge = $('#liveBadge');
  badge.classList.toggle('on', live);
  $('#liveLabel').textContent = live ? 'Ao vivo' : done ? 'Rodada encerrada' : `Bola rola às ${kickoff}`;

  // hero
  const fightSorted = FIGHT.map(id => pos[id]).sort((a, b) => a.pos - b.pos);
  const down = fightSorted.filter(x => x.pos >= 17);
  $('#heroTag').textContent = done ? 'Final' : pre ? 'Agora' : 'Se acabasse agora';
  $('#heroKick').textContent = done ? 'Classificação final' : pre ? `Classificação oficial · jogos às ${kickoff}` : 'Com os placares de agora';
  const pts = x => `${sn(x.id)} (${x.pts})`;
  const safe = fightSorted.filter(x => x.pos < 17);
  let hero;
  if (done) hero = `Fim de rodada: ${down.map(x => nm(x.id)).join(' e ')} estão rebaixados para a Série B, junto com Remo e Chapecoense.`;
  else if (pre) hero = `A bola ainda não rolou. Hoje, ${down.map(pts).join(' e ')} completam o Z4 ao lado de Remo e Chapecoense, já rebaixados. Acima: ${safe.slice().reverse().map(pts).join(', ')}.`;
  else hero = `Se acabasse agora, ${down.map(pts).join(' e ')} cairiam junto com Remo e Chapecoense. Logo acima: ${safe.slice().reverse().map(pts).join(', ')}.`;
  const tie = [...sorteio].filter(id => FIGHT.includes(id) && (pos[id].pos === 16 || pos[id].pos === 17));
  if (tie.length === 2) {
    const sure = down.filter(x => !tie.includes(x.id));
    hero = `${done ? 'Fim de rodada' : 'Se acabasse agora'}: ${sure.map(x => nm(x.id)).join(' e ')} ${done ? 'está rebaixado' : 'cairia'} junto com Remo e Chapecoense. A outra vaga sai no sorteio entre ${tie.map(sn).join(' e ')}, empatados em todos os critérios, inclusive cartões.`;
  }
  $('#heroText').textContent = hero;

  // chance de cair
  $('#chanceText').textContent = ch.src === 'ufmg'
    ? 'Antes da bola rolar: probabilidades da UFMG (Probabilidades no Futebol). Com os jogos em andamento, recalculamos a cada gol e a cada poucos segundos, partindo do placar atual e do tempo que falta.'
    : done ? 'Rodada encerrada: resultado final.'
      : 'Ao vivo: 20 mil simulações do restante dos jogos, partindo do placar atual e do tempo que falta. Cada time tem força de ataque e defesa tirada dos gols da temporada, com mando de campo e efeito de expulsões. Parte dos números da UFMG no apito inicial e recalcula a cada 5 segundos; no fim, vale só o resultado.';
  $('#chanceBadge').textContent = ch.src === 'ufmg' ? 'Ao vivo durante os jogos' : done ? 'Final' : 'Recalculando ao vivo';
  $('#chanceBadge').parentElement.classList.toggle('on', live);
  const byChance = FIGHT.slice().sort((a, b) => ch.p[b] - ch.p[a]);
  $('#chanceBars').innerHTML = byChance.map(id => {
    const p = ch.p[id];
    return `<div class="bar" data-l="${level(p)}"><img src="${crest(id)}" alt=""><span class="nm">${nm(id)}</span>
      <span class="tr"><span class="fl" style="width:${Math.max(p, 0.5)}%"></span></span><span class="pct">${fmtPct(p, ch.src === 'ufmg' || done)}</span></div>`;
  }).join('');

  // cartões da briga
  $('#cards').innerHTML = fightSorted.slice().reverse().sort((a, b) => b.pos - a.pos).map(x => {
    const s = tie.includes(x.id) ? 'cartoes' : done ? (x.pos >= 17 ? 'rebaixado' : 'salvo') : (x.pos >= 17 ? 'caindo' : 'escapando');
    const tag = { cartoes: ['tag-cartoes', 'Sorteio'], rebaixado: ['tag-rebaixado', 'Rebaixado'], salvo: ['tag-salvo', 'Salvo'], caindo: ['tag-caindo', 'Caindo'], escapando: ['tag-salvo', 'Escapando'] }[s];
    return `<article class="card" data-s="${s}"><div class="top"><img src="${crest(x.id)}" alt=""><span class="tag ${tag[0]}">${tag[1]}</span></div>
      <h3>${nm(x.id)}</h3><div class="pts"><span class="pts-n">${x.pts}</span><small>pts</small></div><p class="pos">${x.pos}º lugar</p></article>`;
  }).join('');

  // tabela 11–20
  $('#table').innerHTML = `<div class="th"><span>#</span><span></span><span>Time</span><span class="r">J</span><span class="r">V</span><span class="r">SG</span><span class="r">Pts</span></div>` +
    table.slice(10).map(x => {
      const mv = x.pos < x.rank ? 'up' : x.pos > x.rank ? 'down' : '';
      return `<div class="tr-row${x.pos >= 17 ? ' z4' : ''}"><span class="pos-n">${x.pos}<i class="arrow ${mv}"></i></span><img src="${crest(x.id)}" alt="">
        <span class="nm">${nm(x.id)}</span><span class="r">${x.gp}</span><span class="r">${x.w}</span><span class="r">${fmtSg(x.gf - x.ga)}</span><span class="tp">${x.pts}</span></div>`;
    }).join('');

  // jogos da rodada (decisivos primeiro)
  const order = [ID.GRE, ID.INT, ID.COR, ID.BOT];
  const rank = g => { const i = order.findIndex(id => g.home === id || g.away === id); return i < 0 ? 99 : i; };
  $('#gamesBadge').textContent = live ? 'Ao vivo' : done ? 'Encerrados' : `Todos às ${kickoff}`;
  $('#gamesBadge').parentElement.classList.toggle('on', live);
  $('#games').innerHTML = games.slice().sort((a, b) => rank(a) - rank(b)).map(g => {
    const cls = ['g', isDecisive(g) ? 'dec' : '', g.state === 'in' ? 'inp' : '', g.state === 'post' ? 'fin' : ''].join(' ');
    const min = g.state === 'pre' ? fmtTime(g.date) : g.state === 'post' ? 'Fim' : g.name === 'STATUS_HALFTIME' ? 'Int.' : (g.display || g.detail);
    return `<div class="${cls}"><span class="h">${sn(g.home)}</span><img src="${crest(g.home)}" alt=""><span class="score">${g.hs} × ${g.as}</span>
      <img src="${crest(g.away)}" alt=""><span class="a">${sn(g.away)}</span><span class="min">${esc(min)}</span></div>`;
  }).join('');

  // o que cada time precisa
  $('#scenarios').innerHTML = SCEN_ORDER.map(id => {
    const x = pos[id], g = gameOf(id);
    let cur = -1, now = '';
    if (started(g)) {
      const [f, c] = scoreFor(id, g);
      cur = f > c ? 0 : f === c ? 1 : 2;
      const verdict = tie.includes(id) ? 'vai a sorteio' : x.pos >= 17 ? 'cai' : 'fica';
      now = `${g.state === 'post' ? 'Terminou' : 'Agora'}: ${sn(g.home)} ${g.hs} × ${g.as} ${sn(g.away)} → ${done && !tie.includes(id) ? (verdict === 'cai' ? 'rebaixado' : 'salvo') : 'se acabasse agora, ' + verdict}`;
    }
    const fx = g ? `${sn(g.home)} × ${sn(g.away)} · ${fmtTime(g.date)}` : '';
    const cells = SCEN[id].map(([o, v, txt], i) => {
      const tg = { salvo: 'tag-salvo', depende: 'tag-depende', cai: 'tag-caindo' }[o];
      return `<div class="oc${i === cur ? ' cur' : ''}" data-o="${o}"><span class="curl">Cenário atual</span><div class="hd"><b>${RESULT_LABEL[i]}</b><span class="tag ${tg}">${v}</span></div><p>${txt}</p></div>`;
    }).join('');
    return `<div class="scen${x.pos >= 17 ? ' z4' : ''}"><div class="who"><div class="row1"><img src="${crest(id)}" alt=""><span class="p">${x.pos}º</span></div>
      <h3>${nm(id)}</h3><div class="pp">${x.pts} <small>pts</small></div><span class="fx">${esc(fx)}</span>${now ? `<span class="now">${esc(now)}</span>` : ''}
      <div class="ch"><b>${fmtPct(ch.p[id], ch.src === 'ufmg' || done)}</b><span>chance de cair</span></div></div>${cells}</div>`;
  }).join('');

  // cartões Grêmio × Mirassol (base + jogo de hoje)
  const cg = cardsOf(ID.GRE), cm = cardsOf(ID.MIR);
  $('#redTotal').textContent = `${cg.r} × ${cm.r}`;
  $('#yelTotal').textContent = `${cg.y} × ${cm.y}`;
  const who = (a, b) => a === b ? 'empatados' : a < b ? 'vantagem do Grêmio' : 'vantagem do Mirassol';
  $('#redNote').textContent = `Grêmio × Mirassol · ${who(cg.r, cm.r)}`;
  $('#yelNote').textContent = `Grêmio × Mirassol · ${who(cg.y, cm.y)}`;
}

/* ---------- navegação ---------- */
function route() {
  const page = location.hash === '#precisa' ? 'precisa' : 'tabela';
  document.querySelectorAll('.page').forEach(p => { p.hidden = p.id !== `page-${page}`; });
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.page === page));
}
window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });
route();

load();
setInterval(load, REFRESH_MS);
setInterval(() => { if (base && anyLive()) render(); }, RECALC_MS);
