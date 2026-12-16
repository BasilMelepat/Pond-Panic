// Offline practice mode: the exact same game rules as the server, running in the browser.
import { Game } from '../../shared/game.js';

export function startLocal(name, onState) {
  const you = 'me';
  const game = new Game({ hostId: you, settings: { fuse: 'auto', rounds: 3 } });
  game.addPlayer(you, name);
  game.addBot();
  game.addBot();
  game.addBot();

  let last = performance.now();
  const push = () => onState({ ...game.snapshot(), code: 'PRACTICE' }, you);
  push();
  const timer = setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    game.tick(dt);
    push();
  }, 33);

  return {
    kind: 'local',
    you,
    input: (i) => game.setInput(you, i),
    bump: () => game.bump(you),
    chat: null,
    settings: (s) => {
      game.updateSettings(s);
      push();
    },
    addBot: () => {
      game.addBot();
      push();
    },
    removeBot: (id) => {
      const p = game.players.get(id);
      if (p && p.bot && game.phase === 'lobby') game.removePlayer(id);
      push();
    },
    start: async () => {
      const ok = game.start();
      push();
      return ok ? { ok: true } : { ok: false, error: 'Add a bot first.' };
    },
    again: () => {
      if (game.phase === 'matchover') game.reset();
      push();
    },
    end: () => {
      game.endMatch();
      push();
    },
    leave: () => clearInterval(timer),
    close: () => clearInterval(timer),
  };
}
