// File type validation on upload
function fileTypeValidation(req, file, cb) {
  if (
    file.mimetype === 'image/png' ||
    file.mimetype === 'image/jpeg' ||
    file.mimetype === 'image/gif' ||
    file.mimetype === 'image/webp' ||
    file.mimetype === 'application/pdf'
  ) {
    cb(null, true);
  } else {
    cb(new Error('Only .png, .jpg, .gif, .webp, and .pdf are allowed.'), false);
  }
}

module.exports = fileTypeValidation;
