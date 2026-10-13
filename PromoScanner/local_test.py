import json, urllib.request

req = urllib.request.Request("http://165.227.173.57:8080/api/auth/login", data=json.dumps({"username":"goncalo.levelsource@gmail.com","password":"123456"}).encode(), headers={"Content-Type": "application/json"})
try:
    resp = urllib.request.urlopen(req)
    token = json.loads(resp.read().decode())['token']

    req2 = urllib.request.Request("http://165.227.173.57:8080/api/cabaz/search?semana=202639&insignia=LIDL&loja=LIDL&codigoArtigo=651101&size=1")
    req2.add_header("Authorization", "Bearer " + token)
    resp2 = urllib.request.urlopen(req2)
    data = json.loads(resp2.read().decode())
    print(json.dumps(data, indent=2))
except Exception as e:
    print(e)
