# EduBot — Security Architecture & Limitations

## Security Controls Implemented

1. **Zero Backend & Zero Secrets**:
   - EduBot operates completely client-side (`HTML`, `CSS`, `JavaScript`) with no API keys, tokens, credentials, or outbound telemetry/network requests (`connect-src 'none'`).
2. **XSS Prevention**:
   - All dynamic user-facing strings (student profile names, study tasks, personal notes, PDF titles/annotations, custom flashcards, search snippets, tutor responses) are either written via `textContent` or HTML-escaped via `escapeHTML()` (`&`, `<`, `>`, `"`, `'`).
   - Built-in SVG/HTML rejection in Photo Solver (`image/svg+xml`, `.svg`, `.html`) blocks active script payloads inside uploaded image files.
3. **Strict Content Security Policy & HTTP Headers (`nginx.conf`)**:
   - Extracted startup script into external [app-loader.js](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/app-loader.js) so [index.html](file:///c:/Users/DELL/OneDrive/Desktop/h2s/edubot-ai-tutor/index.html) has **zero inline `<script>` tags**, allowing **`script-src 'self'`** without `'unsafe-inline'`.
   - Enforces `default-src 'self'`, `object-src 'self' blob:`, `frame-src 'self' blob:`, `img-src 'self' blob: data:`, `connect-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'self'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`, and `Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=()`.
4. **Non-Root Container Runtime (`Dockerfile`)**:
   - Uses `nginxinc/nginx-unprivileged:1.27-alpine` running as non-root UID `101` (`nginx`) on port `8080`, excluding repository metadata, docs, and tests via `.dockerignore`.
5. **Prototype Pollution & JSON Backup Validation (`backup-engine.js`, `integration.js`)**:
   - `JSON.parse(..., safeJsonReviver)` and `assertSafeObjectGraph()` reject dangerous own properties (`__proto__`, `constructor`, `prototype`) in parsed JSON backups and imported records.
   - `validateBackup()` enforces schema format/version, maximum size (`<= 10 MB`), scope invariants, and strict profile ID ownership matching prior to entering any IndexedDB transaction.
6. **File Upload, Filename & Memory Hygiene**:
   - **PDF Studio**: Enforces `.pdf` extension, MIME check, `%PDF-` header signature check (`<= 10 MB`), and sanitizes filenames (`sanitizeFileName`) against path traversal or control bytes.
   - **Photo Solver**: Enforces JPEG/PNG/WebP magic bytes (`<= 5 MB`, `<= 12,000 px`), strips metadata via safe bitmap decode/resize, and revokes temporary `URL.createObjectURL()` Blob URLs cleanly on remove/switch/unload.
7. **Deterministic Math Solver (No `eval`)**:
   - `smart-tutor-engine.js` uses a hand-written recursive descent tokenizer/parser (`evaluateArithmetic`) rather than `eval()` or `new Function()`, safely rejecting arbitrary JavaScript syntax and division by zero.

---

## Honest Architectural Limitations

- **No Server-Side Authentication**: Multiple local student profiles exist purely for organization on a shared offline device. Profile switching does not enforce cryptographic passwords or multi-tenant server access control; any user with access to the same browser profile can inspect `IndexedDB` / `localStorage` via DevTools.
- **Local Leaderboard Integrity**: Leaderboard rankings, XP history, achievements, and Quiz Arena scores are computed and persisted in browser storage without a backend authority and can be modified locally via browser developer tools.
- **Local Self-Study Certificates**: Issued certificates verify local browser progress records and include an explicit disclaimer noting they are not accredited institutional credentials.

---

## Responsible Disclosure

If you discover a security issue in this repository, please open a private security advisory or report details cleanly to the repository maintainer (`rdsteam18`) with steps to reproduce without publishing student backup files.
