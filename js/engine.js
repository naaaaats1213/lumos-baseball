// 試合状況の再計算エンジン
// プレーを順番に再生して、イニング・アウト・走者・得点・打者・成績を求める。
// 状況は保存せず毎回計算するため、途中のプレーを修正・挿入・削除しても後続が自動で整合する。
(function (root) {
  'use strict';

  const BASES = ['1', '2', '3'];
  // 打席結果の定義
  // ab: 打数に数える / hit: 塁打数 / b: 打者の既定行き先 / adv: 既存走者の既定進塁
  const RESULTS = {
    '1B': { label: '単打', ab: 1, hit: 1, b: '1', adv: '+1', group: '安打' },
    '2B': { label: '二塁打', ab: 1, hit: 2, b: '2', adv: '+2', group: '安打' },
    '3B': { label: '三塁打', ab: 1, hit: 3, b: '3', adv: 'H', group: '安打' },
    HR: { label: '本塁打', ab: 1, hit: 4, b: 'H', adv: 'H', group: '安打' },
    BB: { label: '四球', ab: 0, bb: 1, b: '1', adv: 'force', group: '四死球' },
    IBB: { label: '敬遠', ab: 0, bb: 1, b: '1', adv: 'force', group: '四死球' },
    HBP: { label: '死球', ab: 0, hbp: 1, b: '1', adv: 'force', group: '四死球' },
    K: { label: '空振り三振', ab: 1, so: 1, b: 'O', adv: 'stay', group: 'アウト' },
    KL: { label: '見逃し三振', ab: 1, so: 1, look: 1, b: 'O', adv: 'stay', group: 'アウト' },
    KS: { label: '振り逃げ', ab: 1, so: 1, b: '1', adv: 'force', group: 'アウト' },
    GO: { label: 'ゴロアウト', ab: 1, b: 'O', adv: 'stay', group: 'アウト' },
    FO: { label: 'フライアウト', ab: 1, b: 'O', adv: 'stay', group: 'アウト' },
    LO: { label: 'ライナー', ab: 1, b: 'O', adv: 'stay', group: 'アウト' },
    DP: { label: '併殺', ab: 1, b: 'O', adv: 'dp', group: 'アウト', norbi: 1 },
    SH: { label: '犠打', ab: 0, sh: 1, b: 'O', adv: '+1', group: '犠打飛' },
    SF: { label: '犠飛', ab: 0, sf: 1, b: 'O', adv: 'sf', group: '犠打飛' },
    E: { label: '失策出塁', ab: 1, err: 1, b: '1', adv: 'force', group: 'その他', norbi: 1 },
    FC: { label: 'Fielder’s Choice', ab: 1, b: '1', adv: 'force', group: 'その他' },
    INT: { label: '打撃妨害', ab: 0, b: '1', adv: 'force', group: 'その他' },
  };
  // 打席以外の走者のプレー
  const RUNNER_EVENTS = {
    SB: { label: '盗塁', adv: 'select' },
    CS: { label: '盗塁死', adv: 'select' },
    WP: { label: '暴投', adv: '+1' },
    PB: { label: '捕逸', adv: '+1' },
    BK: { label: 'ボーク', adv: '+1' },
    PO: { label: '牽制死', adv: 'select' },
    POE: { label: '牽制悪送球（1E）', adv: 'select' },
    RE: { label: '走塁失策で進塁', adv: 'select' },
    ADV: { label: 'その他の進塁・アウト', adv: 'select' },
  };
  const POSITIONS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
  const POS_LABEL = { P: '投', C: '捕', '1B': '一', '2B': '二', '3B': '三', SS: '遊', LF: '左', CF: '中', RF: '右', DH: '指' };

  function parseJson(s, d) {
    if (s && typeof s === 'object') return s;
    try { return s ? JSON.parse(s) : d; } catch (e) { return d; }
  }
  function advance(base, n) {
    const v = Number(base) + n;
    return v >= 4 ? 'H' : String(v);
  }

  // 既定の進塁（打席結果・走者状況から）
  function defaultDestinations(code, bases, isRunnerEvent) {
    const def = isRunnerEvent ? RUNNER_EVENTS[code] : RESULTS[code];
    const out = {};
    if (!def) return out;
    if (!isRunnerEvent) out.B = def.b;
    const occ = (b) => !!bases[b];
    for (const b of ['3', '2', '1']) {
      if (!occ(b)) continue;
      let d = '-';
      switch (def.adv) {
        case '+1': d = advance(b, 1); break;
        case '+2': d = advance(b, 2); break;
        case 'H': d = 'H'; break;
        case 'stay': case 'select': d = '-'; break;
        case 'force':
          if (b === '1') d = '2';
          else if (b === '2') d = occ('1') ? '3' : '-';
          else d = occ('1') && occ('2') ? 'H' : '-';
          break;
        case 'dp': d = b === '1' ? 'O' : '-'; break;
        case 'sf': d = b === '3' ? 'H' : '-'; break;
      }
      out[b] = d;
    }
    return out;
  }

  // 現在の出場選手（交代を反映）
  function buildLineups(game, entries) {
    const teamSide = {};
    const ourSide = game.our_side === 'top' ? 'top' : 'bottom';
    teamSide[game.our_team_id] = ourSide;
    teamSide[game.opp_team_id] = ourSide === 'top' ? 'bottom' : 'top';
    const lu = { top: {}, bottom: {} };
    for (const e of entries) {
      const side = teamSide[e.team_id];
      if (!side) continue;
      if (e.kind === 'order') lu[side][String(e.slot)] = { player_id: e.player_id, position: e.position, number: e.number_snapshot, name: e.name_snapshot };
      if (e.kind === 'pitcher') lu[side].P = { player_id: e.player_id, position: e.position || 'P', number: e.number_snapshot, name: e.name_snapshot }; // DH制で打順に入らない選手（ふつうは投手。DHを投手以外に使うときはその守備位置）
    }
    return { lu, teamSide };
  }

  function emptyStats() {
    return { PA: 0, AB: 0, H: 0, '2B': 0, '3B': 0, HR: 0, BB: 0, HBP: 0, SO: 0, SOL: 0, RBI: 0, R: 0, SH: 0, SF: 0, SB: 0, CS: 0, TB: 0, LOB: 0, GDP: 0, RPA: 0, RAB: 0, RH: 0, RRBI: 0, RRP: 0 };
  }
  function emptyPitch() {
    return { BF: 0, AB: 0, outs: 0, H: 0, H2: 0, H3: 0, HR: 0, BB: 0, HBP: 0, SO: 0, SOL: 0, SH: 0, SF: 0, R: 0, ER: 0, NP: 0, STR: 0, SWM: 0, CS: 0, FL: 0, BL: 0, WP: 0, BK: 0, SBA: 0, CSO: 0 };
  }
  // 守備成績：PO=刺殺 A=補殺 E=失策（ET=送球 EC=捕球 EJ=判断）DP=併殺 ／ 捕手：PB=捕逸 SBA=許盗塁 CSO=盗塁刺 COUTS=捕手で取ったアウト数
  function emptyField() {
    return { PO: 0, A: 0, E: 0, ET: 0, EC: 0, EJ: 0, DP: 0, PB: 0, SBA: 0, CSO: 0, COUTS: 0, INT: 0, G: 0, OUTS: 0, FC: 0 };
  }
  const POS_BY_NO = { 1: 'P', 2: 'C', 3: '1B', 4: '2B', 5: '3B', 6: 'SS', 7: 'LF', 8: 'CF', 9: 'RF' };
  // その時点で守備位置 no を守っている選手
  function fielderAt(lu, side, no) {
    const pos = POS_BY_NO[no];
    if (!pos) return null;
    const l = lu[side];
    if (pos === 'P') { const p = currentPitcher(lu, side); return p && p.player_id; }
    for (const k of Object.keys(l)) if (k !== 'P' && l[k] && l[k].position === pos) return l[k].player_id;
    if (l.P && l.P.position === pos) return l.P.player_id;
    return null;
  }
  // 打席の最後の1球の前のカウント（打席が終わったときのカウント）
  function countAtEnd(pcs) {
    let b = 0, s = 0;
    const seq = String(pcs || '').replace(/[^BCSFX]/g, '');
    for (let i = 0; i < seq.length - 1; i++) {
      const c = seq[i];
      if (c === 'B') b = Math.min(3, b + 1);
      else if (c === 'C' || c === 'S') s = Math.min(2, s + 1);
      else if (c === 'F' && s < 2) s++;
    }
    return seq.length ? { b, s } : null;
  }

  function currentPitcher(lu, fieldSide) {
    const l = lu[fieldSide];
    if (l.P && l.P.player_id && (l.P.position || 'P') === 'P') return l.P;
    for (const s of Object.keys(l)) if (s !== 'P' && l[s] && l[s].position === 'P') return l[s];
    return null;
  }

  function replay(game, entries, plays) {
    const maxInn = Number(game.innings) || 7;
    // オープン戦などで「ウラまで行う」を選んだ回（score_ack に 'ura:回' で記録）
    // タイブレーク：score_ack の 'tb:回'（その回から、無死一・二塁で始める）
    const tbFrom = Math.min(...(parseJson(game.score_ack, []) || []).filter((k) => /^tb:\d+$/.test(k)).map((k) => Number(k.slice(3))), Infinity);
    const uraSet = new Set((parseJson(game.score_ack, []) || []).filter((k) => /^ura:\d+$/.test(k)).map((k) => Number(k.slice(4))));
    const { lu } = buildLineups(game, entries || []);
    const sorted = (plays || []).slice().sort((a, b) => Number(a.seq) - Number(b.seq));
    const st = { inning: 1, half: 'top', outs: 0, errOuts: 0, bases: { 1: null, 2: null, 3: null }, next: { top: 1, bottom: 1 }, ended: false, gh: { b: { 1: null, 2: null, 3: null }, outs: 0, r: 0, er: 0 } };
    const line = { top: [0], bottom: [] };
    const totals = { top: { R: 0, H: 0, E: 0 }, bottom: { R: 0, H: 0, E: 0 } };
    const batting = {}; // player_id -> stats
    const pitching = {};
    const rows = [];
    const warnings = [];
    const bat = (pid) => (pid ? (batting[pid] = batting[pid] || emptyStats()) : emptyStats());
    const pit = (pid) => (pid ? (pitching[pid] = pitching[pid] || emptyPitch()) : emptyPitch());
    const fielding = {};
    const fld = (pid) => (pid ? (fielding[pid] = fielding[pid] || emptyField()) : emptyField());
    // 守備位置ごとの守備成績（fieldingPos[選手][守備位置]）と、失策・Fielder’s Choiceの記録（errLog）
    const fieldingPos = {};
    const fp = (pid, pos) => (pid && pos ? ((fieldingPos[pid] = fieldingPos[pid] || {})[pos] = fieldingPos[pid][pos] || emptyField()) : emptyField());
    const cr = (pid, pos, k, n = 1) => { fld(pid)[k] += n; fp(pid, pos)[k] += n; };
    const errLog = [];
    // 走者の番号（代走で入れ替わっても同じ番号）と、自責点の組み立て直し用の回の状態
    let gidN = 0;
    const gidObj = {};

    const endHalf = () => {
      st.outs = 0;
      st.errOuts = 0;
      st.bases = { 1: null, 2: null, 3: null };
      st.gh = { b: { 1: null, 2: null, 3: null }, outs: 0, r: 0, er: 0 };
      if (st.ended) return; // 試合終了後は次の回を作らない
      if (st.half === 'top') {
        st.half = 'bottom';
        line.bottom[st.inning - 1] = 0;
      } else {
        st.half = 'top';
        st.inning += 1;
        line.top[st.inning - 1] = 0;
      }
      startTiebreak();
    };
    // タイブレークの回：2塁＝打順で次の打者の2つ前、1塁＝1つ前の選手（得点しても自責点にはしない）
    const startTiebreak = () => {
      if (st.ended || st.inning < tbFrom) return;
      const side = st.half;
      const n = Number(st.next[side]) || 1;
      const mk = (k) => { const s0 = String(((n - 1 - k + 18) % 9) + 1); const e = (lu[side] || {})[s0]; return { slot: s0, player_id: (e && e.player_id) || null, ue: 1, pid0: null, rp: null, tb: true }; };
      st.bases = { 1: mk(1), 2: mk(2), 3: null };
    };

    for (const p of sorted) {
      const row = { play: p, inning: st.inning, half: st.half, outsBefore: st.outs, basesBefore: { ...st.bases }, warnings: [], runs: 0, scorers: [] };
      const fieldSide = st.half === 'top' ? 'bottom' : 'top';
      if (p.kind === 'sub') {
        // 交代：sub_slot(1-9 または P) の選手・守備位置を入れ替える。代走は塁上の走者も入れ替え
        const side = p.side === 'top' || p.side === 'bottom' ? p.side : st.half;
        const slot = String(p.sub_slot || '');
        const prev = lu[side][slot] || {};
        // DH解除：打順外の枠（P）をなくす（その選手は別の打順に入るか、試合から退く）
        if (slot === 'P' && p.sub_type === 'DH解除' && !p.sub_player_id) {
          delete lu[side].P;
          row.sub = { side, slot, from: prev.player_id, to: '', position: '', type: p.sub_type, dhEnd: true };
          row.basesAfter = { ...st.bases };
          row.outsAfter = st.outs;
          rows.push(row);
          continue;
        }
        const nextPid = p.sub_player_id || prev.player_id;
        lu[side][slot] = { player_id: nextPid, position: p.sub_position || prev.position, number: '', name: '' };
        if (p.sub_type === '代走') {
          for (const b of BASES) if (st.bases[b] && st.bases[b].slot === slot && side === st.half) { st.bases[b] = { ...st.bases[b], slot, player_id: nextPid }; if (st.bases[b].gid) gidObj[st.bases[b].gid] = st.bases[b]; }
        }
        row.sub = { side, slot, from: prev.player_id, to: nextPid, position: p.sub_position, type: p.sub_type };
        row.basesAfter = { ...st.bases };
        row.outsAfter = st.outs;
        rows.push(row);
        continue;
      }
      if (p.kind === 'end') {
        row.endHalf = true;
        rows.push(row);
        if (p.result === 'game') { st.ended = true; row.endGame = true; }
        else endHalf();
        row.outsAfter = 0;
        row.basesAfter = { 1: null, 2: null, 3: null };
        continue;
      }
      if (st.ended) row.warnings.push('試合終了後のプレーです');
      const isRunner = p.kind === 'runner';
      const code = p.result;
      const def = isRunner ? RUNNER_EVENTS[code] : RESULTS[code];
      if (!def) row.warnings.push('結果が未選択です');
      const explicit = parseJson(p.runners, {}) || {};
      const defaults = defaultDestinations(code, st.bases, isRunner);
      // 打席の結果と同時に起きた暴投・捕逸（例：四球の4球目が暴投で二塁走者が生還）
      const extra = !isRunner && ['WP', 'PB', 'E'].includes(explicit.X) ? explicit.X : '';
      const exList = (Array.isArray(explicit.EX) ? explicit.EX : []).filter((x) => x && POS_BY_NO[x.f]);
      const extraRun = new Set();
      row.extra = extra;
      const dest = {};
      for (const b of ['3', '2', '1']) {
        if (explicit[b] !== undefined && explicit[b] !== '') {
          if (!st.bases[b]) { row.warnings.push(`${b}塁に走者がいないため「${b}塁走者」の指定を無視しました`); continue; }
          dest[b] = explicit[b];
        } else if (st.bases[b]) dest[b] = defaults[b] || '-';
      }
      let batter = null;
      if (!isRunner) {
        const slot = String(st.next[st.half]);
        const cur = lu[st.half][slot] || {};
        // rp：この走者を出した（責任を持つ）投手。途中で投手が代わっても、得点はこの投手につく
        const pNow = currentPitcher(lu, fieldSide);
        // ue：失策などで出塁（この走者の得点は自責点にしない）。eb：失策・捕逸がなかったら居たはずの塁（0〜4）
        batter = { slot, player_id: cur.player_id || null, ue: def && (def.err || code === 'INT') ? 1 : 0, pid0: null, rp: (pNow && pNow.player_id) || null, gid: ++gidN };
        gidObj[batter.gid] = batter;
        row.batter = { ...batter, position: cur.position };
        dest.B = explicit.B !== undefined && explicit.B !== '' ? explicit.B : defaults.B || 'O';
        // 三振のあと捕逸・失策で打者が一塁に生きた（振り逃げ）：本来はアウト。失策出塁と同じ扱い
        if (['K', 'KL', 'KS'].includes(code) && ['PB', 'E'].includes(extra) && dest.B !== 'O' && dest.B !== 'OX') batter.ue = 1;
      }
      // 失策・捕逸がなかったときの進塁（自責点の判定用）。捕逸・牽制悪送球・走塁失策での進塁は数えない。
      // 打席と同時の捕逸・失策（X）は、ふつうの進み先（defaults）までを数える
      const bnum = (b) => (b === 'B' ? 0 : b === 'H' ? 4 : Number(b) || 0);
      const misplayRun = isRunner && ['PB', 'POE', 'RE'].includes(code);
      const ghostAdd = (from, d) => {
        if (d === 'O' || d === 'OX' || misplayRun) return 0;
        const to = bnum(d === '-' ? from : d), f = bnum(from);
        if (['PB', 'E'].includes(extra) || (exList.length && !isRunner)) { const df = defaults[from]; return Math.max(0, Math.min(to, bnum(df && df !== '-' ? df : from)) - f); }
        // 走者のプレーと同時の失策：失策がなければ1つ先の塁まで
        if (exList.length && isRunner) return Math.max(0, Math.min(to, f + 1) - f);
        return Math.max(0, to - f);
      };
      // 行き先の衝突チェック（同じ塁に2人など）
      const occupied = {};
      const newBases = { 1: null, 2: null, 3: null };
      let outs = 0;
      const scorers = [];
      const movers = [...['3', '2', '1'].filter((b) => dest[b] !== undefined).map((b) => ({ from: b, who: st.bases[b] })), ...(batter ? [{ from: 'B', who: batter }] : [])];
      for (const m of movers) {
        const d = dest[m.from] === '-' ? m.from : dest[m.from];
        if (d === 'O' || d === 'OX') { outs++; continue; }
        if (d === 'H') {
          scorers.push(m.who);
          // 暴投・捕逸で（押し出しではなく）還った走者
          if (extra && m.from !== 'B' && defaults[m.from] !== 'H') extraRun.add(m.who);
          continue;
        }
        if (m.from !== 'B' && Number(d) < Number(m.from)) row.warnings.push(`${m.from}塁走者が逆走しています`);
        if (occupied[d]) row.warnings.push(`${d}塁に走者が重なっています`);
        occupied[d] = true;
        newBases[d] = m.who;
      }
      // 野選・封殺で前の投手の走者がアウトになり、打者が塁に残ったときは、打者がその走者の代わり（前の投手の責任）になる
      if (batter && dest.B !== 'O' && dest.B !== 'OX') {
        const outRunner = movers.find((m) => m.from !== 'B' && dest[m.from] === 'O' && m.who && m.who.rp && m.who.rp !== batter.rp);
        if (outRunner) batter.rp = outRunner.who.rp;
      }
      // 動かない指定のない塁の走者はそのまま
      for (const b of BASES) if (st.bases[b] && dest[b] === undefined) {
        if (newBases[b]) row.warnings.push(`${b}塁に走者が重なっています`);
        newBases[b] = st.bases[b];
      }
      let outsAfter = st.outs + outs;
      let runs = scorers.length;
      // 3アウト目のプレーの得点（公認野球規則5.08）：
      //  打者が一塁に達する前のアウト、または封殺（フォースアウト）で3アウトなら得点なし。
      //  それ以外（安打のあと打者が塁を回ってアウト、走者へのタッチアウトなど）はタイムプレー：アウトより先にホームインしていれば得点。
      //  runners.TP で上書き：'1'＝得点を認める／'0'＝認めない
      if (outsAfter >= 3 && runs > 0) {
        const tp = String(explicit.TP || '');
        const batterRuns = batter && !['K', 'KL', 'KS'].includes(code) && !isRunner;
        const forced = (b) => batterRuns && ['1', '2', '3'].slice(0, Number(b) - 1).every((x) => st.bases[x]);
        const voidOut = dest.B === 'O' && batter && !isRunner || ['1', '2', '3'].some((b) => st.bases[b] && dest[b] === 'O' && forced(b));
        const count = tp === '1' ? true : tp === '0' ? false : !voidOut;
        row.thirdOutRuns = { count, auto: !voidOut };
        if (!count) {
          row.warnings.push('3アウト目のプレーの得点は無効としました（打者の一塁到達前のアウト・封殺）');
          runs = 0;
          scorers.length = 0;
        }
      }
      if (outsAfter > 3) { row.warnings.push('アウトが3を超えています'); outsAfter = 3; }
      // 成績
      const pitcher = currentPitcher(lu, fieldSide);
      const ps = pit(pitcher && pitcher.player_id);
      row.pitcherId = pitcher && pitcher.player_id;
      const pcs = String(p.pitches || '').replace(/[^BCSFX]/g, ''); // B=ボール C=見逃し S=空振り F=ファウル X=打球
      ps.NP += pcs.length;
      ps.STR += pcs.replace(/[^CSFX]/g, '').length;
      ps.SWM += (pcs.match(/S/g) || []).length;
      ps.CS += (pcs.match(/C/g) || []).length;
      ps.FL += (pcs.match(/F/g) || []).length;
      ps.BL += (pcs.match(/B/g) || []).length;
      const outsMade = Math.min(outs, 3 - st.outs);
      ps.outs += outsMade;
      // 失策がなければ取れていたアウト（失策出塁）を数え、3アウトになっていたはずの後の得点は自責点にしない
      // 例：二死から 6-4E で出塁 → 本来はそこで3アウト。このプレー以降、この回の得点はすべて自責点なし
      const errOut = !isRunner && (code === 'E' || (['K', 'KL', 'KS'].includes(code) && ['PB', 'E'].includes(extra) && dest.B !== 'O' && dest.B !== 'OX')) ? 1 : 0;
      const shouldBeOver = st.outs + st.errOuts + errOut >= 3;
      st.errOuts += errOut;
      // 失点は、生還した走者を出した投手（rp）につける。わからない走者は今の投手
      for (const x of scorers) pit((x && x.rp) || (pitcher && pitcher.player_id)).R += 1;
      // 自責点：失策・捕逸がなかったとしてこの回を組み立て直し（公認野球規則9.16）、そこで還った走者の分だけ数える
      //  ・失策・捕逸・牽制悪送球・走塁失策での進塁は進めない。失策・振り逃げ（捕逸）で生きた打者は本来アウト
      //  ・安打では走者は少なくとも打者と同じ数だけ進む（本塁打は全員生還）。押し出しは前に詰める
      //  ・実際には還っていても、組み立て直した回でまだ塁にいる走者は、あとの安打などで還れば自責点
      //  ・組み立て直した回で3アウトになったあとの得点は自責点にしない。自責点はその回の実際の得点を超えない
      {
        const gh = st.gh;
        const ghScored = [];
        if (gh.outs < 3) {
          const isOut = (d) => d === 'O' || d === 'OX';
          const gpos = (id) => ['1', '2', '3'].find((k) => gh.b[k] === id);
          const nb = { ...gh.b };
          let gouts = 0;
          for (const m of movers) if (m.from !== 'B' && isOut(dest[m.from])) { const k = m.who && gpos(m.who.gid); if (k) nb[k] = null; gouts++; }
          let bTarget = 0;
          if (batter) {
            if (isOut(dest.B) || batter.ue) gouts++;
            else bTarget = bnum((['PB', 'E'].includes(extra) || exList.length) && defaults.B && defaults.B !== '-' ? defaults.B : dest.B);
          }
          if (misplayRun) gh.b = nb;
          else {
            const minAdv = !isRunner && def && def.hit ? def.hit : 0;
            const out = { 1: null, 2: null, 3: null };
            for (const k of ['3', '2', '1']) {
              const id = nb[k];
              if (!id) continue;
              const m = movers.find((x) => x.from !== 'B' && x.who && x.who.gid === id);
              // 失策・振り逃げで打者が生きたプレーは、本来は打者アウト：走者は押し出される分（ふつうの進み先）だけ進む
              const lim = (from, d) => { const df = defaults[from]; return Math.max(0, Math.min(bnum(d === '-' ? from : d), bnum(df && df !== '-' ? df : from)) - bnum(from)); };
              const adv = batter && batter.ue ? (m && !isOut(dest[m.from]) ? lim(m.from, dest[m.from]) : 0) : Math.max(m ? ghostAdd(m.from, dest[m.from]) : 0, minAdv);
              let t = Number(k) + adv;
              while (t < 4 && out[t]) t++;
              if (t >= 4) ghScored.push(id); else out[t] = id;
            }
            if (bTarget > 0) {
              let t = bTarget, carry = batter.gid;
              while (carry) { if (t >= 4) { ghScored.push(carry); break; } const occ = out[t]; out[t] = carry; carry = occ; t++; }
            }
            gh.b = out;
          }
          gh.outs += gouts;
          if (gh.outs >= 3) ghScored.length = 0;
        }
        gh.r += scorers.length;
        for (const id of ghScored) {
          if (gh.er >= gh.r) break;
          gh.er++;
          const x = gidObj[id];
          pit((x && x.rp) || (pitcher && pitcher.player_id)).ER += 1;
        }
      }
      row.count = countAtEnd(pcs);
      // 守備の記録（刺殺・補殺・失策・併殺）と捕手
      const catcherId = fielderAt(lu, fieldSide, 2);
      row.catcherId = catcherId;
      fld(catcherId).COUTS += outsMade;
      fp(catcherId, 'C').COUTS += outsMade;
      // 守っている全員に、その守備位置で取ったアウト数（守備イニング）を数える
      for (const v of Object.values(lu[fieldSide] || {})) if (v && v.player_id && v.position && v.position !== 'DH') fp(v.player_id, v.position).OUTS += outsMade;
      const fs = String(p.fielders || '').split('-').filter((x) => POS_BY_NO[x]);
      const fids = fs.map((no) => fielderAt(lu, fieldSide, no));
      const posOf = (i) => POS_BY_NO[fs[i]];
      // 失策した選手の位置（5-3 で一塁手の捕球ミスなら 3）。指定 EF → 種類（捕球=最後・送球=最後の1つ前）→ 最初
      const ei = (() => {
        if (code !== 'E' || fs.length < 2) return 0;
        const ef = String(explicit.EF || '');
        if (ef && fs.lastIndexOf(ef) >= 0) return fs.lastIndexOf(ef);
        if (p.err_type === '捕球') return fs.length - 1;
        if (p.err_type === '送球') return fs.length - 2;
        return 0;
      })();
      if (!isRunner && def) {
        if (code === 'E') {
          if (fids[ei] || fs[ei]) {
            // 送球・中継の途中の失策（例 5-3E）：失策より前の選手には補殺
            for (let i = 0; i < ei; i++) cr(fids[i], posOf(i), 'A');
            cr(fids[ei], posOf(ei), 'E');
            if (p.err_type === '送球') cr(fids[ei], posOf(ei), 'ET'); else if (p.err_type === '判断') cr(fids[ei], posOf(ei), 'EJ'); else if (p.err_type === '捕球') cr(fids[ei], posOf(ei), 'EC');
          }
        } else if (code === 'K' || code === 'KL') {
          // 三振：通常は捕手の刺殺。捕手が落球して送球アウト（例 2-3）なら、送球した選手に補殺・最後の選手に刺殺
          if (outs > 0 && fids.length >= 2) {
            fids.forEach((id, i) => { if (i < fids.length - 1) cr(id, posOf(i), 'A'); });
            cr(fids[fids.length - 1], posOf(fids.length - 1), 'PO');
          } else if (outs > 0) cr(catcherId, 'C', 'PO');
        }
        else if (code === 'INT') cr(catcherId, 'C', 'INT');
        else if (outs > 0 && fids.length) {
          if (['FO', 'LO', 'SF'].includes(code) || fids.length === 1) cr(fids[fids.length - 1], posOf(fids.length - 1), 'PO', code === 'DP' ? 2 : 1);
          else {
            fids.forEach((id, i) => { if (i < fids.length - 1) cr(id, posOf(i), 'A'); });
            // 併殺：取ったアウトの数だけ、後ろの選手から刺殺（走者なし・3アウト目などで1つしか取れないときは1つ）
            if (code === 'DP' && fids.length >= 3) fids.forEach((id, i) => { if (i > 0 && i >= fids.length - outsMade) cr(id, posOf(i), 'PO'); });
            else cr(fids[fids.length - 1], posOf(fids.length - 1), 'PO');
          }
          if (code === 'DP') { const seen = new Set(); fids.forEach((id, i) => { if (!seen.has(id)) { seen.add(id); cr(id, posOf(i), 'DP'); } }); }
        }
        if (code === 'FC' && fids[0]) cr(fids[0], posOf(0), 'FC');
        // 失策・Fielder’s Choiceの記録（種類：ゴロ・フライ・送球・判断・Fielder’s Choice）
        if ((code === 'E' || code === 'FC') && (fids[ei] || fs[ei])) {
          const cat = code === 'FC' ? 'fc' : !p.err_type ? 'none' : p.err_type === '送球' ? 'throw' : p.err_type === '判断' ? 'judge' : ['F', 'L', 'P'].includes(p.bb_type) ? 'fly' : ['G', 'B'].includes(p.bb_type) ? 'ground' : 'catch';
          errLog.push({ pid: fids[ei] || '', pos: posOf(ei) || '', cat, code, playId: p.id, inning: row.inning, half: row.half, outs: row.outsBefore, bases: { ...row.basesBefore }, batter: batter ? batter.player_id : '', fielders: p.fielders || '', err_type: p.err_type || '', bb_type: p.bb_type || '', runs, note: p.note || '' });
        }
      }
      // 牽制の悪送球（1E）：投手の失策（送球）
      if (isRunner && code === 'POE') {
        const pid = pitcher && pitcher.player_id;
        cr(pid, 'P', 'E'); cr(pid, 'P', 'ET');
        errLog.push({ pid: pid || '', pos: 'P', cat: 'throw', code: 'E', pickoff: true, playId: p.id, inning: row.inning, half: row.half, outs: row.outsBefore, bases: { ...row.basesBefore }, batter: '', fielders: '1', err_type: '送球', bb_type: '', runs, note: p.note || '' });
      }
      if (isRunner && (code === 'WP' || code === 'BK')) ps[code]++;
      if (isRunner && code === 'PB') cr(catcherId, 'C', 'PB');
      // 安打と同じプレーでの失策（例：右安・右失で打者が二塁へ）
      if (extra === 'E' && POS_BY_NO[explicit.XE]) {
        const xid = fielderAt(lu, fieldSide, explicit.XE), xpos = POS_BY_NO[explicit.XE];
        cr(xid, xpos, 'E');
        const xt = explicit.XT || '';
        if (xt === '送球') cr(xid, xpos, 'ET'); else if (xt === '判断') cr(xid, xpos, 'EJ'); else if (xt === '捕球') cr(xid, xpos, 'EC');
        totals[fieldSide].E++;
        errLog.push({ pid: xid || '', pos: xpos, cat: !xt ? 'none' : xt === '送球' ? 'throw' : xt === '判断' ? 'judge' : ['F', 'L', 'P'].includes(p.bb_type) ? 'fly' : ['G', 'B'].includes(p.bb_type) ? 'ground' : 'catch', code: 'E', withHit: code, playId: p.id, inning: row.inning, half: row.half, outs: row.outsBefore, bases: { ...row.basesBefore }, batter: batter ? batter.player_id : '', fielders: explicit.XE, err_type: xt, bb_type: p.bb_type || '', runs, note: p.note || '' });
      }
      // 同じプレーで起きたほかの失策（守備・走塁中。複数可）：EX = [{ f: 守備番号, t: 捕球/送球/判断 }]
      for (const ex of exList) {
        if (!POS_BY_NO[ex.f]) continue;
        const xid = fielderAt(lu, fieldSide, ex.f), xpos = POS_BY_NO[ex.f], xt = ex.t || '';
        cr(xid, xpos, 'E');
        if (xt === '送球') cr(xid, xpos, 'ET'); else if (xt === '判断') cr(xid, xpos, 'EJ'); else if (xt === '捕球') cr(xid, xpos, 'EC');
        totals[fieldSide].E++;
        errLog.push({ pid: xid || '', pos: xpos, cat: !xt ? 'none' : xt === '送球' ? 'throw' : xt === '判断' ? 'judge' : ['F', 'L', 'P'].includes(p.bb_type) ? 'fly' : ['G', 'B'].includes(p.bb_type) ? 'ground' : 'catch', code: 'E', withPlay: code, extraErr: true, playId: p.id, inning: row.inning, half: row.half, outs: row.outsBefore, bases: { ...row.basesBefore }, batter: batter ? batter.player_id : '', fielders: ex.f, err_type: xt, bb_type: p.bb_type || '', runs, note: p.note || '' });
      }
      if (extra === 'WP') ps.WP++;
      if (extra === 'PB') cr(catcherId, 'C', 'PB');
      if (isRunner && (code === 'SB' || code === 'CS')) {
        for (const b of ['1', '2', '3']) {
          if (!st.bases[b] || dest[b] === undefined || dest[b] === '-') continue;
          if (dest[b] === 'O') { ps.CSO++; cr(catcherId, 'C', 'CSO'); bat(st.bases[b].player_id).CS++; }
          else { ps.SBA++; cr(catcherId, 'C', 'SBA'); }
        }
      }
      if (!isRunner && def) {
        const bs = bat(batter.player_id);
        bs.PA++;
        ps.BF++;
        if (def.ab) { bs.AB++; ps.AB++; }
        if (def.hit) { bs.H++; bs.TB += def.hit; ps.H++; totals[st.half].H++; }
        if (def.hit === 2) { bs['2B']++; ps.H2++; }
        if (def.hit === 3) { bs['3B']++; ps.H3++; }
        if (def.hit === 4) { bs.HR++; ps.HR++; }
        if (def.sh) ps.SH++;
        if (def.sf) ps.SF++;
        if (code === 'DP') bs.GDP++;
        if (outsAfter >= 3) bs.LOB += BASES.filter((b) => newBases[b]).length;
        if (def.bb) { bs.BB++; ps.BB++; }
        if (def.hbp) { bs.HBP++; ps.HBP++; }
        if (def.so) { bs.SO++; ps.SO++; }
        if (def.look) { bs.SOL++; ps.SOL++; }
        if (def.sh) bs.SH++;
        if (def.sf) bs.SF++;
        if (def.err) totals[fieldSide].E++;
        // 暴投・捕逸で還った点は打点にしない
        const rbi = p.rbi !== undefined && p.rbi !== null && p.rbi !== '' ? Number(p.rbi) : def.norbi ? 0 : Math.max(0, runs - (runs ? extraRun.size : 0));
        bs.RBI += rbi;
        row.rbi = rbi;
        // 得点圏（二塁・三塁に走者がいる打席）：RPA=打席 RAB=打数 RH=安打 RRBI=打点 RRP=打点を挙げた打席
        if (row.basesBefore && (row.basesBefore['2'] || row.basesBefore['3'] || row.basesBefore[2] || row.basesBefore[3])) {
          bs.RPA++;
          if (def.ab) bs.RAB++;
          if (def.hit) bs.RH++;
          bs.RRBI += rbi;
          if (rbi > 0) bs.RRP++;
        }
        st.next[st.half] = (Number(st.next[st.half]) % 9) + 1;
      } else if (isRunner && code === 'SB') {
        for (const b of ['1', '2', '3']) if (dest[b] && dest[b] !== 'O' && dest[b] !== '-' && st.bases[b]) bat(st.bases[b].player_id).SB++;
      } else if (isRunner && code === 'CS') {
        // 盗塁死は上でまとめて数える
      } else if (isRunner && code === 'RE') totals[fieldSide].E++;
      else if (isRunner && code === 'POE') totals[fieldSide].E++;
      for (const s of scorers) if (s && s.player_id) bat(s.player_id).R++;
      const inn = st.inning - 1;
      if (st.half === 'top') line.top[inn] = (line.top[inn] || 0) + runs;
      else line.bottom[inn] = (line.bottom[inn] || 0) + runs;
      totals[st.half].R += runs;
      st.bases = newBases;
      st.outs = outsAfter;
      row.runs = runs;
      row.scorers = scorers;
      row.outsAfter = outsAfter;
      row.basesAfter = { ...newBases };
      row.dest = dest;
      rows.push(row);
      for (const w of row.warnings) warnings.push({ seq: p.seq, msg: w });
      // 試合終了の判定（サヨナラ、最終回裏不要、規定回終了）
      const lead = totals.bottom.R - totals.top.R;
      const playUra = uraSet.has(row.inning);
      if (row.half === 'bottom' && row.inning >= maxInn && lead > 0 && !playUra) st.ended = true;
      if (st.outs >= 3) {
        if (row.half === 'top' && row.inning >= maxInn && lead > 0 && !playUra) { st.ended = true; st.uraSkip = row.inning; }
        if (row.half === 'bottom' && row.inning >= maxInn && lead !== 0) st.ended = true;
        endHalf();
      }
    }
    // 旧データ・得点のみ入力モード
    let lineOut = line;
    let totalsOut = totals;
    const manual = parseJson(game.linescore, null);
    if ((game.score_mode === 'linescore' || !sorted.length) && manual && (manual.top || []).length) {
      lineOut = { top: manual.top.map((x) => (x === null || x === '' ? null : Number(x))), bottom: (manual.bottom || []).map((x) => (x === null || x === '' ? null : Number(x))) };
      const sum = (a) => a.reduce((s, x) => s + (Number(x) || 0), 0);
      totalsOut = {
        top: { R: sum(lineOut.top), H: manual.hits ? Number(manual.hits.top) || 0 : totals.top.H, E: manual.errors ? Number(manual.errors.top) || 0 : totals.top.E },
        bottom: { R: sum(lineOut.bottom), H: manual.hits ? Number(manual.hits.bottom) || 0 : totals.bottom.H, E: manual.errors ? Number(manual.errors.bottom) || 0 : totals.bottom.E },
      };
    }
    // 得点のみの記録（スコアなし・過去の試合など）
    if (game.score_mode === 'total') {
      const our = Number(game.final_our) || 0, opp = Number(game.final_opp) || 0;
      const ourTop = game.our_side === 'top';
      lineOut = { top: [], bottom: [] };
      totalsOut = { top: { R: ourTop ? our : opp, H: 0, E: 0 }, bottom: { R: ourTop ? opp : our, H: 0, E: 0 } };
    }
    const fieldNow = st.half === 'top' ? 'bottom' : 'top';
    return {
      rows,
      line: lineOut,
      totals: totalsOut,
      batting,
      pitching,
      fielding,
      fieldingPos,
      errLog,
      warnings,
      lineups: lu,
      current: { inning: st.inning, half: st.half, outs: st.outs, bases: st.bases, next: st.next, ended: st.ended, uraSkip: st.ended ? st.uraSkip || 0 : 0, nextBatterSlot: st.next[st.half], pitcher: currentPitcher(lu, fieldNow) },
    };
  }

  // メンバー表の検証
  function validateLineup(entries, useDh) {
    const errs = [];
    const order = entries.filter((e) => e.kind === 'order');
    const ids = entries.filter((e) => e.player_id && e.kind !== 'bench').map((e) => e.player_id);
    const bench = entries.filter((e) => e.kind === 'bench' && e.player_id).map((e) => e.player_id);
    const all = [...ids, ...bench];
    const dupIds = all.filter((x, i) => all.indexOf(x) !== i);
    if (dupIds.length) errs.push('同じ選手が重複しています');
    const pos = order.map((e) => e.position).filter((p) => p && p !== 'DH');
    const dupPos = pos.filter((x, i) => pos.indexOf(x) !== i);
    if (dupPos.length) errs.push('守備位置が重複しています: ' + [...new Set(dupPos)].map((p) => POS_LABEL[p] || p).join('、'));
    const dhCount = order.filter((e) => e.position === 'DH').length;
    const ex = entries.find((e) => e.kind === 'pitcher') || {};
    if (useDh) {
      if (dhCount !== 1) errs.push('DH制では打順にDHを1人設定してください');
      if (useDh === 'any') {
        if (!ex.player_id) errs.push('打順に入らない選手（DHが代わりに打つ選手）を選択してください');
        if (!ex.position) errs.push('打順に入らない選手の守備位置を選択してください');
        else if (pos.includes(ex.position)) errs.push(`守備位置が重複しています: ${POS_LABEL[ex.position] || ex.position}`);
      } else {
        if (order.some((e) => e.position === 'P')) errs.push('DHあり（投手）では投手は打順に入れず「先発投手」欄に設定します');
        if (!ex.player_id) errs.push('先発投手を選択してください');
      }
    } else if (dhCount) errs.push('DHを使う場合は「DHあり」にしてください');
    const filled = order.filter((e) => e.player_id).length;
    const all9 = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
    const have = useDh ? [...pos, ex.position || (useDh === 'any' ? '' : 'P')] : ex.player_id ? [...pos, ex.position || 'P'] : pos;
    const missingPos = filled === 9 ? all9.filter((p) => !have.includes(p)) : [];
    if (missingPos.length) errs.push('未設定の守備位置: ' + missingPos.map((p) => POS_LABEL[p]).join('、'));
    return errs;
  }

  // スコアブック風の短い表記（例：遊ゴロ、左安、中2、三振）
  const FIELD = { 1: '投', 2: '捕', 3: '一', 4: '二', 5: '三', 6: '遊', 7: '左', 8: '中', 9: '右' };
  const SUFFIX = { '1B': '安', '2B': '2', '3B': '3', HR: '本', GO: 'ゴロ', FO: '飛', LO: '直', DP: '併殺', SH: '犠打', SF: '犠飛', E: '失', FC: 'FC' };
  const PLAIN = { '1B': '安打', '2B': '二塁打', '3B': '三塁打', HR: '本塁打', K: '空振り三振', KL: '見逃し三振', KS: '振り逃げ', BB: '四球', IBB: '敬遠', HBP: '死球', GO: 'ゴロ', FO: 'フライ', LO: 'ライナー', DP: '併殺', SH: '犠打', SF: '犠飛', E: '失策', FC: 'Fielder’s Choice', INT: '打撃妨害' };
  // 表示を分ける：main（打席の結果）と extra（同じプレーの失策・暴投・捕逸）
  // 表示の札：主な結果（main）と、同時に起きた失策・暴投・捕逸（extra。複数は「・」でつなぐ）
  function labelParts(p) {
    if (!p) return { main: '', extra: '' };
    const rj = parseJson(p.runners, {}) || {};
    const exs = (Array.isArray(rj.EX) ? rj.EX : []).filter((x) => x && FIELD[x.f]).map((x) => `${FIELD[x.f]}失`);
    if (p.kind === 'runner') return { main: baseLabel(p), extra: exs.join('・') };
    const t = baseLabel(p);
    const i = t.indexOf('・');
    const main = i > 0 ? t.slice(0, i) : t;
    return { main, extra: [...(i > 0 ? [t.slice(i + 1)] : []), ...exs].join('・') };
  }
  function shortLabel(p) {
    const x = labelParts(p);
    return x.main + (x.extra ? `・${x.extra}` : '');
  }
  function baseLabel(p) {
    if (!p) return '';
    if (p.kind === 'runner') { const ap = (parseJson(p.runners, {}) || {}).AP; return ((RUNNER_EVENTS[p.result] || {}).label || '') + (ap ? `（${ap}球目）` : ''); }
    const f = String(p.fielders || '').split('-').filter(Boolean);
    const rj = parseJson(p.runners, {}) || {};
    // 失策は失策した選手の後ろに E（例 5-3E）。表示の先頭も失策した選手（一失）
    let ei = -1;
    if (p.result === 'E' && f.length > 1) ei = rj.EF && f.lastIndexOf(String(rj.EF)) >= 0 ? f.lastIndexOf(String(rj.EF)) : p.err_type === '捕球' ? f.length - 1 : p.err_type === '送球' ? f.length - 2 : 0;
    const first = FIELD[f[ei >= 0 ? ei : 0]];
    let t = first && SUFFIX[p.result] ? first + SUFFIX[p.result] : PLAIN[p.result] || '';
    if (f.length > 1) {
      t += `（${f.map((x, i) => (i === ei ? x + 'E' : x)).join('-')}）`;
    }
    const x = rj.X;
    if (x === 'E' && FIELD[rj.XE]) t += `・${FIELD[rj.XE]}失`;
    if (x === 'WP') t += '・暴投';
    else if (x === 'PB') t += '・捕逸';
    return t;
  }

  const api = { FIELD, shortLabel, labelParts, RESULTS, RUNNER_EVENTS, POSITIONS, POS_LABEL, POS_BY_NO, countAtEnd, replay, buildLineups, defaultDestinations, validateLineup, parseJson };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Engine = api;
})(typeof window !== 'undefined' ? window : globalThis);
