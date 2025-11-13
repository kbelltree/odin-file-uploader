const { Router } = require('express');
const formValidation = require('../middlewares/formValidation');
const authController = require('../controllers/authController');
const fileController = require('../controllers/fileController');

const folderRouter = Router();

folderRouter.post(
  '/add-files',
  authController.verifyAuthenticated,
  formValidation.validateFolderSelection,
  fileController.addFilesToFolder
);

folderRouter.get(
  '/add-folder',
  authController.verifyAuthenticated,
  fileController.getAddFolderForm
);
folderRouter.post(
  '/add-folder',
  authController.verifyAuthenticated,
  fileController.createNewFolder
);

folderRouter.get(
  '/update-name/:folderId',
  authController.verifyAuthenticated,
  fileController.getUpdateFolderForm
);
folderRouter.put(
  '/update-name/:folderId',
  authController.verifyAuthenticated,
  fileController.updateFolderName
);

folderRouter.delete(
  '/delete/:folderId',
  authController.verifyAuthenticated,
  process.env.NODE_ENV === 'production'
    ? fileController.deleteFolderProd
    : fileController.deleteFolderDev
);

folderRouter.get(
  '/:id',
  authController.verifyAuthenticated,
  fileController.getFilesByFolderId
);

module.exports = folderRouter;
