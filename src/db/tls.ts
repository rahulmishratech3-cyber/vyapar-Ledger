import fs from 'fs';
import path from 'path';
import tls from 'tls';

const MAX_CA_CERT_BYTES = 64 * 1024;

/**
 * Normalizes a PEM CA certificate supplied via file upload or environment variable.
 * Supports raw multiline PEM, quoted values, CRLF line endings, literal "\n" escapes,
 * indented lines, and base64-encoded PEM strings (common in Vercel/CI dashboards).
 */
export function normalizeCaCert(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;

  let value = raw.trim();
  if (!value) return undefined;

  // Strip matching outer quotes often added when copying into .env or hosting dashboards
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }

  // Convert escaped newlines and Windows CRLF line endings
  value = value.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim();

  // Decode base64-encoded PEM if the caller stored prod-ca-2021.crt as base64
  if (!value.includes('-----BEGIN CERTIFICATE-----')) {
    try {
      const decoded = Buffer.from(value, 'base64').toString('utf8').trim();
      if (
        decoded.includes('-----BEGIN CERTIFICATE-----') &&
        decoded.includes('-----END CERTIFICATE-----')
      ) {
        value = decoded.replace(/\r\n/g, '\n').trim();
      }
    } catch {
      // Fall through to validation error below
    }
  }

  // Trim per-line whitespace introduced by dashboard copy-paste
  value = value
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join('\n');

  if (value.length > MAX_CA_CERT_BYTES) {
    throw new Error('INVALID_URL:CA certificate file is too large (max 64 KB).');
  }

  if (
    !value.includes('-----BEGIN CERTIFICATE-----') ||
    !value.includes('-----END CERTIFICATE-----')
  ) {
    throw new Error(
      'INVALID_URL:CA certificate must be a valid PEM file (.crt or .pem) containing BEGIN/END CERTIFICATE.',
    );
  }

  return value;
}

/**
 * Loads the configured CA certificate from env var or an optional local certificate file.
 * Checks DATABASE_SSL_CA, DATABASE_SSL_CA_PATH, ./certs/prod-ca-2021.crt, and ./prod-ca-2021.crt.
 */
export function loadConfiguredCaCert(): string | undefined {
  const inlineEnv = process.env['DATABASE_SSL_CA']?.trim();
  if (inlineEnv) {
    return inlineEnv;
  }

  const candidatePaths: string[] = [];
  const explicitPath = process.env['DATABASE_SSL_CA_PATH']?.trim();
  if (explicitPath) {
    candidatePaths.push(path.resolve(process.cwd(), explicitPath));
  }
  candidatePaths.push(
    path.resolve(process.cwd(), 'certs', 'prod-ca-2021.crt'),
    path.resolve(process.cwd(), 'prod-ca-2021.crt'),
  );

  for (const certPath of candidatePaths) {
    try {
      if (fs.existsSync(certPath) && fs.statSync(certPath).isFile()) {
        const content = fs.readFileSync(certPath, 'utf8').trim();
        if (content) return content;
      }
    } catch {
      // Ignore unreadable optional cert path and continue
    }
  }

  return undefined;
}

function readNodeExtraCaCert(): string | undefined {
  const extraPath = process.env['NODE_EXTRA_CA_CERTS']?.trim();
  if (!extraPath) return undefined;
  try {
    if (fs.existsSync(extraPath) && fs.statSync(extraPath).isFile()) {
      return fs.readFileSync(extraPath, 'utf8').trim() || undefined;
    }
  } catch {
    // Ignore unreadable runtime extra CA path
  }
  return undefined;
}

export function stripConflictingSslParams(parsedUrl: URL): string {
  const clean = new URL(parsedUrl.toString());
  clean.searchParams.delete('sslmode');
  clean.searchParams.delete('ssl');
  clean.searchParams.delete('sslrootcert');
  clean.searchParams.delete('sslcert');
  clean.searchParams.delete('sslkey');
  return clean.toString();
}

export function buildVerifiedTlsOptions(rawCaCert?: string): {
  rejectUnauthorized: true;
  ca?: string[];
} {
  const caCert = normalizeCaCert(rawCaCert);
  if (!caCert) {
    return { rejectUnauthorized: true };
  }
  const extraCa = readNodeExtraCaCert();
  const caList = extraCa ? [...tls.rootCertificates, extraCa, caCert] : [...tls.rootCertificates, caCert];
  return {
    rejectUnauthorized: true,
    ca: caList,
  };
}

