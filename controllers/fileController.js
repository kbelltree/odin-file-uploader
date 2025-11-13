const prisma = require('../prisma/prisma');
const fs = require('node:fs/promises');
const path = require('path');
const prettyBytes = require('pretty-bytes');
const { validationResult } = require('express-validator');
const cloudinary = require('cloudinary').v2;

async function getDashboard(req, res) {
  try {
    const userData = await prisma.user.findUnique({
      where: {
        id: req.user.id,
      },
      include: {
        File: { where: { deleted: false } },
        Folder: { where: { deleted: false } },
      },
    });
    return res.render('dashboard', {
      files: userData.File,
      folders: userData.Folder,
    });
  } catch (err) {
    console.error(err);
  }
}

function getUploadFileForm(req, res) {
  return res.render('formFileUpload', {
    message: 'PNG, JPG, GIF, WEBP and PDF file upto 1MB are accepted.',
  });
}

async function createNewFileDev(req, res) {
  if (!req.file) {
    return res.render('formFileUpload', {
      message: 'No file is uploaded.',
    });
  }
  const { originalname, filename, mimetype, size, path } = req.file;
  try {
    const newFile = await prisma.file.create({
      data: {
        originalName: originalname,
        storedName: filename,
        mimeType: mimetype,
        fileSize: size,
        ownerId: req.user.id,
      },
    });
    return res.render('formFileUpload', {
      message: `${newFile.originalName} is uploaded.`,
    });
  } catch (err) {
    console.error(err);

    // Clean up the uploaded file to avoid duplication (orphaned file) upon re-upload
    try {
      await fs.unlink(path);
    } catch (deleteErr) {
      console.error('Delete Error: ', deleteErr);
    }
    return res.render('formFileUpload', {
      message: 'Upload failed. Please try again.',
    });
  }
}

async function createNewFileProd(req, res) {
  if (!req.file) {
    return res.render('formFileUpload', {
      message: 'No file is uploaded.',
    });
  }

  // 'buffer' is only accessible through multer.memoryStorage()
  const { originalname, mimetype, size, buffer } = req.file;

  // Cloudinary needs base64 URI version of buffer to transfer data through 'memoryStorage'
  const base64Data = buffer.toString('base64');
  const base64DataUri = `data:${mimetype};base64,${base64Data}`;

  // Define outside the try block so they’re visible in catch()
  // Used to check if the Cloudinary upload succeeded for orphan cleanup
  let cloudId, cloudUrl;

  try {
    const uploadResult = await cloudinary.uploader.upload(base64DataUri, {
      folder: 'file_uploader',
      resource_type: mimetype === 'application/pdf' ? 'raw' : 'image',
    });
    cloudId = uploadResult.public_id;
    cloudUrl = uploadResult.secure_url;

    const newFile = await prisma.file.create({
      data: {
        originalName: originalname,
        mimeType: mimetype,
        fileSize: size,
        ownerId: req.user.id,
        cloudId: cloudId,
        cloudUrl: cloudUrl,
      },
    });

    return res.render('formFileUpload', {
      message: `${newFile.originalName} is uploaded.`,
    });
  } catch (err) {
    console.error('Upload error name:', err.name);
    console.error('Upload error message:', err.message);
    console.error('Upload error stack:', err.stack);

    // Clean up the uploaded file to avoid duplication (orphaned file) upon re-upload
    if (cloudId) {
      try {
        await cloudinary.uploader.destroy(cloudId);
      } catch (deleteErr) {
        console.error('Delete Error: ', deleteErr);
      }
    }

    return res.render('formFileUpload', {
      message: 'Upload failed. Please try again.',
    });
  }
}

// Fetch only the files that are owned by the current user
async function fetchSelectedFilesData(selectedFilesIdsArr, userId) {
  return await prisma.file.findMany({
    where: { id: { in: selectedFilesIdsArr }, ownerId: userId },
  });
}

async function deleteFilesDev(req, res) {
  const { selectedFilesIds } = req.body;

  if (!selectedFilesIds) {
    return res.redirect('/dashboard');
  }

  try {
    const targetFiles = await fetchSelectedFilesData(
      selectedFilesIds,
      req.user.id
    );
    if (targetFiles.length === 0) {
      return res.json({
        error: 'Files are allowed to be deleted only by their owner.',
      });
    }

    // Process file deletion from db and memory one by one
    for (const file of targetFiles) {
      const filePath = path.join(process.cwd(), 'uploads', file.storedName);
      try {
        // Mark the target file as 'deleted' (soft delete)
        await prisma.file.update({
          where: { id: file.id },
          data: { deleted: true },
        });
        await fs.unlink(filePath);
      } catch (err) {
        console.error(`${file.storedName} could not be deleted.`, err);
      }
    }

    return res.redirect('/dashboard');
  } catch (err) {
    console.error(err);
    return res.redirect('/dashboard');
  }
}

