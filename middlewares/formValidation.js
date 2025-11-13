const { body } = require('express-validator');

const validateUserName = [
  body('username')
    .trim()
    .notEmpty()
    .isLength({ max: 15 })
    .withMessage('Username can not be empty, within 15 characters.'),
];

const validatePassword = [
  body('password').trim().notEmpty().withMessage('Password cannot be empty.'),
  body('confirmPassword').custom((value, { req }) => {
    if (value !== req.body.password) {
      throw new Error('Password confirmation does not match the password.');
    }
    return true;
  }),
];

const validateFolderSelection = [body('targetFolderId').trim().notEmpty()];

module.exports = {
  validateUserName,
  validatePassword,
  validateFolderSelection,
};
