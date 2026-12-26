export interface SensitiveCheckResult {
  /** Matched secret categories (never contains the actual matched secret value). */
  secrets: string[];
  /** Matched security/vulnerability keywords indicating potential 0-day disclosure. */
  securityKeywords: string[];
}

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'GitHub Token', regex: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { label: 'OpenAI / API Key', regex: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { label: 'Google API Key', regex: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
  { label: 'AWS Access Key', regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { label: 'Slack Token', regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
  { label: 'Private Key', regex: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/ },
  { label: 'Bearer Token', regex: /\bBearer\s+[A-Za-z0-9\-._~+/]{24,}=*/i },
  { label: 'URL Embedded Credentials', regex: /https?:\/\/[^\s/@:]+:[^\s/@]+@[^\s/]+/i },
  { label: 'JWT Token', regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
];

const SECURITY_KEYWORD_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: '0-day', regex: /\b(?:0-?day|zero-?day)\b/i },
  { label: 'RCE', regex: /\brce\b|远程代码执行|任意代码执行/i },
  { label: 'XSS', regex: /\bxss\b|跨站脚本/i },
  { label: 'SQLi', regex: /\bsqli\b|sql\s*注入/i },
  { label: 'SSRF', regex: /\bssrf\b/i },
  { label: 'IDOR / 越权', regex: /\bidor\b|越权|绕过鉴权|权限绕过/i },
  { label: 'Exploit / PoC', regex: /\b(?:exploit|poc)\b|漏洞利用|提权/i },
  { label: '安全漏洞 / 数据泄露', regex: /安全漏洞|高危漏洞|严重漏洞|数据泄露|窃取\s*cookie/i },
];

export function checkSensitiveContent(text: string): SensitiveCheckResult {
  if (!text) return { secrets: [], securityKeywords: [] };
  const secrets: string[] = [];
  for (const p of SECRET_PATTERNS) {
    if (p.regex.test(text)) secrets.push(p.label);
  }
  const securityKeywords: string[] = [];
  for (const p of SECURITY_KEYWORD_PATTERNS) {
    if (p.regex.test(text)) securityKeywords.push(p.label);
  }
  return { secrets, securityKeywords };
}

export function detectSecretCategories(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];
  for (const p of SECRET_PATTERNS) {
    if (p.regex.test(text)) found.push(p.label);
  }
  return found;
}
