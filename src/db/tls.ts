import tls from 'tls';

const MAX_CA_CERT_BYTES = 64 * 1024;

/**
 * Normalizes a PEM CA certificate supplied via file upload or environment variable.
 * Supports raw multiline PEM, quoted values, CRLF line endings, literal "\n" escapes,
 * and base64-encoded PEM strings (common in Vercel/CI environment variable UIs).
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
  return {
    rejectUnauthorized: true,
    ca: [...tls.rootCertificates, caCert],
  };
}
