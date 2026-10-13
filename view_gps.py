import subprocess

sql = "SELECT id, username, action_type, recorded_at, latitude, longitude FROM shoppers_gps_logs ORDER BY recorded_at DESC LIMIT 30;"
cmd = ['docker', 'exec', '-i', 'postgres_pingodoce', 'psql', '-U', 'postgres', '-d', 'pingodoce', '-t', '-c', sql]
res = subprocess.run(cmd, capture_output=True, text=True)

print('\n' + '='*110)
print(f'{"ID":<5} | {"Shopper":<15} | {"Ação":<15} | {"Data/Hora":<25} | {"Coordenadas (Lat, Lng)"}')
print('='*110)

lines = res.stdout.strip().split('\n')
if not lines or (len(lines) == 1 and not lines[0].strip()):
    print("Nenhum registo de GPS encontrado.")
else:
    for line in lines:
        if not line.strip(): continue
        parts = [p.strip() for p in line.split('|')]
        if len(parts) >= 6:
            coords = f"{parts[4]}, {parts[5]}"
            print(f'{parts[0]:<5} | {parts[1]:<15} | {parts[2]:<15} | {parts[3]:<25} | {coords}')

print('='*110 + '\n')
print("Para ver no mapa, copie as coordenadas e cole no Google Maps.\n")
