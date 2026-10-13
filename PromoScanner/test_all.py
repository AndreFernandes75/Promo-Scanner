import requests

BASE_URL = "http://165.227.173.57:8080/api"

print("A fazer Login como admin...")
login_res = requests.post(f"{BASE_URL}/auth/login", json={"username": "goncalo", "password": "123456"})
if login_res.status_code != 200:
    print("Falha no login:", login_res.text)
    exit(1)

token = login_res.json().get("token")
headers = {"Authorization": f"Bearer {token}"}

print("\n=== TESTANDO CABAZES ÚNICOS ===")
res = requests.get(f"{BASE_URL}/cabaz/cabazes-unicos?semana=2026-W27", headers=headers)
print(res.json())

print("\n=== TESTANDO LISTA E DIVISÕES (CONTINENTE) ===")
res = requests.get(f"{BASE_URL}/cabaz/search?semana=2026-W27&insignia=CONTINENTE&loja=CONTINENTE&size=2000", headers=headers)
data = res.json().get("content", [])
print(f"Total de Artigos: {len(data)}")

divisoes = set(a.get("descricaoDivisao") for a in data if a.get("descricaoDivisao"))
print(f"Lista de Divisões mapeadas ({len(divisoes)}):", list(divisoes)[:5], "...")

print("\n=== TESTANDO ALERTAS E HISTÓRICO ===")
artigos_com_historico = [a for a in data if a.get("historicoReg") or a.get("historicoPromo")]
print(f"Artigos com histórico ativo: {len(artigos_com_historico)}")
if artigos_com_historico:
    ex = artigos_com_historico[0]
    print(f"Exemplo de Artigo com Histórico -> {ex.get('descricaoArtigo')} (Código: {ex.get('codigoArtigo')})")
    print(f"  Histórico Regular: {ex.get('historicoReg')}")
    print(f"  Histórico Promo: {ex.get('historicoPromo')}")

