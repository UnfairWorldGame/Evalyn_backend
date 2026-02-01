const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Report = require('../models/Report');
const { cloneRepository } = require('../utils/gitHandler');
const { extractZip, upload } = require('../utils/zipHandler');
const { flattenCodebase } = require('../utils/fileFlattener');
const { safeCleanup } = require('../utils/cleanup');
const AIJudge = require('../services/aiJudge');
const { runSmartEvaluation } = require('../services/smartEvaluationService');

/**
 * POST /api/evaluate
 * Evaluates codebase from GitHub repo or ZIP file
 * 
 * Body (JSON):
 * - repoUrl: string (optional if zip file provided)
 * - rubricText: string (required)
 * - modelChoice: string ('gemini', 'openai', 'deepseek') (required)
 * 
 * OR
 * 
 * Form Data (multipart/form-data):
 * - zipFile: File (optional if repoUrl provided)
 * - rubricText: string (required)
 * - modelChoice: string (required)
 */
router.post('/evaluate', upload.single('zipFile'), async (req, res) => {
  let tmpDir = null;
  
  // Set timeout for this request (10 minutes)
  req.setTimeout(10 * 60 * 1000);

  try {
    // Extract request data
    const { repoUrl, rubricText, modelChoice } = req.body;
    const zipFile = req.file;

    // Validation
    if (!rubricText || !rubricText.trim()) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'rubricText is required'
      });
    }

    if (!modelChoice || !['gemini', 'openai', 'deepseek'].includes(modelChoice.toLowerCase())) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'modelChoice must be one of: gemini, openai, deepseek'
      });
    }

    if (!repoUrl && !zipFile) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Either repoUrl or zipFile must be provided'
      });
    }

    if (repoUrl && zipFile) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Provide either repoUrl or zipFile, not both'
      });
    }

    // Step 1: Clone or Extract
    console.log('Step 1: Preparing codebase...');
    if (repoUrl) {
      tmpDir = await cloneRepository(repoUrl);
    } else if (zipFile) {
      tmpDir = await extractZip(zipFile.buffer, zipFile.originalname);
    }

    // Step 2: Smart Evaluation (filter -> rank -> detect -> chunked evaluate)
    console.log('Step 2: Smart Evaluation - filtering and ranking files...');
    const useSmartEvaluation = req.body.smartEvaluation !== 'false'; // Default: true

    let evaluationResult;
    let metadata = {};
    let codeSize = 0;

    if (useSmartEvaluation) {
      // Smart Evaluation Mode: chunked, transparent, partial-aware
      try {
        const smartResult = await runSmartEvaluation(tmpDir, rubricText.trim(), modelChoice.toLowerCase(), {
          baseURL: req.body.baseURL,
          model: req.body.model,
          maxTokens: req.body.maxTokens,
          maxChars: 800000
        });

        if (!smartResult.success) {
          if (smartResult.smartEvaluationMode) {
            return res.status(200).json({
              success: false,
              smartEvaluationMode: true,
              message: 'Repository size exceeded safe evaluation limits.',
              metadata: smartResult.metadata,
              evaluation: {
                partialEvaluationDisclaimer: {
                  evaluationCoverage: '0%',
                  reason: 'Repository size exceeded safe evaluation limits.',
                  confidenceAdjusted: true
                },
                confidenceScore: 0,
                aggregatedScore: 0
              }
            });
          }
          throw new Error(smartResult.error || 'Smart evaluation failed');
        }

        evaluationResult = smartResult.evaluation;
        metadata = smartResult.metadata;
        codeSize = metadata.totalChars || 0;
      } catch (error) {
        if (error.message.includes('timeout') || error.message.includes('ETIMEDOUT')) {
          throw new Error('AI evaluation timed out. The codebase may be too large. Please try with a smaller codebase or contact support.');
        }
        if (error.message.includes('API key')) {
          throw new Error(`AI service configuration error: ${error.message}`);
        }
        throw new Error(`Smart evaluation failed: ${error.message}`);
      }
    } else {
      // Legacy mode: full flatten + single evaluation
      let flattenedCode;
      try {
        flattenedCode = await flattenCodebase(tmpDir);
        if (!flattenedCode || flattenedCode.trim().length === 0) {
          throw new Error('No code files found in the provided codebase');
        }
      } catch (error) {
        throw new Error(`Failed to process codebase: ${error.message}`);
      }

      codeSize = flattenedCode.length;
      console.log(`Codebase size: ${(codeSize / 1024).toFixed(2)} KB`);

      try {
        const aiJudge = new AIJudge(modelChoice.toLowerCase(), {
          baseURL: req.body.baseURL,
          model: req.body.model,
          maxTokens: req.body.maxTokens
        });
        evaluationResult = await aiJudge.evaluate(rubricText.trim(), flattenedCode);
      } catch (error) {
        if (error.message.includes('timeout') || error.message.includes('ETIMEDOUT')) {
          throw new Error('AI evaluation timed out. The codebase may be too large. Please try with a smaller codebase or contact support.');
        }
        if (error.message.includes('API key')) {
          throw new Error(`AI service configuration error: ${error.message}`);
        }
        throw new Error(`AI evaluation failed: ${error.message}`);
      }
    }

    // Step 3: Save to MongoDB (if connected)
    let reportId = null;
    if (mongoose.connection.readyState === 1) {
      console.log('Step 3: Saving to database...');
      try {
        const report = new Report({
          repoUrl: repoUrl || `zip:${zipFile.originalname}`,
          rubric: rubricText.trim(),
          scoreJson: evaluationResult,
          modelUsed: modelChoice.toLowerCase()
        });

        await report.save();
        reportId = report._id;
        console.log('✅ Report saved to database');
      } catch (dbError) {
        console.warn('⚠️  Failed to save report to database:', dbError.message);
      }
    } else {
      console.warn('⚠️  MongoDB not connected - skipping database save');
    }

    // Step 4: Return response
    const responsePayload = {
      success: true,
      reportId: reportId,
      modelUsed: modelChoice.toLowerCase(),
      evaluation: evaluationResult,
      codebaseSize: `${(codeSize / 1024).toFixed(2)} KB`,
      createdAt: new Date().toISOString()
    };

    if (metadata.totalFiles !== undefined) {
      responsePayload.metadata = {
        totalFiles: metadata.totalFiles,
        evaluatedFiles: metadata.evaluatedFiles,
        skippedFiles: metadata.skippedFiles,
        coverage: metadata.coverage,
        isPartial: metadata.isPartial
      };
    }

    res.status(200).json(responsePayload);

  } catch (error) {
    console.error('Evaluation error:', error);

    // Return appropriate error response
    const statusCode = error.message.includes('Validation') || 
                      error.message.includes('required') ||
                      error.message.includes('must be') ? 400 :
                      error.message.includes('not found') ||
                      error.message.includes('private') ? 404 :
                      error.message.includes('timeout') ? 504 :
                      error.message.includes('API') ? 502 : 500;

    res.status(statusCode).json({
      error: 'Evaluation Failed',
      message: error.message || 'An unexpected error occurred during evaluation',
      ...(process.env.NODE_ENV === 'development' && { stack: error.stack })
    });
  } finally {
    // Step 6: Cleanup temporary directory
    if (tmpDir) {
      console.log('Step 6: Cleaning up temporary files...');
      await safeCleanup(tmpDir);
    }
  }
});

module.exports = router;

