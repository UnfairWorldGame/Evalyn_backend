# Google Cloud Deployment Guide for Evalyn Backend

This guide will help you deploy the Evalyn backend to Google Cloud Platform (GCP) using App Engine.

## Prerequisites

1. **Google Cloud Account**: Sign up at [cloud.google.com](https://cloud.google.com)
2. **Google Cloud SDK (gcloud)**: Install from [cloud.google.com/sdk](https://cloud.google.com/sdk)
3. **Node.js**: Version 18+ (for local testing)
4. **MongoDB Atlas**: Set up a MongoDB database (or use another MongoDB provider)

## Step 1: Install Google Cloud SDK

### Windows
```bash
# Download and install from:
# https://cloud.google.com/sdk/docs/install
```

### macOS
```bash
brew install --cask google-cloud-sdk
```

### Linux
```bash
curl https://sdk.cloud.google.com | bash
exec -l $SHELL
```

## Step 2: Initialize Google Cloud Project

1. **Create a new project** (or use existing):
```bash
gcloud projects create evalyn-backend --name="Evalyn Backend"
```

2. **Set the project**:
```bash
gcloud config set project evalyn-backend
```

3. **Enable required APIs**:
```bash
gcloud services enable appengine.googleapis.com
gcloud services enable secretmanager.googleapis.com
```

4. **Initialize App Engine** (select region when prompted):
```bash
gcloud app create --region=us-central
```

## Step 3: Set Up Environment Variables

### Option A: Using Google Cloud Secret Manager (Recommended)

1. **Create secrets**:
```bash
# MongoDB URI
echo -n "your_mongodb_connection_string" | gcloud secrets create mongo-uri --data-file=-

# Gemini API Key
echo -n "your_gemini_api_key" | gcloud secrets create gemini-api-key --data-file=-

# Optional: OpenAI API Key
echo -n "your_openai_api_key" | gcloud secrets create openai-api-key --data-file=-

# Optional: DeepSeek API Key
echo -n "your_deepseek_api_key" | gcloud secrets create deepseek-api-key --data-file=-

# Production Domain (for CORS)
echo -n "https://your-frontend-domain.com" | gcloud secrets create production-domain --data-file=-
```

2. **Grant App Engine access to secrets**:
```bash
# Get your App Engine service account email
PROJECT_ID=$(gcloud config get-value project)
SERVICE_ACCOUNT="${PROJECT_ID}@appspot.gserviceaccount.com"

# Grant secret accessor role
gcloud secrets add-iam-policy-binding mongo-uri \
    --member="serviceAccount:${SERVICE_ACCOUNT}" \
    --role="roles/secretmanager.secretAccessor"

gcloud secrets add-iam-policy-binding gemini-api-key \
    --member="serviceAccount:${SERVICE_ACCOUNT}" \
    --role="roles/secretmanager.secretAccessor"

# Repeat for other secrets...
```

3. **Update app.yaml** to use Secret Manager (see Step 4)

### Option B: Using Environment Variables (Simpler, but less secure)

1. **Set environment variables**:
```bash
gcloud app deploy --set-env-vars \
  MONGO_URI="your_mongodb_connection_string",\
  GEMINI_API_KEY="your_gemini_api_key",\
  PRODUCTION_DOMAIN="https://your-frontend-domain.com"
```

Or set them in the Cloud Console:
- Go to [App Engine > Settings](https://console.cloud.google.com/appengine/settings)
- Click "Edit" and add environment variables

## Step 4: Update app.yaml (if using Secret Manager)

If you chose Option A (Secret Manager), update `app.yaml` to reference secrets:

```yaml
runtime: nodejs20
env: standard

# ... other config ...

env_variables:
  NODE_ENV: production

# Reference secrets (requires App Engine Flexible or Cloud Run)
# For App Engine Standard, use the --set-env-vars flag instead
```

**Note**: App Engine Standard doesn't natively support Secret Manager references in app.yaml. You'll need to:
- Use Cloud Run instead (see alternative deployment), OR
- Use environment variables (Option B), OR
- Access secrets programmatically in your code

## Step 5: Deploy to App Engine

1. **Navigate to server directory**:
```bash
cd server
```

2. **Deploy the application**:
```bash
gcloud app deploy
```

3. **Follow the prompts**:
   - Confirm the project
   - Confirm the region
   - Wait for deployment to complete

4. **View your deployed app**:
```bash
gcloud app browse
```

Or visit: `https://YOUR_PROJECT_ID.appspot.com`

## Step 6: Verify Deployment

1. **Check health endpoint**:
```bash
curl https://YOUR_PROJECT_ID.appspot.com/health
```

2. **View logs**:
```bash
gcloud app logs tail
```

3. **Check in Cloud Console**:
   - Go to [App Engine > Versions](https://console.cloud.google.com/appengine/versions)
   - Verify your deployment is running

## Step 7: Update Frontend API URL

Update your frontend to point to the deployed backend:

```javascript
// In client/src/utils/api.js
const API_URL = 'https://YOUR_PROJECT_ID.appspot.com/api';
```

## Alternative: Deploy to Cloud Run

Cloud Run offers more flexibility and better Secret Manager integration:

1. **Create Dockerfile** (see Dockerfile in server directory)

2. **Build and deploy**:
```bash
gcloud builds submit --tag gcr.io/YOUR_PROJECT_ID/evalyn-backend
gcloud run deploy evalyn-backend \
  --image gcr.io/YOUR_PROJECT_ID/evalyn-backend \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-secrets="MONGO_URI=mongo-uri:latest,GEMINI_API_KEY=gemini-api-key:latest"
```

## Troubleshooting

### Common Issues

1. **"Permission denied" errors**:
   - Ensure you're authenticated: `gcloud auth login`
   - Check project permissions: `gcloud projects list`

2. **"API not enabled"**:
   - Enable App Engine API: `gcloud services enable appengine.googleapis.com`

3. **Environment variables not working**:
   - Check logs: `gcloud app logs tail`
   - Verify variables in Cloud Console
   - Ensure no typos in variable names

4. **CORS errors**:
   - Update `PRODUCTION_DOMAIN` environment variable
   - Check CORS configuration in `app.js`

5. **MongoDB connection issues**:
   - Verify MongoDB Atlas IP whitelist includes App Engine IPs
   - Check MONGO_URI format
   - Ensure network connectivity

### Viewing Logs

```bash
# Real-time logs
gcloud app logs tail

# Specific service logs
gcloud app logs tail --service=default

# Filter by severity
gcloud app logs tail --severity=ERROR
```

## Cost Optimization

- **Free Tier**: App Engine F1 instances are free (with limits)
- **Scaling**: Current config scales to 0 when idle (saves money)
- **Monitoring**: Set up billing alerts in Cloud Console

## Security Best Practices

1. ✅ Use Secret Manager for sensitive data
2. ✅ Enable HTTPS only (already configured in app.yaml)
3. ✅ Set up CORS properly for production
4. ✅ Use least privilege IAM roles
5. ✅ Enable Cloud Armor for DDoS protection (optional)

## Next Steps

- Set up custom domain (optional)
- Configure Cloud CDN for static assets
- Set up monitoring and alerts
- Configure auto-scaling policies
- Set up CI/CD pipeline

## Support

For issues, check:
- [App Engine Documentation](https://cloud.google.com/appengine/docs)
- [Google Cloud Status](https://status.cloud.google.com)
- Project logs: `gcloud app logs tail`

