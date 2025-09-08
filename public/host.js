const backendUrl = (window.BACKEND_URL && window.BACKEND_URL.trim()) || undefined;
const socket = backendUrl ? io(backendUrl) : io();
const $ = (id) => document.getElementById(id);

const setup = $('setup');
const codeWrap = $('codeWrap');
const codeEl = $('code');
const wordsInput = $('words');
const teamsEl = $('teams');
const startBtn = $('start');
const loadMoviesBtn = $('loadMovies');
const lobby = $('lobby');
const round = $('round');
const turnTeam = $('turnTeam');
const wordEl = $('word');
const nextBtn = $('next');
const hostUrl = $('hostUrl');

hostUrl.textContent = `${location.origin}/mobile.html`;

// Try to claim an existing game if host refreshed
window.addEventListener('load', () => {
  const saved = localStorage.getItem('hostCode');
  if (saved) {
    socket.emit('host:claim', { code: saved });
  }
});

loadMoviesBtn.onclick = () => {
  if (Array.isArray(window.DEFAULT_MOVIES)) {
    wordsInput.value = window.DEFAULT_MOVIES.join('\n');
  }
};

$('create').onclick = () => {
  const words = wordsInput.value
    .split(/\n|\r/)
    .map((w) => w.trim())
    .filter(Boolean);
  socket.emit('host:create', { words });
};

socket.on('host:created', ({ code }) => {
  localStorage.setItem('hostCode', code);
  setup.classList.add('hidden');
  lobby.classList.remove('hidden');
  codeWrap.classList.remove('hidden');
  codeEl.textContent = code;
});

socket.on('host:state', ({ code, teams, started, currentIndex }) => {
  // Shown after claim or on state sync
  localStorage.setItem('hostCode', code);
  setup.classList.add('hidden');
  lobby.classList.remove('hidden');
  codeWrap.classList.remove('hidden');
  codeEl.textContent = code;
  renderTeams(teams);
  startBtn.disabled = teams.length === 0 || started;
  if (started) {
    lobby.classList.add('hidden');
    round.classList.remove('hidden');
    const team = teams[currentIndex];
    turnTeam.textContent = team?.name || `Команда ${currentIndex + 1}`;
    wordEl.textContent = 'Ожидание команды...';
  }
});

function renderTeams(teams) {
  teamsEl.innerHTML = '';
  teams.forEach((t) => {
    const div = document.createElement('div');
    div.className = 'team';
    div.innerHTML = `<h3>${t.name}</h3><p>${t.players.length} игрок(а)</p>`;
    teamsEl.appendChild(div);
  });
}

socket.on('host:teams', ({ teams }) => {
  renderTeams(teams);
  startBtn.disabled = teams.length === 0;
});

startBtn.onclick = () => {
  socket.emit('host:start', { code: codeEl.textContent.trim() });
};

socket.on('game:started', () => {
  lobby.classList.add('hidden');
  round.classList.remove('hidden');
});

socket.on('host:turn', ({ team, teamIndex }) => {
  turnTeam.textContent = team?.name || `Команда ${teamIndex + 1}`;
  wordEl.textContent = 'Ожидание команды...';
});

socket.on('host:word', ({ word }) => {
  wordEl.textContent = word;
});

nextBtn.onclick = () => {
  socket.emit('host:next', { code: codeEl.textContent.trim() });
};

socket.on('host:deck:empty', () => {
  wordEl.textContent = 'Слова закончились!';
});
