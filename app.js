require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const mongoose = require('mongoose');

const app = express();

// Security middleware
app.use(helmet());

// CORS configuration
const isDevelopment = process.env.NODE_ENV !== 'production';
const allowedOrigins = [
  'http://localhost:3000',
  'http://localhost:5173', // Vite default port
  'http://127.0.0.1:5173', // Alternative localhost format
  'http://localhost:5174', // Alternative Vite port
  process.env.PRODUCTION_DOMAIN
].filter(Boolean); // Remove undefined values

app.use(cors({
  origin: function (origin, callback) {
    // Always allow requests with no origin (mobile apps, curl, Postman, proxy requests, etc.)
    if (!origin) {
      console.log('✅ Allowing CORS from: (no origin - likely proxy or same-origin request)');
      return callback(null, true);
    }
    
    // In development, be more permissive
    if (isDevelopment) {
      // Allow all localhost origins in development
      if (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) {
        console.log(`✅ Allowing CORS from: ${origin}`);
        return callback(null, true);
      }
      
      // Also allow if it's in the allowed origins list (for development)
      if (allowedOrigins.indexOf(origin) !== -1) {
        console.log(`✅ Allowing CORS from: ${origin}`);
        return callback(null, true);
      }
    }
    
    // In production, check against allowed origins
    if (allowedOrigins.indexOf(origin) !== -1) {
      return callback(null, true);
    }
    
    // Log blocked origins for debugging
    console.warn(`⚠️  CORS blocked origin: ${origin}`);
    console.warn(`   Allowed origins: ${allowedOrigins.join(', ')}`);
    console.warn(`   Development mode: ${isDevelopment}`);
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));

// Body parsing middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// MongoDB Atlas connection
const MONGO_URI = process.env.MONGO_URI;

if (!MONGO_URI) {
  console.warn('⚠️  WARNING: MONGO_URI is not defined in environment variables');
  console.warn('⚠️  Server will start but report saving will be disabled');
} else {
  // Remove deprecated options - they're no longer needed in Mongoose 6+
  mongoose.connect(MONGO_URI)
    .then(() => {
      console.log('✅ Successfully connected to MongoDB Atlas');
    })
    .catch((err) => {
      console.error('❌ MongoDB connection error:', err.message);
      console.warn('⚠️  Server will continue running, but report saving will be disabled');
      console.warn('⚠️  Please check your MONGO_URI and network connection');
      
      // Don't exit - allow server to run without DB for testing
      // In production, you might want to exit: process.exit(1);
    });
}

// Import routes
const evaluateRoutes = require('./routes/evaluate');
const judgeRoutes = require('./routes/judge');
app.use('/api', evaluateRoutes);
app.use('/api', judgeRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'Evalyn server is running',
    timestamp: new Date().toISOString(),
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
  });
});

// Root endpoint
app.get('/', (req, res) => {
  res.status(200).json({
    message: 'Evalyn API Server',
    version: '1.0.0',
    endpoints: {
      health: '/health'
    }
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Cannot ${req.method} ${req.path}`
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Error:', err);
  
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({
      error: 'Forbidden',
      message: 'CORS policy: Origin not allowed'
    });
  }

  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

// Server startup
// App Engine and Cloud Run set PORT automatically
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📡 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🔗 Health check: http://localhost:${PORT}/health`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received. Shutting down gracefully...');
  mongoose.connection.close(() => {
    console.log('MongoDB connection closed.');
    process.exit(0);
  });
});

