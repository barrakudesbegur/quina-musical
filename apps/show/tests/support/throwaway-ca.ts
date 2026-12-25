// A certificate authority for one test run, and certificates from it (openssl, macOS's or Linux's). Never a real one.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface ThrowawayCa {
  /** The authority's own certificate, for whoever should trust it. */
  ca: string;
  /** A key and a certificate for `names`, good until `days` from now, as tls.pem holds them. */
  issue(names: string[], days?: number): string;
}

export function throwawayCa(dir: string): ThrowawayCa {
  fs.mkdirSync(dir, { recursive: true });
  const at = (name: string) => path.join(dir, name);
  const openssl = (...args: string[]) => execFileSync('openssl', args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const key = (file: string) => openssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', at(file));
  fs.writeFileSync(at('ca.cnf'), '[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=Quina throwaway CA\n[ext]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\nsubjectKeyIdentifier=hash\n');
  key('ca.key');
  openssl('req', '-x509', '-new', '-key', at('ca.key'), '-sha256', '-days', '30', '-config', at('ca.cnf'), '-out', at('ca.pem'));
  let n = 0;
  return {
    ca: fs.readFileSync(at('ca.pem'), 'utf8'),
    issue(names, days = 30) {
      const id = `leaf-${++n}`;
      key(`${id}.key`);
      fs.writeFileSync(at(`${id}.ext`), `basicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=${names.map((name) => `DNS:${name}`).join(',')}\n`);
      openssl('req', '-new', '-key', at(`${id}.key`), '-subj', '/CN=quina test', '-out', at(`${id}.csr`));
      openssl('x509', '-req', '-in', at(`${id}.csr`), '-CA', at('ca.pem'), '-CAkey', at('ca.key'), '-set_serial', String(Date.now() + n), '-sha256', '-days', String(days), '-extfile', at(`${id}.ext`), '-out', at(`${id}.pem`));
      return ['.key', '.pem'].map((ext) => fs.readFileSync(at(id + ext), 'utf8')).join('');
    },
  };
}
