// Oda özelliği "started": iki oyuncu oturunca true, rakip beklenirken false.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OnlineMatch, newRound } from '../game/js/net.js';

function fakeG(players) {
  const props = [];
  const listeners = {};
  const G = {
    props,
    on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return () => {}; },
    rooms: {
      inRoom: true, isHost: true, me: 'a', hostId: 'a', players, state: {}, info: null,
      setMyState() { return Promise.resolve(); },
      setState(k, v) { this.state[k] = v; return Promise.resolve(); },
      setProps(p) { props.push(p.started); return Promise.resolve(); },
      send() { return Promise.resolve(); },
    },
  };
  return G;
}

test('started: rakip beklenirken false, iki oyuncu oturunca true, rakip ayrılınca yine false', () => {
  const players = [{ id: 'a', name: 'A', connected: true }];
  const G = fakeG(players);
  const m = new OnlineMatch(G, {});
  m.start();
  assert.equal(m.match.waiting, true);
  assert.deepEqual(G.props, [false]);
  players.push({ id: 'b', name: 'B', connected: true });
  m.sync();
  assert.equal(m.match.waiting, false);
  assert.deepEqual(G.props, [false, true]);
  m.sync();
  assert.deepEqual(G.props, [false, true], 'değişmediyse yeniden yazılmaz');
  players.pop();
  // biten el ekranda kalsa bile tek oyuncu kaldıysa oda bekliyor sayılır
  G.rooms.state.match = { ...m.match, g: { ...m.match.g, result: { winner: 'X', line: [] } } };
  m.sync();
  assert.deepEqual(G.props, [false, true, false]);
  m.dispose();
});

test('started: host olmayan yazmaz', () => {
  const G = fakeG([{ id: 'a' }, { id: 'b' }]);
  G.rooms.isHost = false;
  G.rooms.state.match = newRound(null, G.rooms.players, 'classic');
  const m = new OnlineMatch(G, {});
  m.syncStarted();
  assert.deepEqual(G.props, []);
  m.dispose();
});
