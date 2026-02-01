@echo off
REM Quick deployment script for Evalyn Backend to Google Cloud App Engine (Windows)
REM Usage: deploy.bat

echo.
echo 🚀 Deploying Evalyn Backend to Google Cloud App Engine...
echo.

REM Check if gcloud is installed
where gcloud >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo ❌ Error: gcloud CLI is not installed
    echo    Install it from: https://cloud.google.com/sdk/docs/install
    exit /b 1
)

REM Check if user is authenticated
gcloud auth list --filter=status:ACTIVE --format="value(account)" >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo ⚠️  You are not authenticated with gcloud
    echo    Running: gcloud auth login
    gcloud auth login
)

REM Get current project
for /f "tokens=*" %%i in ('gcloud config get-value project 2^>nul') do set PROJECT_ID=%%i

if "%PROJECT_ID%"=="" (
    echo ❌ Error: No Google Cloud project set
    echo    Run: gcloud config set project YOUR_PROJECT_ID
    exit /b 1
)

echo 📦 Project: %PROJECT_ID%
echo.

REM Check if App Engine is initialized
gcloud app describe >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo ⚠️  App Engine is not initialized for this project
    echo    Initializing App Engine...
    gcloud app create --region=us-central
)

REM Check for required environment variables
echo 🔍 Checking environment variables...
echo.
echo    Make sure you've set these environment variables:
echo    - MONGO_URI
echo    - GEMINI_API_KEY
echo    - PRODUCTION_DOMAIN (optional, for CORS)
echo.
set /p CONTINUE="   Continue with deployment? (y/n) "
if /i not "%CONTINUE%"=="y" (
    echo    Exiting...
    exit /b 1
)

REM Deploy
echo.
echo 📤 Deploying to App Engine...
gcloud app deploy --quiet

echo.
echo ✅ Deployment complete!
echo.
echo 🌐 Your app is available at:
gcloud app browse --no-launch-browser
echo.
echo 📊 View logs with: gcloud app logs tail
echo 🔍 Check status: gcloud app describe

