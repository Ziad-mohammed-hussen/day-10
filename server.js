
const express = require('express');
const path = require('path');
const fs = require('fs').promises;
const bodyParser = require('body-parser');
const session = require('express-session');

const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const STUDENTS_FILE = path.join(DATA_DIR, 'students.json');

async function readJSON(file) {
  try {
    const raw = await fs.readFile(file, 'utf-8');
    return JSON.parse(raw || '[]');
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function writeJSON(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2), 'utf-8');
}

function nextId(items) {
  if (!Array.isArray(items) || items.length === 0) return 1;
  return items.reduce((max, it) => (it.id > max ? it.id : max), 0) + 1;
}

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.static(path.join(__dirname, 'public')));
app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());

app.use(
  session({
    secret: 'dev-secret',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true },
  })
);

function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  return res.redirect('/login');
}

app.get('/login', (req, res) => {
  return res.render('login', { message: null });
});

app.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.render('login', { message: 'Invalid username or password' });
    }

    const users = await readJSON(USERS_FILE);
    const user = users.find(
      (u) => String(u.username) === String(username) && String(u.password) === String(password)
    );

    if (!user) {
      return res.render('login', { message: 'Invalid username or password' });
    }

    req.session.user = {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      email: user.email,
    };

    return res.render('index', { user: req.session.user, page: 'home' });
  } catch (err) {
    console.error('POST /login error', err);
    return res.render('login', { message: 'An unexpected error occurred' });
  }
});

app.get('/register', (req, res) => {
  return res.render('register', { message: null });
});

app.post('/register', async (req, res) => {
  try {
    const { username, password, fullName, email, role } = req.body || {};

    if (!username || !password || !fullName || !email || !role) {
      return res.render('register', { message: 'All fields are required' });
    }

    const users = await readJSON(USERS_FILE);

    const exists = users.some((u) => String(u.username).toLowerCase() === String(username).toLowerCase());
    if (exists) {
      return res.render('register', { message: 'Username already exists' });
    }

    const newUser = {
      id: nextId(users),
      username,
      password,
      fullName,
      email,
      role,
    };

    users.push(newUser);
    await writeJSON(USERS_FILE, users);

    req.session.user = {
      id: newUser.id,
      username: newUser.username,
      fullName: newUser.fullName,
      role: newUser.role,
      email: newUser.email,
    };

    return res.render('index', { user: req.session.user, page: 'home' });
  } catch (err) {
    console.error('POST /register error', err);
    return res.render('register', { message: 'Error while registering user' });
  }
});

app.get('/logout', (req, res) => {
  req.session.destroy(() => {
    return res.render('login', { message: 'Logged out successfully' });
  });
});

app.get('/add-student', requireAuth, (req, res) => {
  return res.render('add-student', { page: 'add-student', message: null, user: req.session.user || null });
});

app.post('/add-student', requireAuth, async (req, res) => {
  try {
    const { firstName, lastName, email, age, course, status } = req.body || {};

    if (!firstName || !lastName || !email || !age || !course || !status) {
      return res.render('add-student', {
        page: 'add-student',
        message: 'Error adding student, please try again',
        user: req.session.user || null,
      });
    }

    const students = await readJSON(STUDENTS_FILE);

    const newStudent = {
      id: nextId(students),
      firstName,
      lastName,
      email,
      age: Number(age),
      course,
      status,
    };

    students.push(newStudent);
    await writeJSON(STUDENTS_FILE, students);

    return res.render('add-student', {
      page: 'add-student',
      message: 'Student added successfully',
      user: req.session.user || null,
    });
  } catch (err) {
    console.error('POST /add-student error', err);
    return res.render('add-student', {
      page: 'add-student',
      message: 'Error adding student, please try again',
      user: req.session.user || null,
    });
  }
});

app.get('/students', requireAuth, async (req, res) => {
  try {
    const students = await readJSON(STUDENTS_FILE);
    const light = students.map((s) => ({ firstName: s.firstName, lastName: s.lastName, email: s.email }));
    return res.render('view-students', { students: light, user: req.session.user || null });
  } catch (err) {
    console.error('GET /students error', err);
    return res.render('error', { message: 'Failed to load students' });
  }
});

app.get('/users', requireAuth, async (req, res) => {
  try {
    const users = await readJSON(USERS_FILE);
    const light = users.map((u) => ({ id: u.id, username: u.username, fullName: u.fullName, email: u.email }));
    return res.render('manage-users', { users: light, user: req.session.user || null });
  } catch (err) {
    console.error('GET /users error', err);
    return res.render('error', { message: 'Failed to load users' });
  }
});

app.post('/delete-user/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const users = await readJSON(USERS_FILE);
    const idx = users.findIndex((u) => Number(u.id) === id);

    if (idx === -1) {
      return res.status(404).json({ message: 'id not found' });
    }

    users.splice(idx, 1);
    await writeJSON(USERS_FILE, users);

    return res.redirect('/users');
  } catch (err) {
    console.error('POST /delete-user/:id error', err);
    return res.status(500).json({ message: 'unexpected error' });
  }
});

app.get('/edit-student/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const students = await readJSON(STUDENTS_FILE);
    const student = students.find((s) => Number(s.id) === id);

    if (!student) {
      return res.render('error', { message: 'Student not found' });
    }

    return res.render('edit-student', { page: 'edit-student', message: null, student, user: req.session.user || null });
  } catch (err) {
    console.error('GET /edit-student/:id error', err);
    return res.render('error', { message: 'Failed to load student' });
  }
});

app.post('/edit-student/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { firstName, lastName, email, age, course, status } = req.body || {};

    const students = await readJSON(STUDENTS_FILE);
    const idx = students.findIndex((s) => Number(s.id) === id);

    if (idx === -1) {
      return res.render('error', { message: 'Student not found' });
    }

    const current = students[idx];
    students[idx] = {
      ...current,
      firstName: firstName ?? current.firstName,
      lastName: lastName ?? current.lastName,
      email: email ?? current.email,
      age: age !== undefined ? Number(age) : current.age,
      course: course ?? current.course,
      status: status ?? current.status,
    };

    await writeJSON(STUDENTS_FILE, students);

    return res.render('edit-student', {
      page: 'edit-student',
      message: 'Student updated successfully',
      student: students[idx],
      user: req.session.user || null,
    });
  } catch (err) {
    console.error('POST /edit-student/:id error', err);
    return res.render('edit-student', { page: 'edit-student', message: 'Error updating student', student: null, user: req.session.user || null });
  }
});

app.post('/delete-student/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const students = await readJSON(STUDENTS_FILE);
    const idx = students.findIndex((s) => Number(s.id) === id);

    if (idx === -1) {
      return res.status(404).json({ message: 'id not found' });
    }

    students.splice(idx, 1);
    await writeJSON(STUDENTS_FILE, students);

    return res.redirect('/students');
  } catch (err) {
    console.error('POST /delete-student/:id error', err);
    return res.status(500).json({ message: 'unexpected error' });
  }
});

app.get('/', (req, res) => {
  if (req.session && req.session.user) {
    return res.render('index', { user: req.session.user, page: 'home' });
  }
  return res.redirect('/login');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port 3000 ...........`);
});
