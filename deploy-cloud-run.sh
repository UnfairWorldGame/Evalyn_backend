#!/bin/bash

# Cloud Run deployment script for Evalyn Backend
# Project ID: silken-order-484017-n4

set -e

PROJECT_ID="silken-order-484017-n4"
SERVICE_NAME="evalyn-backend"
REGION="us-central1"

echo "🚀 Deploying $SERVICE_NAME to Cloud Run"
echo "📦 Project: $PROJECT_ID"
echo "🌍 Region: $REGION"
echo ""

# Check if gcloud is installed
if ! command -v gcloud &> /dev/null; then
    echo "❌ Error: gcloud CLI is not installed"
    exit 1
fi

# Set the project
gcloud config set project $PROJECT_ID

# Enable required APIs
echo "🔌 Enabling required APIs..."
gcloud services enable run.googleapis.com --quiet
gcloud services enable cloudbuild.googleapis.com --quiet

# Deploy to Cloud Run
echo ""
echo "📤 Building and deploying to Cloud Run..."
echo ""
echo "⚠️  This may take a few minutes..."
echo ""

gcloud run deploy $SERVICE_NAME \
  --source . \
  --platform managed \
  --region $REGION \
  --allow-unauthenticated \
  --set-env-vars "GEMINI_API_KEY=AIzaSyClHFghAoCz0I_LLeyQtjzvJdQ-Wfg6wYw,GEMINI_API_KEY_1=AIzaSyClHFghAoCz0I_LLeyQtjzvJdQ-Wfg6wYw,MONGO_URI=mongodb+srv://evalyn_user:VREgCIcNneuBX3Lw@evalyn.puryhrn.mongodb.net/?appName=Evalyn,NODE_ENV=production" \
  --memory 1Gi \
  --cpu 1 \
  --timeout 600 \
  --max-instances 10

if [ $? -eq 0 ]; then
    echo ""
    echo "✅ Deployment successful!"
    echo ""
    echo "🌐 Your service URL:"
    gcloud run services describe $SERVICE_NAME --region $REGION --format "value(status.url)"
    echo ""
    echo "📊 Useful commands:"
    echo "   View logs:     gcloud run logs tail $SERVICE_NAME --region $REGION"
    echo "   Open browser:  gcloud run services describe $SERVICE_NAME --region $REGION --format 'value(status.url)'"
    echo ""
else
    echo ""
    echo "❌ Deployment failed!"
    echo ""
    echo "🔍 Check build logs:"
    echo "   gcloud builds list --limit=1"
    echo "   gcloud builds log [BUILD_ID]"
    echo ""
fi