async function deleteFilesProd(req, res) {
  const { selectedFilesIds } = req.body;

  if (!selectedFilesIds) {
    return res.redirect('/dashboard');
  }

  try {
    const targetFiles = await fetchSelectedFilesData(
      selectedFilesIds,
      req.user.id
    );

    if (targetFiles.length === 0) {
      return res.json({
        error: 'Files are allowed to be deleted only by their owner.',
      });
    }

    // Generate an array of promises that contains each file deletion operations for promise.allSettled()
    const targetFilesPromises = targetFiles.map(async (file) => {
      if (!file.cloudId) {
        console.error(`FileId ${file.id} has no cloudId.`);
      }

      await prisma.file.update({
        where: { id: file.id },
        data: { deleted: true },
      });

      const response = await cloudinary.uploader.destroy(file.cloudId, {
        resource_type: file.mimeType === 'application/pdf' ? 'raw' : 'image', // Overwrite default 'image' to 'raw' for PDF deletion from Cloudinary
      });

      if (response.result !== 'ok') {
        // Use console.error as throw new Error will exit the promise.allSettled
        console.error(`Deletion failed: cloudId - ${file.cloudId}`);
      }
    });

    // Parallelly executes the entire data deletion
    await Promise.allSettled(targetFilesPromises);

    return res.redirect('/dashboard');
  } catch (err) {
    console.error(err);
    return res.redirect('/dashboard');
  }
}

async function getFileDetailsDev(req, res) {
  try {
    const { id } = req.params;
    const { originalName, storedName, mimeType, fileSize, uploadedAt, folder } =
      await prisma.file.findUnique({
        where: { id },
        include: { folder: { select: { folderName: true } } },
      });

    return res.render('fileDetailsDev', {
      originalName,
      storedName,
      mimeType,
      fileSize: prettyBytes(fileSize),
      uploadedAt: new Date(uploadedAt).toLocaleString(),
      folderName: folder ? folder.folderName : null,
    });
  } catch (err) {
    console.error(err);
  }
}

async function getFileDetailsProd(req, res) {
  try {
    const { id } = req.params;
    const { originalName, mimeType, cloudUrl, fileSize, uploadedAt, folder } =
      await prisma.file.findUnique({
        where: { id },
        include: { folder: { select: { folderName: true } } },
      });

    if (mimeType === 'application/pdf') {
      res.setHeader('Content-Disposition', 'inline');
    }

    const downloadUrl = cloudUrl.includes('/upload/')
      ? cloudUrl.replace('/upload/', '/upload/fl_attachment/')
      : cloudUrl; // Add 'fl_attachment' to force a download instead of displaying inline, sending "Content-Disposition: "

    return res.render('fileDetailsProd', {
      originalName,
      mimeType,
      cloudUrl,
      downloadUrl,
      fileSize: prettyBytes(fileSize),
      uploadedAt: new Date(uploadedAt).toLocaleString(),
      folderName: folder ? folder.folderName : null,
    });
  } catch (err) {
    console.error(err);
  }
}

async function downloadFileDev(req, res) {
  const { storedName } = req.params;
  try {
    const { originalName } = await prisma.file.findFirst({
      where: { storedName },
      select: { originalName: true },
    });
    const filePath = path.join(process.cwd(), 'uploads', storedName);

    return res.download(filePath, originalName, (err) => {
      if (err) {
        console.error('File download failed.', err);
      }
    });
  } catch (err) {
    console.error(err);
  }
}

function getAddFolderForm(req, res) {
  return res.render('formFolder', {
    action: 'create',
    message: null,
    inputValues: null,
  });
}

async function createNewFolder(req, res) {
  let { folderName } = req.body;
  if (!folderName) {
    folderName = 'Untitled';
  }

  try {
    const newFolder = await prisma.folder.create({
      data: {
        folderName: folderName,
        folderOwnerId: req.user.id,
      },
    });

    return res.render('formFolder', {
      action: 'create',
      message: `${newFolder.folderName} is added.`,
      inputValues: null,
    });
  } catch (err) {
    console.error(err);
    return res.render('formFolder', {
      action: 'create',
      message: 'Could not add a new folder. Please try again.',
      inputValues: null,
    });
  }
}

async function getUpdateFolderForm(req, res) {
  const { folderId } = req.params;
  try {
    const { folderName } = await prisma.folder.findUnique({
      where: { id: folderId },
      select: { folderName: true },
    });

    return res.render('formFolder', {
      action: 'update',
      message: 'Enter a new title.',
      inputValues: folderName,
      folderId: folderId,
    });
  } catch (err) {
    console.error(err);
  }
}

async function updateFolderName(req, res) {
  const { folderId } = req.params;
  let { folderName } = req.body;
  if (!folderName) {
    folderName = 'Untitled';
  }

  try {
    const { folderOwnerId } = await prisma.folder.findUnique({
      where: { id: folderId },
      select: { folderOwnerId: true },
    });
    if (folderOwnerId !== req.user.id) {
      return res.json({
        error: 'Not authorized to update this folder name.',
      });
    }
    await prisma.folder.update({
      where: { id: folderId },
      data: { folderName },
    });

    return res.redirect('/dashboard');
  } catch (err) {
    console.error(err);
  }
}

