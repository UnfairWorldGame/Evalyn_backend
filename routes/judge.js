const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Report = require('../models/Report');
const { answerJudgeQuestion } = require('../services/judgeAssistant');

/**
 * POST /api/judge/ask
 * Answer judge question about an evaluated project.
 *
 * Body (JSON):
 * - question: string (required) - Judge's question
 * - reportId: string (optional) - MongoDB report ID to fetch evaluation from
 * - evaluation: object (optional) - Full evaluation result (if not using reportId)
 * - files: array (optional) - Evaluated files [{path, content}] for evidence lookup
 * - modelChoice: string (optional) - 'gemini' | 'openai' | 'deepseek' (default: gemini)
 */
router.post('/ask', async (req, res) => {
  try {
    const { question, reportId, evaluation, files, modelChoice } = req.body;

    if (!question || typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'question is required'
      });
    }

    let evalData = evaluation;
    let evalFiles = files || [];

    if (reportId && mongoose.connection.readyState === 1) {
      const report = await Report.findById(reportId);
      if (!report) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Report not found'
        });
      }
      evalData = report.scoreJson?.evaluation || report.scoreJson;
      evalFiles = report.scoreJson?.metadata?.files || evalFiles;
    }

    if (!evalData) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Either reportId or evaluation must be provided'
      });
    }

    const provider = (modelChoice || 'gemini').toLowerCase();
    if (!['gemini', 'openai', 'deepseek'].includes(provider)) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'modelChoice must be one of: gemini, openai, deepseek'
      });
    }

    const result = await answerJudgeQuestion(
      question.trim(),
      evalData,
      evalFiles,
      provider,
      {
        baseURL: req.body.baseURL,
        model: req.body.model,
        maxTokens: req.body.maxTokens
      }
    );

    res.status(200).json({
      success: true,
      answer: result.answer,
      question: question.trim()
    });
  } catch (error) {
    console.error('Judge Assistant error:', error);
    res.status(500).json({
      error: 'Judge Assistant Failed',
      message: error.message || 'An unexpected error occurred'
    });
  }
});

module.exports = router;
