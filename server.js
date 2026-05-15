const express = require('express');
const cookieParser = require('cookie-parser');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = 'monster1838';
const SESSION_SECRET = 'mc1838xsecret';

// Maps character name (from CSV) → actual filename in Photos/
// The Fiona filename uses a Unicode curly apostrophe (U+2019), unlike the CSV which has a straight apostrophe.
const PHOTO_MAP = {
  'Big Frank': 'Big Frank.JPG',
  'Bogrot': 'Bogrot.png',
  'Chloe Crypt': 'ChloeCrypt.JPG',
  'Count Dracula': 'CountDracula.png',
  'Der Kinderlumper': 'Der Kinderlumper .JPG',
  'Dr. Victoria Frankenstein': 'Dr. Victoria Frankenstein.jpg',
  'Edgar Wallen Dracula': 'Edgar Wallen Dracula.JPG',
  "Fiona O'Clover": "Fiona O’Clover.JPG",
  'Groopius Gooze': 'Groopius Gooze.JPG',
  'Jack Griffin': 'Jack Griffin.JPG',
  'Janice Stein': 'Janice Stein.JPG',
  'Jose Muerto': 'Jose Muerto.JPG',
  'Khufu': 'Khufu.png',
  'Luciana Dracula': 'Luciana Dracula.JPG',
  'Millie Bea': 'Millie Bea.JPG',
  'Sasquatch': 'Sasquatch.JPG',
  'Shrek Shrek': 'Shrek.JPG',
  'Sulley': 'Sulley.JPG',
};

const PHOTOS_DIR = path.resolve(__dirname, 'Photos');
const CONTENT_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' };

const csvContent = fs.readFileSync('./PlayersAndCharacters.csv', 'utf8');
const characters = csvContent.trim().split('\n').slice(1).map(line => {
  const commaIdx = line.indexOf(',');
  const actor = line.slice(0, commaIdx).trim();
  const character = line.slice(commaIdx + 1).trim();
  const photoFile = PHOTO_MAP[character] || null;
  return {
    actor,
    character,
    photoFile,
    photo: photoFile ? `/api/photo?actor=${encodeURIComponent(actor)}` : null,
  };
});

const VOTES_FILE = './votes.json';
let votes = {};
if (fs.existsSync(VOTES_FILE)) {
  try {
    votes = JSON.parse(fs.readFileSync(VOTES_FILE, 'utf8'));
  } catch (e) {
    votes = {};
  }
}

function saveVotes() {
  fs.writeFileSync(VOTES_FILE, JSON.stringify(votes, null, 2));
}

const validActors = new Set(characters.map(c => c.actor));
const validCharacters = new Set(characters.map(c => c.character));

app.use(express.json());
app.use(cookieParser(SESSION_SECRET));
app.use(express.static(path.join(__dirname, 'public')));

// Serve character photos by actor name — avoids URL encoding issues with special filename chars
app.get('/api/photo', (req, res) => {
  const char = characters.find(c => c.actor === req.query.actor);
  if (!char || !char.photoFile) return res.status(404).end();
  const filepath = path.resolve(PHOTOS_DIR, char.photoFile);
  if (!filepath.startsWith(PHOTOS_DIR)) return res.status(403).end();
  const ext = path.extname(char.photoFile).toLowerCase();
  res.setHeader('Content-Type', CONTENT_TYPES[ext] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  fs.createReadStream(filepath)
    .on('error', () => { if (!res.headersSent) res.status(404).end(); })
    .pipe(res);
});

app.get('/api/characters', (req, res) => {
  res.json(characters.map(({ photoFile, ...rest }) => rest));
});

app.post('/api/vote', (req, res) => {
  const { voter, murderer, hunters } = req.body || {};

  if (!voter || !validActors.has(voter)) {
    return res.status(400).json({ error: 'Invalid voter name' });
  }
  if (!murderer || !validCharacters.has(murderer)) {
    return res.status(400).json({ error: 'Invalid murderer selection' });
  }
  if (!Array.isArray(hunters) || hunters.length !== 3) {
    return res.status(400).json({ error: 'Must select exactly 3 hunters' });
  }
  const uniqueHunters = new Set(hunters);
  if (uniqueHunters.size !== 3) {
    return res.status(400).json({ error: 'Hunters must be unique' });
  }
  for (const h of hunters) {
    if (!validCharacters.has(h)) {
      return res.status(400).json({ error: `Invalid hunter: ${h}` });
    }
  }
  if (uniqueHunters.has(murderer)) {
    return res.status(400).json({ error: 'Murderer cannot also be a hunter' });
  }
  if (votes[voter]) {
    return res.status(409).json({ error: 'already_voted' });
  }

  votes[voter] = { murderer, hunters, timestamp: new Date().toISOString() };
  saveVotes();
  res.json({ success: true });
});

app.post('/api/admin/login', (req, res) => {
  if (!req.body || req.body.password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Wrong password' });
  }
  res.cookie('adminSession', 'authenticated', {
    httpOnly: true,
    signed: true,
    maxAge: 86400000,
  });
  res.json({ success: true });
});

app.post('/api/admin/logout', (req, res) => {
  res.clearCookie('adminSession');
  res.json({ success: true });
});

app.post('/api/admin/reset', (req, res) => {
  if (req.signedCookies.adminSession !== 'authenticated') {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  votes = {};
  saveVotes();
  res.json({ success: true });
});

app.get('/api/admin/results', (req, res) => {
  if (req.signedCookies.adminSession !== 'authenticated') {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const murdererTally = {};
  const hunterTally = {};
  const breakdown = [];

  for (const [voter, vote] of Object.entries(votes)) {
    murdererTally[vote.murderer] = (murdererTally[vote.murderer] || 0) + 1;
    for (const h of vote.hunters) {
      hunterTally[h] = (hunterTally[h] || 0) + 1;
    }
    breakdown.push({ voter, murderer: vote.murderer, hunters: vote.hunters, timestamp: vote.timestamp });
  }

  res.json({
    totalVoters: Object.keys(votes).length,
    totalPlayers: characters.length,
    murdererTally,
    hunterTally,
    breakdown,
  });
});

app.listen(PORT, () => {
  console.log(`\nMonsterCon 1838 voting server running on http://localhost:${PORT}`);
  console.log(`Admin results at http://localhost:${PORT}/results.html`);
  console.log(`\nLoaded ${characters.length} characters from CSV.\n`);
});
