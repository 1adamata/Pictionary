const backendUrl = (window.BACKEND_URL && window.BACKEND_URL.trim()) || undefined;
const socket = backendUrl ? io(backendUrl) : io();
const $ = (id) => document.getElementById(id);

const joinBox = $('join');
const joined = $('joined');
const play = $('play');
const turnActions = $('turnActions');

function tryRejoin() {
  const savedCode = localStorage.getItem('gameCode');
  const savedTeam = localStorage.getItem('teamName');
  if (savedCode && savedTeam) {
    socket.emit('player:join', { code: savedCode, teamName: savedTeam });
  }
}

window.addEventListener('load', tryRejoin);

$('joinBtn').onclick = () => {
  const code = $('code').value.trim().toUpperCase();
  const teamName = $('team').value.trim();
  localStorage.setItem('gameCode', code);
  localStorage.setItem('teamName', teamName);
  socket.emit('player:join', { code, teamName });
};

socket.on('player:join:error', ({ message }) => {
  alert(message || 'Ошибка входа');
});

socket.on('player:joined', ({ code, team }) => {
  joinBox.style.display = 'none';
  joined.style.display = 'block';
  $('teamName').textContent = team.name;
});

socket.on('game:started', () => {
  // waiting for team turn
});

socket.on('team:yourTurn', () => {
  // Allow revealing the word
  turnActions.style.display = 'block';
});

$('playerShowWord').onclick = () => {
  socket.emit('player:showWord');
};

socket.on('player:word', ({ word }) => {
  joined.style.display = 'none';
  play.style.display = 'block';
  $('word').textContent = word;
  turnActions.style.display = 'none';
});

socket.on('team:deck:empty', () => {
  alert('Слова закончились!');
});
