#!/usr/bin/env bash
# Creates a local HTTPS certificate for the demo laptop using only openssl (built into macOS/Linux).
#
#   1. A "ResQGrid Local Dev CA" that the demo phone trusts once.
#      It is name-constrained: it can only vouch for localhost and private LAN addresses
#      (10.x, 172.16-31.x, 192.168.x), never for real websites.
#   2. A server certificate for localhost + this laptop's current LAN IPs, signed by that CA.
#
# Usage:  bash tools/https-check/make-certs.sh
# Re-run after the laptop's Wi-Fi IP changes (the CA is reused, so the phone does not need it again).
# Output: .certs/ (gitignored). Never commit or share .certs/ca.key.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$ROOT/.certs"
mkdir -p "$OUT"
chmod 700 "$OUT"
cd "$OUT"

# ---- 1. CA (created once, reused) -------------------------------------------
if [[ ! -f ca.key || ! -f ca.crt ]]; then
  cat > ca.cnf <<'EOF'
[req]
distinguished_name = dn
prompt = no
x509_extensions = v3_ca
[dn]
CN = ResQGrid Local Dev CA (hackathon only)
O = The Mavericks
[v3_ca]
basicConstraints = critical, CA:TRUE, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
nameConstraints = critical, permitted;DNS:localhost, permitted;IP:127.0.0.0/255.0.0.0, permitted;IP:10.0.0.0/255.0.0.0, permitted;IP:172.16.0.0/255.240.0.0, permitted;IP:192.168.0.0/255.255.0.0
EOF
  openssl req -x509 -new -nodes -newkey rsa:2048 -sha256 -days 30 \
    -keyout ca.key -out ca.crt -config ca.cnf
  chmod 600 ca.key
  echo "Created new CA: .certs/ca.crt (valid 30 days)"
else
  echo "Reusing existing CA: .certs/ca.crt"
fi

# ---- 2. Server certificate for localhost + current LAN IPs --------------------
IPS=$(node -e "const n=require('os').networkInterfaces();console.log(Object.values(n).flat().filter(a=>a&&a.family==='IPv4').map(a=>a.address).join(' '))")
SAN="DNS:localhost"
for ip in $IPS; do SAN="$SAN,IP:$ip"; done

cat > server.cnf <<EOF
[req]
distinguished_name = dn
prompt = no
[dn]
CN = ResQGrid demo laptop
[v3_srv]
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = $SAN
EOF

openssl req -new -nodes -newkey rsa:2048 -sha256 \
  -keyout server.key -out server.csr -config server.cnf
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out server.crt -days 30 -sha256 -extfile server.cnf -extensions v3_srv
chmod 600 server.key
rm -f server.csr

# Android installs CA certificates from a .crt (PEM) file; keep a copy with a clear name.
cp ca.crt resqgrid-ca.crt

echo
echo "Server certificate covers: $SAN"
echo "Done. Start the check page with: npm run https-check"
