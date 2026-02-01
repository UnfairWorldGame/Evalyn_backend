#!/bin/bash

# Quick deployment script for Evalyn Backend to Google Cloud App Engine
# Usage: ./deploy.sh

set -e

echo "🚀 Deploying Evalyn Backend to Google Cloud App Engine..."
echo ""

# Check if gcloud is installed
if ! command -v gcloud &> /dev/null; then
    echo "❌ Error: gcloud CLI is not installed"
    echo "   Install it from: https://cloud.google.com/sdk/docs/install"
    exit 1
fi

# Check if user is authenticated
if ! gcloud auth list --filter=status:ACTIVE --format="value(account)" | grep -q .; then
    echo "⚠️  You are not authenticated with gcloud"
    echo "   Running: gcloud auth login"
    gcloud auth login
fi

# Get current project
PROJECT_ID=$(gcloud config get-value project 2>/dev/null)

if [ -z "$PROJECT_ID" ]; then
    echo "❌ Error: No Google Cloud project set"
    echo "   Run: gcloud config set project YOUR_PROJECT_ID"
    exit 1
fi

echo "📦 Project: $PROJECT_ID"
echo ""

# Check if App Engine is initialized
if ! gcloud app describe &>/dev/null; then
    echo "⚠️  App Engine is not initialized for this project"
    read -p "   Initialize App Engine? (y/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        echo "   Initializing App Engine..."
        gcloud app create --region=us-central
    else
        echo "   Exiting..."
        exit 1
    fi
fi

# Check for required environment variables
echo "🔍 Checking environment variables..."
echo ""
echo "   Make sure you've set these environment variables:"
echo "   - MONGO_URI"
echo "   - GEMINI_API_KEY"
echo "   - PRODUCTION_DOMAIN (optional, for CORS)"
echo ""
read -p "   Continue with deployment? (y/n) " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "   Exiting..."
    exit 1
fi

# Deploy
echo ""
echo "📤 Deploying to App Engine..."
gcloud app deploy --quiet

echo ""
echo "✅ Deployment complete!"
echo ""
echo "🌐 Your app is available at:"
gcloud app browse --no-launch-browser
echo ""
echo "📊 View logs with: gcloud app logs tail"
echo "🔍 Check status: gcloud app describe"

