# Cloud Run Deployment - Fixed

## What Was Fixed

1. ✅ **Added git to Dockerfile** - Required for `simple-git` package
2. ✅ **Created .dockerignore** - Excludes unnecessary files from build
3. ✅ **Updated Dockerfile** - Better layer caching and security

## Quick Deploy (Fixed)

### Windows:
```bash
cd server
deploy-cloud-run.bat
```

### Or Manual Command:
```bash
cd server

gcloud run deploy evalyn-backend ^
  --source . ^
  --platform managed ^
  --region us-central1 ^
  --allow-unauthenticated ^
  --set-env-vars "GEMINI_API_KEY=AIzaSyClHFghAoCz0I_LLeyQtjzvJdQ-Wfg6wYw,GEMINI_API_KEY_1=AIzaSyClHFghAoCz0I_LLeyQtjzvJdQ-Wfg6wYw,MONGO_URI=mongodb+srv://evalyn_user:VREgCIcNneuBX3Lw@evalyn.puryhrn.mongodb.net/?appName=Evalyn,NODE_ENV=production" ^
  --memory 1Gi ^
  --cpu 1 ^
  --timeout 600 ^
  --max-instances 10
```

## What Changed

### Dockerfile Updates:
- ✅ Added `git` installation (required for simple-git)
- ✅ Added `ca-certificates` for SSL
- ✅ Better layer caching
- ✅ Proper cleanup of apt cache

### New Files:
- ✅ `.dockerignore` - Excludes unnecessary files
- ✅ `deploy-cloud-run.bat` - Windows deployment script
- ✅ `deploy-cloud-run.sh` - Linux/macOS deployment script

## Troubleshooting

If build still fails, check logs:

```bash
# View recent builds
gcloud builds list --limit=5

# View specific build logs
gcloud builds log [BUILD_ID]
```

Common issues:
1. **Git not found** - ✅ Fixed in Dockerfile
2. **Missing dependencies** - ✅ All dependencies in package.json
3. **Build timeout** - Increased timeout to 600 seconds
4. **Memory issues** - Set to 1Gi memory

## Verify Deployment

After successful deployment:

```bash
# Get service URL
gcloud run services describe evalyn-backend --region us-central1 --format "value(status.url)"

# Test health endpoint
curl https://[YOUR-SERVICE-URL]/health

# View logs
gcloud run logs tail evalyn-backend --region us-central1
```

