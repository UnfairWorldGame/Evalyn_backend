# Setup Instructions for Evalyn Backend Deployment

## Your Project Details
- **Project Name**: Evalyn
- **Project ID**: silken-order-484017-n4
- **Project Number**: 322655029706
- **App URL**: https://silken-order-484017-n4.appspot.com

## Step 1: Initial Setup (One-time)

### 1.1 Install Google Cloud SDK
```bash
# Download and install from:
# https://cloud.google.com/sdk/docs/install
```

### 1.2 Authenticate
```bash
gcloud auth login
```

### 1.3 Set Your Project
```bash
gcloud config set project silken-order-484017-n4
```

### 1.4 Initialize App Engine
```bash
gcloud app create --region=us-central
```

### 1.5 Enable Required APIs
```bash
gcloud services enable appengine.googleapis.com
gcloud services enable secretmanager.googleapis.com
```

## Step 2: Set Environment Variables

You have two options:

### Option A: Via Cloud Console (Recommended)

1. Go to: https://console.cloud.google.com/appengine/settings?project=silken-order-484017-n4
2. Click **"Edit"** button
3. Scroll to **"Environment variables"** section
4. Add these variables:

```
MONGO_URI = your_mongodb_connection_string
GEMINI_API_KEY = AIzaSyClHFghAoCz0I_LLeyQtjzvJdQ-Wfg6wYw
GEMINI_API_KEY_1 = AIzaSyClHFghAoCz0I_LLeyQtjzvJdQ-Wfg6wYw
PRODUCTION_DOMAIN = https://your-frontend-domain.com
```

5. Click **"Save"**

### Option B: Via Command Line (One-time deployment)

```bash
cd server
gcloud app deploy --set-env-vars \
  MONGO_URI="your_mongodb_connection_string",\
  GEMINI_API_KEY="AIzaSyClHFghAoCz0I_LLeyQtjzvJdQ-Wfg6wYw",\
  GEMINI_API_KEY_1="AIzaSyClHFghAoCz0I_LLeyQtjzvJdQ-Wfg6wYw",\
  PRODUCTION_DOMAIN="https://your-frontend-domain.com"
```

## Step 3: Deploy

### Quick Deploy (Using Script)

**Windows:**
```bash
cd server
deploy-to-gcp.bat
```

**Linux/macOS:**
```bash
cd server
chmod +x deploy-to-gcp.sh
./deploy-to-gcp.sh
```

### Manual Deploy

```bash
cd server
gcloud app deploy --project=silken-order-484017-n4
```

## Step 4: Verify Deployment

### Check Health Endpoint
```bash
curl https://silken-order-484017-n4.appspot.com/health
```

### View Logs
```bash
gcloud app logs tail --project=silken-order-484017-n4
```

### Open in Browser
```bash
gcloud app browse --project=silken-order-484017-n4
```

Or visit: https://silken-order-484017-n4.appspot.com

## Required Environment Variables

Based on your `.env` file, you need to set:

1. **MONGO_URI** - Your MongoDB Atlas connection string
   - Format: `mongodb+srv://username:password@cluster.mongodb.net/dbname?retryWrites=true&w=majority`

2. **GEMINI_API_KEY** or **GEMINI_API_KEY_1** - Your Gemini API key
   - You have: `AIzaSyClHFghAoCz0I_LLeyQtjzvJdQ-Wfg6wYw`

3. **PRODUCTION_DOMAIN** (Optional) - Your frontend URL for CORS
   - Example: `https://your-frontend.vercel.app`

## Important Notes

⚠️ **Security Warning**: 
- Never commit your `.env` file to git
- The `.gcloudignore` file will prevent it from being deployed
- Always set environment variables in Google Cloud Console or via command line

## Troubleshooting

### "Permission denied"
```bash
gcloud auth login
gcloud config set project silken-order-484017-n4
```

### "API not enabled"
```bash
gcloud services enable appengine.googleapis.com --project=silken-order-484017-n4
```

### "App Engine not initialized"
```bash
gcloud app create --region=us-central --project=silken-order-484017-n4
```

### Check Current Project
```bash
gcloud config get-value project
```

### View All Projects
```bash
gcloud projects list
```

## Useful Commands

```bash
# View logs in real-time
gcloud app logs tail --project=silken-order-484017-n4

# View specific service logs
gcloud app logs tail --service=default --project=silken-order-484017-n4

# List all versions
gcloud app versions list --project=silken-order-484017-n4

# View app info
gcloud app describe --project=silken-order-484017-n4

# Open in browser
gcloud app browse --project=silken-order-484017-n4
```

## Next Steps After Deployment

1. **Update Frontend API URL**
   - Update `client/src/utils/api.js` to point to:
   - `https://silken-order-484017-n4.appspot.com/api`

2. **Test the API**
   ```bash
   curl https://silken-order-484017-n4.appspot.com/health
   ```

3. **Monitor Logs**
   ```bash
   gcloud app logs tail --project=silken-order-484017-n4
   ```

## Support

- **Cloud Console**: https://console.cloud.google.com/appengine?project=silken-order-484017-n4
- **App Engine Settings**: https://console.cloud.google.com/appengine/settings?project=silken-order-484017-n4
- **Documentation**: https://cloud.google.com/appengine/docs

