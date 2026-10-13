import hmac
import hashlib
import base64
import json
import time
import urllib.request
import subprocess

secret = b"my-super-secret-key-my-super-secret-key"
payload = {"sub": "claudia", "iat": int(time.time()), "exp": int(time.time()) + 3600}
def b64url(data): return base64.urlsafe_b64encode(data).rstrip(b'=').decode('utf-8')
h_b64 = b64url(json.dumps({"alg": "HS256", "typ": "JWT"}).encode('utf-8'))
p_b64 = b64url(json.dumps(payload).encode('utf-8'))
sig = hmac.new(secret, f"{h_b64}.{p_b64}".encode('utf-8'), hashlib.sha256).digest()
jwt_token = f"{h_b64}.{p_b64}.{b64url(sig)}"

def send_bulk(items):
    req = urllib.request.Request(
        "http://165.227.173.57:8080/api/cabaz/bulk",
        data=json.dumps(items).encode('utf-8'),
        headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + jwt_token
        }
    )
    resp = urllib.request.urlopen(req)
    return json.loads(resp.read().decode('utf-8'))

def run_psql(query):
    cmd = [
        "ssh", "-o", "StrictHostKeyChecking=no", "root@165.227.173.57",
        f"docker exec -i postgres_pingodoce psql -U postgres -d pingodoce -c \"{query}\""
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return res.stdout.decode('utf-8', errors='ignore')

print("--- 1. Testing save WITHOUT promotion (temPromocao: false, precoPromocao: null) ---")
body_no_promo = [{
    "semana": "202641",
    "insignia": "ALDI",
    "loja": "Alverca",
    "codigoArtigo": "691349",
    "precoRegular": 1.50,
    "precoPromocao": None,
    "temPromocao": False,
    "conteudoLiquido": "0.6",
    "umv": "UN"
}]
res_no_promo = send_bulk(body_no_promo)
print("API Response:", res_no_promo)

print("DB check:")
print(run_psql("SELECT id, codigo_artigo, preco_regular, preco_convertido, preco_promocao, preco_promo_convertido, tem_promocao FROM cabaz_recolha WHERE codigo_artigo = '691349';"))

print("\n--- 2. Testing save WITH promotion (temPromocao: true, precoPromocao: 1.20) ---")
body_with_promo = [{
    "semana": "202641",
    "insignia": "ALDI",
    "loja": "Alverca",
    "codigoArtigo": "691349",
    "precoRegular": 1.50,
    "precoPromocao": 1.20,
    "temPromocao": True,
    "conteudoLiquido": "0.6",
    "umv": "UN"
}]
res_with_promo = send_bulk(body_with_promo)
print("API Response:", res_with_promo)

print("DB check:")
print(run_psql("SELECT id, codigo_artigo, preco_regular, preco_convertido, preco_promocao, preco_promo_convertido, tem_promocao FROM cabaz_recolha WHERE codigo_artigo = '691349';"))
