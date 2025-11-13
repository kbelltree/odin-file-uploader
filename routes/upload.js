const { Router } = require('express');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const fileTypeValidation = require('../middlewares/fileValidation');
const authController = require('../controllers/authController');
const fileController = require('../controllers/fileController');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_SECRET_KEY,
});

let upload;

if (process.env.NODE_ENV === 'production') {
  // Transfer file data to Cloudinary using memoryStorage
  upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 1024 * 1024 * 1,
    },
    fileFilter: fileTypeValidation,
  });
} else {
  // Save file data to local folder
  upload = multer({
    dest: 'uploads/',
    limits: {
      fileSize: 1024 * 1024 * 1,
    },
    fileFilter: fileTypeValidation,
  });
}

const uploadRouter = Router();

uploadRouter.put(
  '/remove-from-folder/:folderId/:fileId',
  authController.verifyAuthenticated,
  fileController.removeFileFromFolder
);

uploadRouter.get(
  '/download-file/:storedName',
  authController.verifyAuthenticated,
  fileController.downloadFileDev
);

uploadRouter.delete(
  '/delete-files',
  authController.verifyAuthenticated,
  process.env.NODE_ENV === 'production'
    ? fileController.deleteFilesProd
    : fileController.deleteFilesDev
);

uploadRouter.get(
  '/',
  authController.verifyAuthenticated,
  fileController.getUploadFileForm
);
uploadRouter.post(
  '/',
  upload.single('uploadedFile'),
  process.env.NODE_ENV === 'production'
    ? fileController.createNewFileProd
    : fileController.createNewFileDev
);

module.exports = uploadRouter;
