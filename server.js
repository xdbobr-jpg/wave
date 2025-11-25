const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Настройка хранилища
const dbFile = './wave.db';
const db = new sqlite3.Database(dbFile);
const upload = multer({ dest: 'public/uploads/' });

app.use(express.static('public'));
app.use(express.json());

// Инициализация БД
db.serialize(() => {
  db.run("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT UNIQUE, password TEXT)");
  db.run("CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, from_user TEXT, to_user TEXT, type TEXT, content TEXT, timestamp DATETIME DEFAULT CURRENT_TIMESTAMP)");
});

// API
app.post('/register', (req, res) => {
  const { username, password } = req.body;
  db.run("INSERT INTO users (username, password) VALUES (?, ?)", [username, password], function(err) {
    if (err) return res.json({ success: false, error: "Имя занято системой Wave." });
    res.json({ success: true });
  });
});

app.post('/login', (req, res) => {
  const { username, password } = req.body;
  db.get("SELECT * FROM users WHERE username = ? AND password = ?", [username, password], (err, row) => {
    if (row) res.json({ success: true, username: row.username });
    else res.json({ success: false, error: "Неверные данные доступа." });
  });
});

app.post('/upload', upload.single('image'), (req, res) => {
  if(req.file) {
    res.json({ success: true, filename: req.file.filename });
  } else {
    res.json({ success: false });
  }
});

// Сокеты
io.on('connection', (socket) => {
  socket.on('join', (username) => {
    socket.join(username);
    socket.username = username;
    // Отправляем список пользователей (грубый метод для демо)
    db.all("SELECT username FROM users", [], (err, rows) => {
      io.emit('user_list', rows.map(r => r.username));
    });
  });

  socket.on('send_msg', (data) => {
    const { to, content, type } = data;
    db.run("INSERT INTO messages (from_user, to_user, type, content) VALUES (?, ?, ?, ?)", [socket.username, to, type, content]);
    io.to(to).emit('new_msg', { from: socket.username, content, type });
    io.to(socket.username).emit('new_msg', { from: socket.username, content, type }); // Себе тоже
  });
});

// Создаем папку для картинок если нет
if (!fs.existsSync('public/uploads')){
    fs.mkdirSync('public/uploads', { recursive: true });
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Wave Protocol Active on port ${PORT}`);
});