'use strict';

let characters = [];
let currentActor = null;
let currentCharacter = null;
let murdererVote = null;
let hunterVotes = new Set();

const $ = id => document.getElementById(id);

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(id).classList.add('active');
}

function showError(msg) {
  const el = $('error-banner');
  el.textContent = msg;
  el.classList.add('visible');
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function hideError() {
  $('error-banner').classList.remove('visible');
}

function buildCard(char) {
  const card = document.createElement('div');
  card.className = 'char-card';
  card.dataset.character = char.character;

  const photoDiv = document.createElement('div');
  photoDiv.className = 'card-photo';

  if (char.photo) {
    const img = document.createElement('img');
    img.src = char.photo;
    img.alt = char.character;
    img.loading = 'lazy';
    photoDiv.appendChild(img);
  } else {
    const placeholder = document.createElement('div');
    placeholder.className = 'no-photo';
    placeholder.textContent = '👤';
    photoDiv.appendChild(placeholder);
  }

  const info = document.createElement('div');
  info.className = 'card-info';
  info.innerHTML = `<div class="card-character">${char.character}</div><div class="card-actor">${char.actor}</div>`;

  card.appendChild(photoDiv);
  card.appendChild(info);
  return card;
}

function renderGrids() {
  const mGrid = $('murderer-grid');
  const hGrid = $('hunter-grid');
  mGrid.innerHTML = '';
  hGrid.innerHTML = '';

  characters.forEach(char => {
    const mCard = buildCard(char);
    mCard.addEventListener('click', () => onMurdererClick(char.character));
    mGrid.appendChild(mCard);

    const hCard = buildCard(char);
    hCard.addEventListener('click', () => onHunterClick(char.character));
    hGrid.appendChild(hCard);
  });

  syncState();
}

function cardFor(grid, characterName) {
  return grid.querySelector(`.char-card[data-character="${CSS.escape(characterName)}"]`);
}

function syncState() {
  const mGrid = $('murderer-grid');
  const hGrid = $('hunter-grid');

  // Reset all card states
  mGrid.querySelectorAll('.char-card').forEach(c => {
    c.classList.remove('selected-murderer', 'selected-hunter', 'disabled');
  });
  hGrid.querySelectorAll('.char-card').forEach(c => {
    c.classList.remove('selected-murderer', 'selected-hunter', 'disabled');
  });

  // Apply murderer selection
  if (murdererVote) {
    const mCard = cardFor(mGrid, murdererVote);
    if (mCard) mCard.classList.add('selected-murderer');
    // Disable the murderer in hunter grid
    const hCard = cardFor(hGrid, murdererVote);
    if (hCard) hCard.classList.add('disabled');
  }

  // Apply hunter selections
  hunterVotes.forEach(h => {
    const hCard = cardFor(hGrid, h);
    if (hCard) hCard.classList.add('selected-hunter');
    // Disable each hunter in murderer grid
    const mCard = cardFor(mGrid, h);
    if (mCard) mCard.classList.add('disabled');
  });

  // If hunters at max, disable remaining unselected hunter cards
  if (hunterVotes.size >= 3) {
    hGrid.querySelectorAll('.char-card').forEach(c => {
      if (!c.classList.contains('selected-hunter') && !c.classList.contains('disabled')) {
        c.classList.add('disabled');
      }
    });
  }

  // Update counter
  const counter = $('hunter-counter');
  counter.textContent = `${hunterVotes.size} / 3 hunters selected`;
  if (hunterVotes.size >= 3) {
    counter.classList.add('complete');
    counter.textContent = '3 / 3 hunters selected ✓';
  } else {
    counter.classList.remove('complete');
  }

  // Update submit button
  $('submit-btn').disabled = !(murdererVote && hunterVotes.size === 3);
}

function onMurdererClick(characterName) {
  if (hunterVotes.has(characterName)) return; // disabled by hunter selection

  if (murdererVote === characterName) {
    murdererVote = null; // deselect
  } else {
    murdererVote = characterName;
  }
  hideError();
  syncState();
}

function onHunterClick(characterName) {
  if (characterName === murdererVote) return; // disabled by murderer selection

  if (hunterVotes.has(characterName)) {
    hunterVotes.delete(characterName);
  } else {
    if (hunterVotes.size >= 3) return;
    hunterVotes.add(characterName);
  }
  hideError();
  syncState();
}

async function submitVotes() {
  $('submit-btn').disabled = true;
  $('submit-btn').textContent = 'Submitting…';

  try {
    const res = await fetch('/api/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        voter: currentActor,
        murderer: murdererVote,
        hunters: Array.from(hunterVotes),
      }),
    });

    if (res.status === 409) {
      showError('It looks like you have already voted. Each player can only vote once.');
      $('submit-btn').disabled = false;
      $('submit-btn').textContent = 'Submit My Votes';
      return;
    }

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showError(data.error || 'Something went wrong. Please try again.');
      $('submit-btn').disabled = false;
      $('submit-btn').textContent = 'Submit My Votes';
      return;
    }

    $('confirm-actor').textContent = currentActor;
    showScreen('screen-confirm');
  } catch (err) {
    showError('Network error. Please check your connection and try again.');
    $('submit-btn').disabled = false;
    $('submit-btn').textContent = 'Submit My Votes';
  }
}

async function init() {
  const res = await fetch('/api/characters');
  characters = await res.json();

  const select = $('actor-select');
  [...characters]
    .sort((a, b) => a.actor.localeCompare(b.actor))
    .forEach(char => {
      const opt = document.createElement('option');
      opt.value = char.actor;
      opt.textContent = `${char.actor}  (${char.character})`;
      select.appendChild(opt);
    });

  select.addEventListener('change', () => {
    $('begin-btn').disabled = !select.value;
  });

  $('begin-btn').addEventListener('click', () => {
    const chosen = select.value;
    if (!chosen) return;
    currentActor = chosen;
    const charData = characters.find(c => c.actor === chosen);
    currentCharacter = charData ? charData.character : '';
    $('voter-display').textContent = currentActor;
    $('character-display').textContent = currentCharacter;
    murdererVote = null;
    hunterVotes = new Set();
    renderGrids();
    showScreen('screen-vote');
    window.scrollTo(0, 0);
  });

  $('submit-btn').addEventListener('click', submitVotes);
}

init();
