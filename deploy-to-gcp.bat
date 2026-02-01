@echo off
REM Deployment script for Evalyn Backend (Windows)
REM Project ID: silken-order-484017-n4

set PROJECT_ID=silken-order-484017-n4
set PROJECT_NAME=Evalyn

echo.
echo 🚀 Deploying %PROJECT_NAME% Backend to Google Cloud App Engine
echo 📦 Project ID: %PROJECT_ID%
echo.

REM Check if gcloud is installed
where gcloud >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo ❌ Error: gcloud CLI is not installed
    echo    Install it from: https://cloud.google.com/sdk/docs/install
    exit /b 1
)

REM Set the project
echo 🔧 Setting project to %PROJECT_ID%...
gcloud config set project %PROJECT_ID%

REM Check if user is authenticated
gcloud auth list --filter=status:ACTIVE --format="value(account)" >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo ⚠️  You are not authenticated with gcloud
    echo    Running: gcloud auth login
    gcloud auth login
)

REM Enable required APIs
echo 🔌 Enabling required APIs...
gcloud services enable appengine.googleapis.com --quiet
gcloud services enable secretmanager.googleapis.com --quiet 2>nul

REM Check if App Engine is initialized
gcloud app describe >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo ⚠️  App Engine is not initialized for this project
    echo    Initializing App Engine in us-central region...
    gcloud app create --region=us-central
    echo ✅ App Engine initialized
) else (
    echo ✅ App Engine already initialized
)

REM Check for .env file
if exist .env (
    echo 📄 Found .env file
    echo.
    echo ⚠️  IMPORTANT: .env file contains sensitive data
    echo    Make sure to set environment variables in Google Cloud:
    echo.
    echo    Option 1: Set via deployment (recommended for first time):
    echo    gcloud app deploy --set-env-vars ^
    echo      MONGO_URI="your_mongodb_uri",^
    echo      GEMINI_API_KEY="your_gemini_key",^
    echo      PRODUCTION_DOMAIN="https://your-frontend.com"
    echo.
    echo    Option 2: Set in Cloud Console:
    echo    https://console.cloud.google.com/appengine/settings?project=%PROJECT_ID%
    echo.
    set /p CONTINUE="   Have you set the environment variables? (y/n) "
    if /i not "%CONTINUE%"=="y" (
        echo.
        echo    Please set environment variables first:
        echo    1. Go to: https://console.cloud.google.com/appengine/settings?project=%PROJECT_ID%
        echo    2. Click 'Edit' and add:
        echo       - MONGO_URI
        echo       - GEMINI_API_KEY (or GEMINI_API_KEY_1, GEMINI_API_KEY_2, etc.)
        echo       - PRODUCTION_DOMAIN (optional)
        echo    3. Then run this script again
        exit /b 1
    )
) else (
    echo ⚠️  No .env file found
    echo    Make sure to set environment variables in Google Cloud Console
)

REM Deploy
echo.
echo 📤 Deploying to App Engine...
echo.
gcloud app deploy --quiet --project=%PROJECT_ID%

echo.
echo ✅ Deployment complete!
echo.
echo 🌐 Your app is available at:
echo    https://%PROJECT_ID%.appspot.com
echo.
echo 📊 Useful commands:
echo    View logs:     gcloud app logs tail --project=%PROJECT_ID%
echo    Open browser:  gcloud app browse --project=%PROJECT_ID%
echo    Check status:  gcloud app describe --project=%PROJECT_ID%
echo.
echo 🔍 Test health endpoint:
echo    curl https://%PROJECT_ID%.appspot.com/health
echo.

