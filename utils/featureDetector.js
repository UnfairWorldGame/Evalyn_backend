/**
 * Feature Presence Detection - Step C
 * Statically detects features in code content.
 * Output: ✔ Present | ⚠ Partially Present | ✖ Not Detected
 * Rules: Never assume intent. If not found in code, mark as NOT DETECTED.
 */

// Feature detection patterns - must find evidence in code
const FEATURE_PATTERNS = {
  authentication: {
    present: [
      /passport|jwt|jsonwebtoken|bcrypt|argon2|auth0|oauth|session\.(get|set)|login|logout|signin|signout|authenticate|isAuthenticated|verifyToken|middleware.*auth/i,
      /@auth|next-auth|getServerSession|useSession/i,
      /django\.contrib\.auth|LoginRequiredMixin|@login_required|authenticate\(/i,
      /flask-login|current_user|login_required/i,
      /fastapi.*Depends.*oauth2|get_current_user/i,
      /Authorization.*Bearer|Bearer\s+token/i
    ],
    partial: [
      /password|username|credential|token/i
    ]
  },
  inputValidation: {
    present: [
      /joi|yup|zod|validator|express-validator|class-validator/i,
      /@Valid|@NotNull|@NotBlank|@Size|@Min|@Max/i,
      /pydantic|marshmallow|cerberus|wtforms/i,
      /sanitize|escape|validate.*input|validateBody|validateParams/i,
      /\.isEmail\(|\.isLength\(|\.matches\(|\.isInt\(/i,
      /schema\.validate|validate\(.*req\.body/i
    ],
    partial: [
      /if\s*\(.*\|\||&&.*\)|typeof\s+.*===|\.length\s*[><=]/i,
      /required|optional|min|max/i
    ]
  },
  errorHandling: {
    present: [
      /try\s*\{|catch\s*\(|\.catch\(|finally\s*\{/i,
      /throw\s+new\s+Error|throw\s+new\s+[A-Z]\w+Error/i,
      /res\.status\(\d+\)\.json|next\(err\)|errorHandler|error.*middleware/i,
      /except\s+:|raise\s+|try:.*except/i,
      /@ExceptionHandler|@ControllerAdvice|ResponseStatusException/i,
      /logger\.error|console\.error|log\.error/i
    ],
    partial: [
      /if\s*\(.*error|\.catch\(|catch/i
    ]
  },
  logging: {
    present: [
      /winston|pino|bunyan|morgan|morgan\(/i,
      /logging\.|logger\.|log\.(info|debug|warn|error)/i,
      /console\.(log|info|warn|error|debug)/i,
      /import\s+logging|logging\.(getLogger|basicConfig)/i,
      /@Slf4j|Logger\.|log\./i,
      /structlog|loguru/i
    ],
    partial: [
      /console\.log|print\s*\(/i
    ]
  },
  environmentConfig: {
    present: [
      /dotenv|process\.env\.|require\s*\(\s*['"]dotenv['"]\s*\)/i,
      /\.env|env\.|getenv|environ/i,
      /config\.(get|env)|loadEnv|load_dotenv/i,
      /import\.meta\.env|VITE_|NEXT_PUBLIC_/i,
      /@Value\s*\(\s*['"]\$\{/i,
      /os\.environ|os\.getenv/i
    ],
    partial: [
      /process\.env|\.env/i
    ]
  },
  testing: {
    present: [
      /jest|mocha|vitest|ava|jasmine|cypress|playwright|@testing-library/i,
      /pytest|unittest|doctest|nose|tox/i,
      /junit|@Test|@BeforeEach|@AfterEach|describe\(|it\(|test\(/i,
      /\.test\.|\.spec\.|__tests__|tests?\/|test\//i,
      /expect\(|assert\.|chai\.|sinon\./i,
      /mock|stub|spy|fixture/i
    ],
    partial: [
      /test|spec|mock/i
    ]
  },
  apiDocumentation: {
    present: [
      /swagger|openapi|@nestjs\/swagger|swagger-ui/i,
      /redoc|api-docs|\/api\/docs/i,
      /@ApiOperation|@ApiResponse|@ApiTags|@ApiProperty/i,
      /fastapi.*docs|FastAPI.*openapi/i,
      /flask-restx|flasgger|flask-swagger/i,
      /jsdoc|tsdoc|@param|@returns|@api/i,
      /readme\.md|api\.md|docs\/api/i
    ],
    partial: [
      /\/\*\*|\/\/\s*@|#\s*[A-Z].*:/i,
      /comment|documentation|docstring/i
    ]
  }
};

/**
 * Check if content matches patterns for a feature
 * @param {string} content - File content
 * @param {Object} patterns - { present: RegExp[], partial: RegExp[] }
 * @returns {'present'|'partial'|'not_detected'}
 */
function checkFeature(content, patterns) {
  if (!content || typeof content !== 'string') {
    return 'not_detected';
  }

  for (const pattern of patterns.present) {
    if (pattern.test(content)) {
      return 'present';
    }
  }

  for (const pattern of patterns.partial) {
    if (pattern.test(content)) {
      return 'partial';
    }
  }

  return 'not_detected';
}

/**
 * Convert status to display symbol
 * @param {string} status
 * @returns {string}
 */
function statusToSymbol(status) {
  const symbols = {
    present: '✔ Present',
    partial: '⚠ Partially Present',
    not_detected: '✖ Not Detected'
  };
  return symbols[status] || '✖ Not Detected';
}

/**
 * Detect all features across file contents
 * @param {Array<{path: string, content: string}>} files - Files with content
 * @returns {Object} - Feature presence map
 */
function detectFeatures(files) {
  const results = {};
  const combinedContent = files.map(f => f.content).join('\n\n');

  for (const [featureName, patterns] of Object.entries(FEATURE_PATTERNS)) {
    const status = checkFeature(combinedContent, patterns);
    results[featureName] = {
      status,
      symbol: statusToSymbol(status)
    };
  }

  return results;
}

module.exports = {
  detectFeatures,
  statusToSymbol,
  FEATURE_PATTERNS
};