async function addFilesToFolder(req, res) {
  const { targetFolderId, selectedFilesIds } = req.body;
  const errors = validationResult(req);
  if (!errors.isEmpty() || !selectedFilesIds) {
    return res.redirect('/dashboard');
  }
  try {
    const filesAdded = await prisma.file.updateMany({
      where: {
        id: { in: selectedFilesIds },
        ownerId: req.user.id,
      },
      data: {
        folderId: targetFolderId,
      },
    });
    if (filesAdded.count === 0) {
      return res.json({ error: 'Not authorized to add the files to folder.' });
    }

    return res.redirect('/dashboard');
  } catch (err) {
    console.error(err);
  }
}

async function removeFileFromFolder(req, res) {
  const { folderId, fileId } = req.params;
  try {
    const targetFile = await prisma.file.findUnique({ where: { id: fileId } });
    if (!targetFile) {
      return res.redirect(`/folder/${folderId}`);
    }

    const removedFile = await prisma.file.update({
      where: { id: fileId, ownerId: req.user.id },
      data: { folderId: null },
    });

    if (!removedFile) {
      return res.json({
        error: 'Not authorized to remove the file from the folder.',
      });
    }

    return res.redirect(`/folder/${folderId}`);
  } catch (err) {
    console.error(err);
  }
}

async function deleteFolderDev(req, res) {
  const { folderId } = req.params;

  try {
    // Retrieve storedName for the path for file removal
    const targetFiles = await prisma.file.findMany({
      where: { folderId, ownerId: req.user.id },
      select: { storedName: true },
    });

    // Mark the target folder as 'deleted' (soft delete)
    await prisma.folder.update({
      where: {
        id: folderId,
        folderOwnerId: req.user.id,
      },
      data: { deleted: true },
    });

    // Process deleting the files from db and memory one by one
    for (const file of targetFiles) {
      const filePath = path.join(process.cwd(), 'uploads', file.storedName);
      try {
        // Mark the file in the target folder as 'deleted'
        await prisma.file.update({
          where: { storedName: file.storedName },
          data: { deleted: true },
        });
        await fs.unlink(filePath);
      } catch (err) {
        console.error(`${file.storedName} could not be deleted.`, err);
      }
    }

    return res.redirect('/dashboard');
  } catch (err) {
    console.error(err);
  }
}

async function deleteFolderProd(req, res) {
  const { folderId } = req.params;

  try {
    // Retrieve fileId and cloudId for the path for file removal
    const targetFiles = await prisma.file.findMany({
      where: { folderId, ownerId: req.user.id },
      select: { id: true, cloudId: true, mimeType: true },
    });

    // Mark the target folder as 'deleted' (soft delete)
    await prisma.folder.update({
      where: {
        id: folderId,
        folderOwnerId: req.user.id,
      },
      data: { deleted: true },
    });

    // Generate an array of promises that contains each file deletion operations for promise.allSettled()
    const targetFilesPromises = targetFiles.map(async (file) => {
      if (!file.cloudId) {
        // Use console.error over throw new Error
        // so Promise.allSettled do not exit in the middle of operation
        console.error(`FileId ${file.id} has no cloudId.`);
      }

      await prisma.file.update({
        where: { id: file.id },
        data: { deleted: true },
      });

      const response = await cloudinary.uploader.destroy(file.cloudId, {
        resource_type: file.mimeType === 'application/pdf' ? 'raw' : 'image', // Overwrite default 'image' to 'raw' for PDF deletion from Cloudinary
      });

      if (response.result !== 'ok') {
        console.error(`Deletion failed: cloudId - ${file.cloudId}`);
      }
    });

    await Promise.allSettled(targetFilesPromises);

    return res.redirect('/dashboard');
  } catch (err) {
    console.error(err);
  }
}

async function getFilesByFolderId(req, res) {
  const { id } = req.params;
  try {
    const folder = await prisma.folder.findUnique({
      where: { id },
      include: { File: { where: { deleted: false } } },
    });

    if (folder.File.length === 0) {
      return res.render('folderContents', {
        files: folder.File,
        folderName: folder.folderName,
        messages: 'The folder is empty.',
      });
    }

    return res.render('folderContents', {
      files: folder.File,
      folderName: folder.folderName,
      messages: null,
    });
  } catch (err) {
    console.error(err);
  }
}

module.exports = {
  getDashboard,
  getUploadFileForm,
  createNewFileDev,
  createNewFileProd,
  deleteFilesDev,
  deleteFilesProd,
  getFileDetailsDev,
  getFileDetailsProd,
  downloadFileDev,
  getAddFolderForm,
  createNewFolder,
  getUpdateFolderForm,
  updateFolderName,
  getFilesByFolderId,
  addFilesToFolder,
  deleteFolderDev,
  deleteFolderProd,
  removeFileFromFolder,
};
