import paramiko
ssh = paramiko.SSHClient()
ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
ssh.connect('165.227.173.57', username='root')

stdin, stdout, stderr = ssh.exec_command("docker exec -i spring_pingodoce bash -c \"curl -s -X POST -H 'Content-Type: application/json' -d '{\\\"username\\\":\\\"goncalo.levelsource@gmail.com\\\",\\\"password\\\":\\\"123456\\\"}' http://localhost:8080/api/auth/login > /tmp/login.json && TOKEN=\\$(grep -o '\\\"token\\\":\\\"[^\\\"]*' /tmp/login.json | cut -d'\\\"' -f4) && curl -s -H \\\"Authorization: Bearer \\$TOKEN\\\" 'http://localhost:8080/api/cabaz/search?semana=202639&insignia=LIDL&loja=LIDL&codigoArtigo=651101&size=1'\"")

print(stdout.read().decode())
