# Troubleshooting Cloud Run Deployment

## Common Build Failures

### 1. Check Build Logs

```bash
# List recent builds
gcloud builds list --limit=5 --project=silken-order-484017-n4

# View specific build logs (replace BUILD_ID)
gcloud builds log [BUILD_ID] --project=silken-order-484017-n4

# Or view in browser
# https://console.cloud.google.com/cloud-build/builds?project=silken-order-484017-n4
```

### 2. Common Issues and Fixes

#### Issue: "npm ci" fails
**Solution**: Ensure package-lock.json exists
```bash
cd server
npm install  # This will create/update package-lock.json
```

#### Issue: "git not found"
**Solution**: ✅ Fixed in Dockerfile (git is now installed)

#### Issue: "Permission denied"
**Solution**: ✅ Removed user creation (Cloud Run handles this)

#### Issue: "Module not found"
**Solution**: Check that all dependencies are in package.json

### 3. Test Docker Build Locally

Before deploying, test the Docker build locally:

```bash
cd server

# Build the image
docker build -t evalyn-backend-test .

# Run locally to test
docker run -p 8080:8080 \
  -e MONGO_URI="your_mongo_uri" \
  -e GEMINI_API_KEY="your_key" \
  -e NODE_ENV=production \
  evalyn-backend-test

# Test health endpoint
curl http://localhost:8080/health
```

### 4. Alternative: Use Cloud Build

If `--source` flag is causing issues, build the image first:

```bash
cd server

# Build the image
gcloud builds submit --tag gcr.io/silken-order-484017-n4/evalyn-backend

# Deploy the pre-built image
gcloud run deploy evalyn-backend \
  --image gcr.io/silken-order-484017-n4/evalyn-backend \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars "GEMINI_API_KEY=AIzaSyClHFghAoCz0I_LLeyQtjzvJdQ-Wfg6wYw,GEMINI_API_KEY_1=AIzaSyClHFghAoCz0I_LLeyQtjzvJdQ-Wfg6wYw,MONGO_URI=mongodb+srv://evalyn_user:VREgCIcNneuBX3Lw@evalyn.puryhrn.mongodb.net/?appName=Evalyn,NODE_ENV=production" \
  --memory 1Gi \
  --cpu 1 \
  --timeout 600
```

### 5. Check Required Files

Ensure these files exist in the server directory:
- ✅ `Dockerfile`
- ✅ `package.json`
- ✅ `package-lock.json` (run `npm install` if missing)
- ✅ `app.js`
- ✅ All route files
- ✅ All utility files

### 6. Verify .dockerignore

Make sure `.dockerignore` doesn't exclude necessary files:
- ✅ Should exclude: node_modules, .env, .git
- ✅ Should include: All source files, package.json

### 7. Enable Required APIs

```bash
gcloud services enable run.googleapis.com --project=silken-order-484017-n4
gcloud services enable cloudbuild.googleapis.com --project=silken-order-484017-n4
gcloud services enable artifactregistry.googleapis.com --project=silken-order-484017-n4
```

### 8. Check Build Logs URL

From your error message, you can view logs at:
```
https://console.cloud.google.com/cloud-build/builds;region=us-central1/[BUILD_ID]?project=322655029706
```

Replace `[BUILD_ID]` with the actual build ID from:
```bash
gcloud builds list --limit=1 --project=silken-order-484017-n4
```

## Quick Fix Commands

```bash
# 1. Ensure package-lock.json exists
cd server
npm install

# 2. Test Docker build locally
docker build -t test .

# 3. Deploy with verbose logging
gcloud run deploy evalyn-backend \
  --source . \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars "..." \
  --verbosity=debug
```

## Still Having Issues?

1. **Check the build logs URL** from the error message
2. **Share the specific error** from the build logs
3. **Try building locally first** with Docker
4. **Use the two-step approach** (build image, then deploy)

