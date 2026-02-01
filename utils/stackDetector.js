const fs = require('fs').promises;
const path = require('path');

/**
 * Language & Framework Detection (EARLY)
 * Detects stack from package.json, requirements.txt, pom.xml, folder structure, config files.
 * Used to adjust evaluation rules and avoid false penalties.
 */

const LANGUAGES = {
  javascript: ['package.json', '.js', 'jsconfig.json'],
  typescript: ['tsconfig.json', '.ts', 'package.json'],
  python: ['requirements.txt', 'pyproject.toml', 'setup.py', '.py'],
  java: ['pom.xml', 'build.gradle', '.java'],
  go: ['go.mod', 'go.sum', '.go'],
  rust: ['cargo.toml', 'cargo.lock', '.rs'],
  cpp: ['.cpp', '.cc', '.cxx', 'cmake'],
  c: ['.c', 'makefile'],
  kotlin: ['build.gradle', '.kt'],
  swift: ['.swift', 'package.swift'],
  ruby: ['gemfile', '.rb'],
  php: ['composer.json', '.php']
};

const FRAMEWORKS = {
  // Frontend
  react: ['react', 'react-dom'],
  'next.js': ['next'],
  vue: ['vue'],
  angular: ['@angular/core'],
  svelte: ['svelte'],
  // Backend Node
  express: ['express'],
  nestjs: ['@nestjs/core'],
  fastify: ['fastify'],
  // Python
  django: ['django'],
  flask: ['flask'],
  fastapi: ['fastapi'],
  // Java
  'spring boot': ['spring-boot', 'springboot'],
  // Mobile
  flutter: ['flutter'],
  'react native': ['react-native'],
  // Build tools
  vite: ['vite'],
  webpack: ['webpack']
};

/**
 * Detect languages from directory structure and files
 * @param {string} dirPath - Root directory path
 * @param {Array<{path: string}>} files - List of file paths (relative)
 * @returns {string[]} - Detected languages
 */
async function detectLanguages(dirPath, files) {
  const detected = new Set();

  // Check for manifest files
  const fileNames = files.map(f => f.path.toLowerCase());
  const allPaths = fileNames.join(' ');

  if (fileNames.some(n => n.includes('package.json'))) {
    try {
      const pkgPath = findPackageJsonPath(dirPath, files);
      await fs.access(pkgPath);
      const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf-8'));
      if (pkg.dependencies?.['typescript'] || pkg.devDependencies?.['typescript']) {
        detected.add('TypeScript');
      }
    } catch {
      // Fallback
    }
    detected.add('JavaScript');
  }

  if (fileNames.some(n => n.includes('requirements.txt') || n.includes('pyproject.toml') || n.includes('setup.py'))) {
    detected.add('Python');
  }

  if (fileNames.some(n => n.includes('pom.xml') || n.includes('build.gradle'))) {
    detected.add('Java');
  }

  if (fileNames.some(n => n.includes('go.mod'))) {
    detected.add('Go');
  }

  if (fileNames.some(n => n.includes('cargo.toml'))) {
    detected.add('Rust');
  }

  if (allPaths.includes('.cpp') || allPaths.includes('.cc') || allPaths.includes('.cxx')) {
    detected.add('C++');
  }

  if (allPaths.includes('.c ') || allPaths.includes('.c/')) {
    detected.add('C');
  }

  if (fileNames.some(n => n.includes('composer.json'))) {
    detected.add('PHP');
  }

  if (fileNames.some(n => n.includes('gemfile'))) {
    detected.add('Ruby');
  }

  return Array.from(detected);
}

/**
 * Find first package.json path from files or root
 * @param {string} dirPath - Root directory
 * @param {Array<{path: string}>} files - File list
 * @returns {string|null} - Full path to package.json
 */
function findPackageJsonPath(dirPath, files) {
  const pkgPaths = files
    .filter(f => f.path.toLowerCase().endsWith('package.json'))
    .map(f => path.join(dirPath, f.path));
  if (pkgPaths.length > 0) return pkgPaths[0];
  const rootPkg = path.join(dirPath, 'package.json');
  return rootPkg;
}

/**
 * Detect frameworks from package.json and other manifests
 * @param {string} dirPath - Root directory path
 * @param {Array<{path: string}>} files - List of file paths
 * @returns {string[]} - Detected frameworks
 */
async function detectFrameworks(dirPath, files) {
  const detected = new Set();

  // Check package.json (root or from files)
  const pkgPath = findPackageJsonPath(dirPath, files);
  try {
    await fs.access(pkgPath);
    const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf-8'));
    const allDeps = {
      ...(pkg.dependencies || {}),
      ...(pkg.devDependencies || {})
    };
    const depNames = Object.keys(allDeps).map(d => d.toLowerCase());

    for (const [framework, indicators] of Object.entries(FRAMEWORKS)) {
      for (const indicator of indicators) {
        if (depNames.some(d => d.includes(indicator.toLowerCase()))) {
          detected.add(framework);
          break;
        }
      }
    }
  } catch {
    // No package.json or invalid
  }

  // Check requirements.txt for Python frameworks
  const reqPath = path.join(dirPath, 'requirements.txt');
  try {
    const reqContent = (await fs.readFile(reqPath, 'utf-8')).toLowerCase();
    if (reqContent.includes('django')) detected.add('Django');
    if (reqContent.includes('flask')) detected.add('Flask');
    if (reqContent.includes('fastapi')) detected.add('FastAPI');
  } catch {
    // No requirements.txt
  }

  // Check pyproject.toml
  const pyPath = path.join(dirPath, 'pyproject.toml');
  try {
    const pyContent = (await fs.readFile(pyPath, 'utf-8')).toLowerCase();
    if (pyContent.includes('django')) detected.add('Django');
    if (pyContent.includes('flask')) detected.add('Flask');
    if (pyContent.includes('fastapi')) detected.add('FastAPI');
  } catch {
    // No pyproject.toml
  }

  // Check pom.xml for Spring
  const pomPath = path.join(dirPath, 'pom.xml');
  try {
    const pomContent = (await fs.readFile(pomPath, 'utf-8')).toLowerCase();
    if (pomContent.includes('spring-boot') || pomContent.includes('springboot')) {
      detected.add('Spring Boot');
    }
  } catch {
    // No pom.xml
  }

  return Array.from(detected);
}

/**
 * Full stack detection
 * @param {string} dirPath - Root directory
 * @param {Array<{path: string}>} files - File list
 * @returns {Promise<{languages: string[], frameworks: string[]}>}
 */
async function detectStack(dirPath, files) {
  const [languages, frameworks] = await Promise.all([
    detectLanguages(dirPath, files),
    detectFrameworks(dirPath, files)
  ]);

  return {
    languages: languages.length > 0 ? languages : ['Unknown'],
    frameworks: frameworks.length > 0 ? frameworks : ['Unknown']
  };
}

module.exports = {
  detectLanguages,
  detectFrameworks,
  detectStack
};
