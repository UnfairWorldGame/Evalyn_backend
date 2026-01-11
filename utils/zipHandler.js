const multer = require('multer');
const AdmZip = require('adm-zip');
const path = require('path');
const fs = require('fs').promises;
const os = require('os');

/**
 * Zip Handler Utility
 * Handles file uploads, unzips them to temporary directory
 */

// Configure multer for memory storage (we'll process the file immediately)
const storage = multer.memoryStorage();

// File filter to only accept zip files
const fileFilter = (req, file, cb) => {
  const allowedMimes = [
    'application/zip',
    'application/x-zip-compressed',
    'application/x-zip',
    'application/octet-stream' // Some browsers send this for .zip files
  ];

  const isZip = allowedMimes.includes(file.mimetype) || 
                file.originalname.toLowerCase().endsWith('.zip');

  if (isZip) {
    cb(null, true);
  } else {
    cb(new Error('Only ZIP files are allowed'), false);
  }
};

// Multer middleware configuration
const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 100 * 1024 * 1024 // 100MB limit
  }
});

/**
 * Extract zip file from buffer to temporary directory
 * @param {Buffer} zipBuffer - Zip file buffer
 * @param {string} originalName - Original filename (optional, for logging)
 * @returns {Promise<string>} - Path to the extracted directory
 */
async function extractZip(zipBuffer, originalName = 'upload.zip') {
  try {
    // Create temporary directory
    const tmpDir = path.join(os.tmpdir(), `evalyn-zip-${Date.now()}-${Math.random().toString(36).substring(7)}`);
    
    // Ensure the directory exists
    await fs.mkdir(tmpDir, { recursive: true });

    console.log(`Extracting ${originalName} to ${tmpDir}...`);

    // Extract zip file
    const zip = new AdmZip(zipBuffer);
    zip.extractAllTo(tmpDir, true); // true = overwrite existing files

    console.log(`Successfully extracted zip to ${tmpDir}`);

    // Verify extraction was successful
    const entries = await fs.readdir(tmpDir);
    if (entries.length === 0) {
      throw new Error('ZIP file appears to be empty');
    }

    return tmpDir;
  } catch (error) {
    if (error.message.includes('Invalid or unsupported zip format')) {
      throw new Error('Invalid ZIP file format');
    }
    
    throw new Error(`Failed to extract ZIP file: ${error.message}`);
  }
}

/**
 * Validate zip file buffer
 * @param {Buffer} buffer - File buffer to validate
 * @returns {boolean}
 */
function isValidZip(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return false;
  }

  // Check ZIP file signature (PK header)
  const zipSignature = Buffer.from([0x50, 0x4B]); // "PK"
  return buffer.slice(0, 2).equals(zipSignature);
}

module.exports = {
  upload,
  extractZip,
  isValidZip
};

