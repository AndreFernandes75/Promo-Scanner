import hmac
import hashlib
import base64
import json
import time
import urllib.request
import urllib.parse

secret = b"my-super-secret-key-my-super-secret-key"
payload = {"sub": "claudia", "iat": int(time.time()), "exp": int(time.time()) + 3600}
def b64url(data): return base64.urlsafe_b64encode(data).rstrip(b'=').decode('utf-8')
h_b64 = b64url(json.dumps({"alg": "HS256", "typ": "JWT"}).encode('utf-8'))
p_b64 = b64url(json.dumps(payload).encode('utf-8'))
sig = hmac.new(secret, f"{h_b64}.{p_b64}".encode('utf-8'), hashlib.sha256).digest()
jwt_token = f"{h_b64}.{p_b64}.{b64url(sig)}"

params = urllib.parse.urlencode({
    "semana": "202641",
    "insignia": "ALDI",
    "loja": "Alverca",
    "codigoArtigo": "250119"
})
url = f"http://165.227.173.57:8080/api/cabaz/search?{params}"

req = urllib.request.Request(
    url,
    headers={"Authorization": "Bearer " + jwt_token}
)

resp = urllib.request.urlopen(req)
data = json.loads(resp.read().decode('utf-8'))
content = data.get("content", [])
print(f"Found {len(content)} articles for 250119:")
for a in content:
    print("Artigo:", a.get("codigoArtigo"), "| Desc:", a.get("descricaoArtigo"), "| TipoMarca:", a.get("tipoMarca"))
