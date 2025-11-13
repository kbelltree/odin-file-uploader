const bcrypt = require('bcryptjs');
const prisma = require('../prisma/prisma');
const passport = require('passport');
const { validationResult } = require('express-validator');

function getSignUpForm(req, res) {
  return res.render('formSignUp', {
    message: null,
    errors: null,
    inputValues: null,
  });
}

async function createNewUser(req, res, next) {
  try {
    const { username, password } = req.body;
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).render('formSignUp', {
        message: null,
        errors: errors.array(),
        inputValues: username,
      });
    }
    const existingUser = await prisma.user.findUnique({
      where: { username },
    });
    if (existingUser) {
      return res.render('formSignUp', {
        message: `The username "${username}"is already taken.`,
        errors: null,
        inputValues: username,
      });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = await prisma.user.create({
      data: {
        username: username,
        password: hashedPassword,
      },
    });
    req.login(newUser, function (err) {
      if (err) {
        return next(err);
      }
      return res.redirect('/dashboard');
    });
  } catch (err) {
    console.error(`createNewUser error: ${err}`);
    return res.render('formSignUp', {
      message: 'Something went wrong.',
      errors: null,
      inputValues: null,
    });
  }
}

function getLogInForm(req, res) {
  return res.render('formLogIn');
}

const authenticateLocal = passport.authenticate('local', {
  failureRedirect: '/',
  successRedirect: '/dashboard',
});

function verifyAuthenticated(req, res, next) {
  if (!req.isAuthenticated()) {
    return res.redirect('/');
  }
  next();
}

function logOutUser(req, res, next) {
  req.logout((err) => {
    if (err) {
      return next(err);
    }
  });
  return res.redirect('/');
}

module.exports = {
  getSignUpForm,
  createNewUser,
  getLogInForm,
  authenticateLocal,
  verifyAuthenticated,
  logOutUser,
};
