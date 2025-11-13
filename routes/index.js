const { Router } = require('express');
const formValidation = require('../middlewares/formValidation');
const authController = require('../controllers/authController');
const fileController = require('../controllers/fileController');

const index = Router();

index.get(
  '/details/:id',
  authController.verifyAuthenticated,
  process.env.NODE_ENV === 'production'
    ? fileController.getFileDetailsProd
    : fileController.getFileDetailsDev
);

index.get(
  '/dashboard',
  authController.verifyAuthenticated,
  fileController.getDashboard
);

index.get('/sign-up', authController.getSignUpForm);
index.post(
  '/sign-up',
  formValidation.validateUserName,
  formValidation.validatePassword,
  authController.createNewUser
);

index.post('/log-out', authController.logOutUser);

index.get('/', authController.getLogInForm);
index.post('/', authController.authenticateLocal);

module.exports = index;
