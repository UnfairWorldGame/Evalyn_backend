# Quick Deployment Guide

## Fastest Way to Deploy

### 1. Install Google Cloud SDK
- Download from: https://cloud.google.com/sdk/docs/install
- Or use: `brew install --cask google-cloud-sdk` (macOS)

### 2. Authenticate & Setup
```bash
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud app create --region=us-central
```

### 3. Set Environment Variables
```bash
# Option 1: Via command line (one-time)
gcloud app deploy --set-env-vars \
  MONGO_URI="your_mongodb_uri",\
  GEMINI_API_KEY="your_api_key",\
  PRODUCTION_DOMAIN="https://your-frontend.com"

# Option 2: Via Cloud Console (persistent)
# Go to: https://console.cloud.google.com/appengine/settings
# Click "Edit" and add variables
```

### 4. Deploy
```bash
cd server
gcloud app deploy
```

### 5. Done! 🎉
Your app will be available at: `https://YOUR_PROJECT_ID.appspot.com`

## Quick Commands

```bash
# View logs
gcloud app logs tail

# Open in browser
gcloud app browse

# Check status
gcloud app describe

# Update environment variables
gcloud app deploy --set-env-vars KEY=value

# View all versions
gcloud app versions list
```

## Required Environment Variables

- `MONGO_URI` - MongoDB connection string
- `GEMINI_API_KEY` - Google Gemini API key
- `PRODUCTION_DOMAIN` - Frontend URL (for CORS)
- `OPENAI_API_KEY` - Optional (for OpenAI model)
- `DEEPSEEK_API_KEY` - Optional (for DeepSeek model)

## Troubleshooting

**"Permission denied"**
```bash
gcloud auth login
```

**"API not enabled"**
```bash
gcloud services enable appengine.googleapis.com
```

**"Project not found"**
```bash
gcloud projects list
gcloud config set project YOUR_PROJECT_ID
```

For detailed instructions, see [DEPLOYMENT.md](./DEPLOYMENT.md)

