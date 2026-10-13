import time, urllib.request, json
req = urllib.request.Request("http://165.227.173.57:8080/api/auth/login", data=json.dumps({"username":"goncalo.levelsource@gmail.com","password":"123456"}).encode(), headers={"Content-Type": "application/json"})
t0 = time.time()
try:
    urllib.request.urlopen(req)
except Exception as e:
    pass
print("API response time:", time.time() - t0)
