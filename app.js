require('dotenv').config();
const express = require('express');
const path = require('node:path');
const expressSession = require('express-session');
const multer = require('multer');
const prisma = require('./prisma/prisma');
const { PrismaSessionStore } = require('@quixo3/prisma-session-store');
const passport = require('passport');
const LocalStrategy = require('passport-local').Strategy;
const bcrypt = require('bcryptjs');
const index = require('./routes/index');
const uploadRouter = require('./routes/upload');
const folderRouter = require('./routes/folder');
const methodOverride = require('method-override');
const helmet = require('helmet');

// Comment this out on development and production simulation phase
// if (process.env.NODE_ENV !== 'production') {
//   require('dotenv').config();
// }

const app = express();

// Web vulnerabilities measure
app.use(helmet({ contentSecurityPolicy: false }));

app.use(express.static(path.join(__dirname, 'public')));
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));

app.use(methodOverride('_method'));

// For development only - this is to retrieve actual files stored in the local '/uploads'
if (process.env.NODE_ENV === 'development') {
  app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
}

app.use(
  expressSession({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000 },
    store: new PrismaSessionStore(prisma, {
      checkPeriod: 2 * 60 * 1000,
    }),
  })
);

app.use(passport.session());

passport.use(
  new LocalStrategy(async (username, password, done) => {
    try {
      const user = await prisma.user.findUnique({
        where: {
          username: username,
        },
      });
      if (!user) {
        return done(null, false, { message: 'Incorrect username' });
      }
      const match = await bcrypt.compare(password, user.password);
      if (!match) {
        return done(null, false, { message: 'Incorrect password' });
      }
      return done(null, user);
    } catch (err) {
      return done(err);
    }
  })
);

passport.serializeUser((user, done) => {
  done(null, user.id);
});

passport.deserializeUser(async (id, done) => {
  try {
    const user = await prisma.user.findUnique({
      where: {
        id: id,
      },
    });
    done(null, user);
  } catch (err) {
    done(err);
  }
});

app.use((req, res, next) => {
  res.locals.currentUser = req.user;
  next();
});

app.use('/folder', folderRouter);
app.use('/upload', uploadRouter);
app.use('/', index);

app.use((req, res, next) => {
  return res.status(404).json({ error: '404 - Page Not Found.' });
});

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    console.error(err.stack);

    return res.status(400).json({
      message: err.message,
      code: err.code,
    });

    // Catch fileFilter error that MulterError does not catch
  } else if (err) {
    return res.json({
      message: err.message,
    });
  }
  next();
});

app.use((err, req, res, next) => {
  return res.status(500).json({ error: '500 - Something went wrong.' });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`File Uploader - listening on port ${PORT}`);
});
