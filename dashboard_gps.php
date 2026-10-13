<?php
// Configurações
$apiUrl = 'http://165.227.173.57:8080/auth/gps-logs-json';

// Obter os dados da API
$ch = curl_init();
curl_setopt($ch, CURLOPT_URL, $apiUrl);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_TIMEOUT, 10);
$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

$logs = [];
if ($httpCode === 200 && $response) {
    $logs = json_decode($response, true);
    if (!is_array($logs)) {
        $logs = [];
    }
}
?>
<!DOCTYPE html>
<html lang="pt-pt">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>PromoScanner - Dashboard de GPS</title>
    <!-- Incluir Bootstrap para um design limpo e profissional -->
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css" rel="stylesheet">
    <!-- Incluir DataTables para pesquisa e paginação fáceis -->
    <link href="https://cdn.datatables.net/1.13.6/css/dataTables.bootstrap5.min.css" rel="stylesheet">
    <style>
        body { background-color: #f8f9fa; padding-top: 30px; }
        .card { box-shadow: 0 4px 6px rgba(0,0,0,0.1); border: none; border-radius: 12px; }
        .card-header { background-color: #253D06; color: white; border-radius: 12px 12px 0 0 !important; }
        .btn-map { background-color: #8BC43F; color: white; border: none; }
        .btn-map:hover { background-color: #6B9435; color: white; }
    </style>
</head>
<body>

<div class="container mb-5">
    <div class="card">
        <div class="card-header d-flex justify-content-between align-items-center py-3">
            <h4 class="mb-0">📍 PromoScanner - Registos de Localização (GPS)</h4>
            <span class="badge bg-light text-dark">Atualizado em: <?= date('d/m/Y H:i:s') ?></span>
        </div>
        <div class="card-body">
            
            <?php if ($httpCode !== 200): ?>
                <div class="alert alert-danger">
                    Não foi possível contactar o servidor (Código HTTP: <?= $httpCode ?>). O servidor backend pode estar offline ou bloqueado.
                </div>
            <?php else: ?>
                <div class="table-responsive">
                    <table id="gpsTable" class="table table-striped table-hover align-middle">
                        <thead class="table-light">
                            <tr>
                                <th>ID</th>
                                <th>Shopper</th>
                                <th>Ação</th>
                                <th>Data/Hora (Local)</th>
                                <th>Lat, Lng</th>
                                <th>Mapa</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach ($logs as $log): ?>
                                <?php 
                                    $lat = htmlspecialchars($log['latitude'] ?? '');
                                    $lng = htmlspecialchars($log['longitude'] ?? '');
                                    $mapLink = "https://www.google.com/maps/search/?api=1&query={$lat},{$lng}";
                                ?>
                                <script>
                                    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                                        attribution: '&copy; OpenStreetMap contributors'
                                    }).addTo(map);
                                </script>
                                <tr>
                                    <td>#<?= htmlspecialchars($log['id'] ?? '') ?></td>
                                    <td><strong><?= htmlspecialchars($log['username'] ?? '') ?></strong></td>
                                    <td><span class="badge bg-secondary"><?= htmlspecialchars($log['action_type'] ?? '') ?></span></td>
                                    <td><?= htmlspecialchars($log['data_hora'] ?? '') ?></td>
                                    <td><small class="text-muted"><?= $lat ?>, <?= $lng ?></small></td>
                                    <td>
                                        <a href="<?= $mapLink ?>" target="_blank" class="btn btn-sm btn-map text-nowrap">
                                            🗺️ Ver no Google Maps
                                        </a>
                                    </td>
                                </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            <?php endif; ?>

        </div>
    </div>
</div>

<script src="https://code.jquery.com/jquery-3.7.1.min.js"></script>
<script src="https://cdn.datatables.net/1.13.6/js/jquery.dataTables.min.js"></script>
<script src="https://cdn.datatables.net/1.13.6/js/dataTables.bootstrap5.min.js"></script>
<script>
    $(document).ready(function() {
        $('#gpsTable').DataTable({
            "language": {
                "url": "https://cdn.datatables.net/plug-ins/1.13.6/i18n/pt-PT.json"
            },
            "order": [[0, "desc"]], // Ordenar pelo ID (mais recente primeiro)
            "pageLength": 25
        });
    });
</script>
</body>
</html>
