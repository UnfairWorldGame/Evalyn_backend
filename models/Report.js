const mongoose = require('mongoose');

const reportSchema = new mongoose.Schema({
  repoUrl: {
    type: String,
    required: [true, 'Repository URL is required'],
    trim: true,
    validate: {
      validator: function(v) {
        // Basic URL validation
        return /^https?:\/\/.+\..+/.test(v);
      },
      message: 'Please provide a valid repository URL'
    }
  },
  rubric: {
    type: String,
    required: [true, 'Rubric is required'],
    trim: true
  },
  scoreJson: {
    type: mongoose.Schema.Types.Mixed,
    required: [true, 'Score JSON is required']
  },
  modelUsed: {
    type: String,
    required: [true, 'Model used is required'],
    trim: true,
    enum: ['gemini', 'openai', 'deepseek'],
    default: 'gemini'
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  }
}, {
  timestamps: true, // Adds createdAt and updatedAt
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Index for faster queries
reportSchema.index({ repoUrl: 1, createdAt: -1 });
reportSchema.index({ modelUsed: 1 });

const Report = mongoose.model('Report', reportSchema);

module.exports = Report;

