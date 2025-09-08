import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import { customAlphabet } from 'nanoid';

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

const nanoid = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 4);

// In-memory game state (simple, for local/one-session usage)
const games = new Map();

function makeDeck(list) {
  // Shuffle copy
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function findGameBySocketId(socketId) {
  for (const game of games.values()) {
    for (let i = 0; i < game.teams.length; i++) {
      if (game.teams[i].players.some((p) => p.id === socketId)) {
        return { game, teamIndex: i };
      }
    }
  }
  return { game: null, teamIndex: -1 };
}

function emitHostState(game) {
  io.to(game.hostId).emit('host:state', {
    code: game.code,
    teams: game.teams.map((t) => ({ name: t.name, players: t.players.map((p) => ({ id: p.id })) })),
    started: game.started,
    currentIndex: game.currentIndex,
  });
}

io.on('connection', (socket) => {
  // Host creates a new game
  socket.on('host:create', ({ words }) => {
    const code = nanoid();
    const game = {
      code,
      hostId: socket.id,
      teams: [],
      started: false,
      currentIndex: -1,
      currentWord: null,
      deck: makeDeck(words || []),
      used: new Set(),
      drawerSocketId: null,
    };
    games.set(code, game);
    socket.join(code);
    socket.emit('host:created', { code });
  });

  // Host claims an existing game by code (after refresh)
  socket.on('host:claim', ({ code }) => {
    const game = games.get(String(code).toUpperCase());
    if (!game) return;
    game.hostId = socket.id; // move host to new socket
    socket.join(game.code);
    emitHostState(game);
  });

  // Player joins by code with team name
  socket.on('player:join', ({ code, teamName }) => {
    const game = games.get(String(code).toUpperCase());
    if (!game) {
      socket.emit('player:join:error', { message: 'Игра не найдена' });
      return;
    }
    if (game.started) {
      socket.emit('player:join:error', { message: 'Игра уже началась' });
      return;
    }
    let team = game.teams.find((t) => t.name.toLowerCase() === String(teamName).trim().toLowerCase());
    if (!team) {
      team = { name: String(teamName).trim() || `Team ${game.teams.length + 1}`, players: [] };
      game.teams.push(team);
    }
    team.players.push({ id: socket.id });
    socket.join(game.code);
    socket.emit('player:joined', { code: game.code, team });
    io.to(game.hostId).emit('host:teams', { teams: game.teams });
  });

  // Host starts the game
  socket.on('host:start', ({ code }) => {
    const game = games.get(String(code).toUpperCase());
    if (!game || socket.id !== game.hostId) return;
    if (game.teams.length === 0) return;
    game.started = true;
    game.currentIndex = 0;
    game.currentWord = null;
    io.to(code).emit('game:started');
    io.to(game.hostId).emit('host:turn', { teamIndex: game.currentIndex, team: game.teams[game.currentIndex] });
    // notify current team that it's their turn
    const team = game.teams[game.currentIndex];
    team.players.forEach((p) => io.to(p.id).emit('team:yourTurn'));
  });

  // Team triggers showing a word on their phones
  socket.on('player:showWord', () => {
    const { game, teamIndex } = findGameBySocketId(socket.id);
    if (!game) return;
    if (!game.started) return;
    if (teamIndex !== game.currentIndex) return; // only current team can reveal

    // If already revealed this turn, re-send
    if (game.currentWord) {
      const team = game.teams[game.currentIndex];
      team.players.forEach((p) => io.to(p.id).emit('player:word', { word: game.currentWord }));
      return;
    }

    // find next unused word
    let word = null;
    while (game.deck.length) {
      const candidate = game.deck.pop();
      if (!game.used.has(candidate)) {
        word = candidate;
        game.used.add(candidate);
        break;
      }
    }
    if (!word) {
      const team = game.teams[game.currentIndex];
      team.players.forEach((p) => io.to(p.id).emit('team:deck:empty'));
      io.to(game.hostId).emit('host:deck:empty');
      return;
    }

    game.currentWord = word;
    const team = game.teams[game.currentIndex];
    team.players.forEach((p) => io.to(p.id).emit('player:word', { word }));
    // Optionally reveal to host as well: comment out next line if host should not see the word
    // io.to(game.hostId).emit('host:word', { word });
  });

  // Host marks round as next, then advances turn
  socket.on('host:next', ({ code }) => {
    const game = games.get(String(code).toUpperCase());
    if (!game || socket.id !== game.hostId) return;
    if (!game.started) return;

    game.currentWord = null;
    game.currentIndex = (game.currentIndex + 1) % game.teams.length;
    io.to(game.hostId).emit('host:turn', { teamIndex: game.currentIndex, team: game.teams[game.currentIndex] });
    const team = game.teams[game.currentIndex];
    team.players.forEach((p) => io.to(p.id).emit('team:yourTurn'));
  });

  socket.on('disconnect', () => {
    // Clean up: if host disconnects, end game; remove players from teams
    for (const [code, game] of games) {
      if (socket.id === game.hostId) {
        io.to(code).emit('game:ended');
        games.delete(code);
        continue;
      }
      for (const team of game.teams) {
        const idx = team.players.findIndex((p) => p.id === socket.id);
        if (idx !== -1) {
          team.players.splice(idx, 1);
        }
      }
      io.to(game.hostId).emit('host:teams', { teams: game.teams });
    }
  });
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Server listening on http://localhost:${port}`));
