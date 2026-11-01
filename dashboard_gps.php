<?php
/**
 * PromoScanner — Geoportal & Dashboard de GPS para cPanel
 * 
 * Configuração de Conexão à API:
 * 1. Tenta ligação direta à porta 8080 (onde o Spring Boot responde diretamente sem passar por Cloudflare/Nginx).
 * 2. Fallback para a porta 80 com cabeçalho Host.
 * 3. Fallback inteligente no browser via JavaScript (AJAX com CORS) caso o servidor cPanel tenha bloqueios de firewall de saída.
 */

$apiUrl = 'http://165.227.173.57:8080/auth/gps-logs-json';

$ch = curl_init();
curl_setopt($ch, CURLOPT_URL, $apiUrl);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_TIMEOUT, 8);
curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 5);
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    'Accept: application/json',
    'Connection: keep-alive'
]);
curl_setopt($ch, CURLOPT_USERAGENT, 'PromoScanner-Geoportal/1.0');

$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$curlError = curl_error($ch);
curl_close($ch);

// Se a porta 8080 falhar no servidor cPanel, tenta a porta 80 com o Host header
if ($httpCode !== 200) {
    $apiUrlFallback = 'http://165.227.173.57/auth/gps-logs-json';
    $ch2 = curl_init();
    curl_setopt($ch2, CURLOPT_URL, $apiUrlFallback);
    curl_setopt($ch2, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch2, CURLOPT_TIMEOUT, 6);
    curl_setopt($ch2, CURLOPT_CONNECTTIMEOUT, 4);
    curl_setopt($ch2, CURLOPT_HTTPHEADER, [
        'Host: promoscanner.levelsourcelda.com',
        'Accept: application/json',
        'Connection: keep-alive'
    ]);
    curl_setopt($ch2, CURLOPT_USERAGENT, 'Mozilla/5.0');
    $res2 = curl_exec($ch2);
    $code2 = curl_getinfo($ch2, CURLINFO_HTTP_CODE);
    if ($code2 === 200 && $res2) {
        $response = $res2;
        $httpCode = $code2;
        $curlError = '';
    }
    curl_close($ch2);
}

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
    <title>PromoScanner — Geoportal de GPS</title>
    <!-- CSS Bootstrap 5, DataTables & Leaflet -->
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css" rel="stylesheet">
    <link href="https://cdn.datatables.net/1.13.6/css/dataTables.bootstrap5.min.css" rel="stylesheet">
    <link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.2/css/all.min.css" rel="stylesheet">
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
    <style>
        :root {
            --color-primary: #6B9435;
            --color-secondary: #8BC43F;
            --color-dark: #253D06;
            --color-bg: #f4f6f8;
            --color-white: #ffffff;
        }

        body { 
            background-color: var(--color-bg); 
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            color: #333;
            margin: 0;
            padding: 0;
        }
        
        .navbar-custom {
            background-color: var(--color-primary);
            padding: 0.9rem 2rem;
            color: var(--color-white);
            box-shadow: 0 4px 10px rgba(0,0,0,0.06);
        }
        
        .navbar-custom h3 {
            margin: 0;
            font-weight: 700;
            font-size: 1.35rem;
            display: flex;
            align-items: center;
            gap: 10px;
        }

        .main-container {
            padding: 24px;
        }

        .card-custom {
            background-color: var(--color-white);
            border-radius: 16px;
            border: none;
            box-shadow: 0 4px 16px rgba(0,0,0,0.08);
            overflow: hidden;
        }

        .card-header-custom {
            background-color: var(--color-dark);
            color: var(--color-white);
            padding: 18px 24px;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }

        .card-header-custom h4 {
            margin: 0;
            font-size: 1.25rem;
            font-weight: 600;
        }

        #gpsMap {
            width: 100%;
            height: 480px;
            border-bottom: 2px solid #eef0f2;
            z-index: 1;
        }

        .filter-bar {
            background: #fafbfc;
            padding: 14px 24px;
            border-bottom: 1px solid #edf0f2;
            display: flex;
            flex-wrap: wrap;
            gap: 16px;
            align-items: center;
            justify-content: space-between;
        }

        .filter-pill {
            cursor: pointer;
            border: 1px solid #dee2e6;
            border-radius: 20px;
            padding: 5px 14px;
            font-size: 0.85rem;
            background: #fff;
            font-weight: 500;
            transition: all 0.2s ease;
            user-select: none;
        }

        .filter-pill:hover {
            border-color: var(--color-secondary);
            background: #f8faf5;
        }

        .filter-pill.active {
            background: var(--color-primary);
            color: #fff;
            border-color: var(--color-primary);
        }

        .badge-action {
            font-weight: 700;
            padding: 6px 10px;
            border-radius: 6px;
            font-size: 0.78rem;
            display: inline-block;
        }

        .badge-login {
            background-color: rgba(13, 110, 253, 0.12);
            color: #0d6efd;
            border: 1px solid rgba(13, 110, 253, 0.25);
        }

        .badge-descarregar {
            background-color: rgba(253, 126, 20, 0.12);
            color: #fd7e14;
            border: 1px solid rgba(253, 126, 20, 0.25);
        }

        .badge-submeter {
            background-color: rgba(25, 135, 84, 0.12);
            color: #198754;
            border: 1px solid rgba(25, 135, 84, 0.25);
        }

        .badge-inicio {
            background-color: rgba(111, 66, 193, 0.12);
            color: #6f42c1;
            border: 1px solid rgba(111, 66, 193, 0.25);
        }

        .badge-em-recolha {
            background-color: rgba(13, 202, 240, 0.15);
            color: #087990;
            border: 1px solid rgba(13, 202, 240, 0.35);
        }

        .badge-other {
            background-color: rgba(108, 117, 125, 0.12);
            color: #6c757d;
            border: 1px solid rgba(108, 117, 125, 0.25);
        }

        .btn-map { 
            background-color: var(--color-secondary); 
            color: var(--color-white); 
            border: none;
            border-radius: 8px;
            font-weight: 600;
            padding: 5px 12px;
            font-size: 0.85rem;
            transition: all 0.2s ease;
            text-decoration: none;
            display: inline-flex;
            align-items: center;
            gap: 6px;
        }
        .btn-map:hover { 
            background-color: var(--color-primary); 
            color: var(--color-white);
            transform: translateY(-1px);
        }

        .table-container {
            padding: 24px;
        }

        .leaflet-popup-content-wrapper {
            border-radius: 12px;
            box-shadow: 0 4px 18px rgba(0,0,0,0.18);
        }
        
        .stat-badge {
            background: rgba(255, 255, 255, 0.15);
            padding: 6px 14px;
            border-radius: 20px;
            font-size: 0.85rem;
            color: #fff;
        }
    </style>
</head>
<body>

<nav class="navbar-custom">
    <div class="container-fluid d-flex justify-content-between align-items-center">
        <h3><i class="fa-solid fa-map-location-dot"></i> PromoScanner — Geoportal</h3>
        <div class="d-flex align-items-center gap-3">
            <span class="stat-badge"><i class="fa-solid fa-satellite-dish text-light me-1"></i> <span id="logCount"><?= count($logs) ?></span> transmissões</span>
            <span class="stat-badge"><i class="fa-solid fa-clock me-1"></i> <span id="lastUpdate"><?= date('d/m/Y H:i') ?></span></span>
        </div>
    </div>
</nav>

<div class="container-fluid main-container">
    <div class="card card-custom">
        <div class="card-header-custom">
            <div>
                <h4><i class="fa-solid fa-earth-europe me-2"></i>Monitorização de Shoppers no Terreno</h4>
                <small class="text-white-50">Localizações captadas em Login, Descarregar e Submeter</small>
            </div>
            <div class="d-flex align-items-center gap-2">
                <button id="btnRefresh" class="btn btn-sm btn-outline-light rounded-pill px-3">
                    <i class="fa-solid fa-arrows-rotate me-1" id="refreshIcon"></i> Atualizar Agora
                </button>
            </div>
        </div>

        <!-- Barra de Filtros -->
        <div class="filter-bar">
            <div class="d-flex align-items-center gap-2 flex-wrap">
                <span class="text-muted small fw-bold">Ação:</span>
                <span class="filter-pill active" data-action="ALL">Todos</span>
                <span class="filter-pill" data-action="LOGIN"><i class="fa-solid fa-right-to-bracket text-primary me-1"></i>Login</span>
                <span class="filter-pill" data-action="DESCARREGAR"><i class="fa-solid fa-cloud-arrow-down text-warning me-1"></i>Descarregar</span>
                <span class="filter-pill" data-action="INICIO_RECOLHA"><i class="fa-solid fa-play me-1" style="color: #6f42c1;"></i>Início</span>
                <span class="filter-pill" data-action="EM_RECOLHA"><i class="fa-solid fa-person-walking text-info me-1"></i>Em Recolha</span>
                <span class="filter-pill" data-action="SUBMETER"><i class="fa-solid fa-circle-check text-success me-1"></i>Submeter</span>
            </div>

            <div class="d-flex align-items-center gap-2">
                <span class="text-muted small fw-bold">Shopper:</span>
                <select id="shopperSelect" class="form-select form-select-sm" style="min-width: 170px;">
                    <option value="ALL">Todos os Shoppers</option>
                </select>
                <div class="form-check form-switch ms-3 mb-0">
                    <input class="form-check-input" type="checkbox" id="onlyLatestSwitch" checked>
                    <label class="form-check-label small text-muted" for="onlyLatestSwitch">Apenas última posição</label>
                </div>
            </div>
        </div>
        
        <!-- Alerta Dinâmico de Falha (Se houver) -->
        <div id="connectionAlert" class="p-4" style="display: <?= ($httpCode !== 200 && empty($logs)) ? 'block' : 'none' ?>;">
            <div class="alert alert-warning d-flex align-items-center mb-0" role="alert">
                <i class="fa-solid fa-circle-notch fa-spin fs-4 me-3 text-warning" id="alertIcon"></i>
                <div id="alertText">
                    <strong>A ligar ao servidor central via navegador...</strong>
                    <br><small class="text-muted">A tentar obter dados diretamente da porta 8080 caso o servidor cPanel tenha restrições de firewall de saída.</small>
                </div>
            </div>
        </div>

        <!-- Mapa Leaflet -->
        <div id="gpsMap"></div>

        <!-- Tabela DataTables -->
        <div class="table-container">
            <table id="gpsTable" class="table table-hover align-middle w-100">
                <thead class="table-light">
                    <tr>
                        <th width="8%">ID</th>
                        <th width="20%">Shopper</th>
                        <th width="15%">Ação</th>
                        <th width="20%">Data e Hora</th>
                        <th width="12%">Precisão</th>
                        <th width="15%">Coordenadas</th>
                        <th width="10%" class="text-end">Navegar</th>
                    </tr>
                </thead>
                <tbody id="gpsTableBody">
                    <?php foreach ($logs as $log): ?>
                        <?php 
                            $lat = htmlspecialchars($log['latitude'] ?? '');
                            $lng = htmlspecialchars($log['longitude'] ?? '');
                            $mapLink = "https://www.google.com/maps/search/?api=1&query={$lat},{$lng}";
                            $act = htmlspecialchars($log['action_type'] ?? '');
                            $badgeClass = "badge-other";
                            if (stripos($act, 'LOGIN') !== false) $badgeClass = "badge-login";
                            else if (stripos($act, 'DESCARREGAR') !== false || stripos($act, 'BASKET') !== false) $badgeClass = "badge-descarregar";
                            else if (stripos($act, 'INICIO') !== false) $badgeClass = "badge-inicio";
                            else if (stripos($act, 'EM_RECOLHA') !== false) $badgeClass = "badge-em-recolha";
                            else if (stripos($act, 'SUBMETER') !== false) $badgeClass = "badge-submeter";
                            $acc = !empty($log['accuracy']) ? ('±' . round($log['accuracy']) . ' m') : '-';
                        ?>
                        <tr>
                            <td class="text-muted fw-bold">#<?= htmlspecialchars($log['id'] ?? '') ?></td>
                            <td>
                                <div class="d-flex align-items-center">
                                    <div class="bg-light rounded-circle p-2 me-2 text-center" style="width: 32px; height: 32px; border: 1px solid #ddd; line-height: 14px;">
                                        <i class="fa-solid fa-user text-muted small"></i>
                                    </div>
                                    <strong class="text-dark"><?= htmlspecialchars($log['username'] ?? '') ?></strong>
                                </div>
                            </td>
                            <td><span class="badge-action <?= $badgeClass ?>"><?= $act ?></span></td>
                            <td class="text-muted"><i class="fa-regular fa-clock me-1"></i><?= htmlspecialchars($log['data_hora'] ?? '') ?></td>
                            <td><span class="badge bg-light text-secondary border"><?= $acc ?></span></td>
                            <td><code class="text-secondary bg-light px-2 py-1 rounded small"><?= $lat ?>, <?= $lng ?></code></td>
                            <td class="text-end">
                                <a href="<?= $mapLink ?>" target="_blank" class="btn btn-map shadow-sm">
                                    <i class="fa-solid fa-location-arrow"></i> Trajeto
                                </a>
                            </td>
                        </tr>
                    <?php endforeach; ?>
                </tbody>
            </table>
        </div>
    </div>
</div>

<script src="https://code.jquery.com/jquery-3.7.1.min.js"></script>
<script src="https://cdn.datatables.net/1.13.6/js/jquery.dataTables.min.js"></script>
<script src="https://cdn.datatables.net/1.13.6/js/dataTables.bootstrap5.min.js"></script>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
    var map;
    var markersLayer;
    var allLogs = <?= json_encode($logs) ?> || [];
    var currentActionFilter = "ALL";
    var currentShopperFilter = "ALL";
    var dataTableInstance = null;

    function getMarkerIcon(actionType) {
        var color = "green";
        var act = (actionType || "").toUpperCase();
        if (act.includes("LOGIN")) color = "blue";
        else if (act.includes("DESCARREGAR") || act.includes("BASKET")) color = "orange";
        else if (act.includes("INICIO")) color = "violet";
        else if (act.includes("EM_RECOLHA")) color = "gold";
        else if (act.includes("SUBMETER")) color = "green";
        else color = "grey";

        return L.icon({
            iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-' + color + '.png',
            shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
            iconSize: [25, 41],
            iconAnchor: [12, 41],
            popupAnchor: [1, -34],
            shadowSize: [41, 41]
        });
    }

    function getBadgeClass(actionType) {
        var act = (actionType || "").toUpperCase();
        if (act.includes("LOGIN")) return "badge-login";
        if (act.includes("DESCARREGAR") || act.includes("BASKET")) return "badge-descarregar";
        if (act.includes("INICIO")) return "badge-inicio";
        if (act.includes("EM_RECOLHA")) return "badge-em-recolha";
        if (act.includes("SUBMETER")) return "badge-submeter";
        return "badge-other";
    }

    function initMap() {
        map = L.map('gpsMap').setView([39.3999, -8.2245], 7);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors'
        }).addTo(map);
        markersLayer = L.layerGroup().addTo(map);
    }

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function updateMapAndTable() {
        if (!markersLayer) return;
        markersLayer.clearLayers();

        var onlyLatest = $('#onlyLatestSwitch').is(':checked');
        var filteredLogs = allLogs.filter(function(log) {
            var matchAction = (currentActionFilter === "ALL") || (log.action_type === currentActionFilter);
            var matchShopper = (currentShopperFilter === "ALL") || (log.username === currentShopperFilter);
            return matchAction && matchShopper;
        });

        var mapItems = [];
        if (onlyLatest) {
            var latestByShopper = {};
            filteredLogs.forEach(function(log) {
                if (!latestByShopper[log.username]) {
                    latestByShopper[log.username] = log;
                    mapItems.push(log);
                }
            });
        } else {
            mapItems = filteredLogs;
        }

        var bounds = [];
        mapItems.forEach(function(log) {
            var lat = parseFloat(log.latitude);
            var lng = parseFloat(log.longitude);
            if (!isNaN(lat) && !isNaN(lng)) {
                var icon = getMarkerIcon(log.action_type);
                var marker = L.marker([lat, lng], { icon: icon });

                var mapLink = "https://www.google.com/maps/search/?api=1&query=" + lat + "," + lng;
                var popupHtml = `
                    <div style="min-width: 190px; text-align: center; padding: 4px;">
                        <h6 style="color: var(--color-dark); margin-bottom: 6px; font-weight: bold;">
                            <i class="fa-solid fa-user me-1"></i> ${escapeHtml(log.username)}
                        </h6>
                        <span class="badge-action ${getBadgeClass(log.action_type)} mb-2">${escapeHtml(log.action_type)}</span><br>
                        <small class="text-muted"><i class="fa-solid fa-calendar-days me-1"></i> ${escapeHtml(log.data_hora || '')}</small><br>
                        ${log.accuracy ? '<small class="text-muted"><i class="fa-solid fa-crosshairs me-1"></i> ±' + Math.round(log.accuracy) + 'm</small><br>' : ''}
                        <hr style="margin: 8px 0;">
                        <a href="${mapLink}" target="_blank" class="btn btn-sm btn-map w-100 justify-content-center">
                            <i class="fa-solid fa-location-arrow me-1"></i> Abrir no Google Maps
                        </a>
                    </div>
                `;
                marker.bindPopup(popupHtml);
                markersLayer.addLayer(marker);
                bounds.push([lat, lng]);
            }
        });

        if (bounds.length > 0) {
            map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
        }

        if (dataTableInstance) {
            dataTableInstance.clear();
            filteredLogs.forEach(function(log) {
                var lat = escapeHtml(String(log.latitude || ''));
                var lng = escapeHtml(String(log.longitude || ''));
                var mapLink = "https://www.google.com/maps/search/?api=1&query=" + lat + "," + lng;
                var accuracyTxt = log.accuracy ? ("±" + Math.round(log.accuracy) + " m") : "-";

                dataTableInstance.row.add([
                    `<span class="text-muted fw-bold">#${escapeHtml(String(log.id || ''))}</span>`,
                    `<div class="d-flex align-items-center">
                        <div class="bg-light rounded-circle p-2 me-2 text-center" style="width: 32px; height: 32px; border: 1px solid #ddd; line-height: 14px;">
                            <i class="fa-solid fa-user text-muted small"></i>
                        </div>
                        <strong class="text-dark">${escapeHtml(log.username || '')}</strong>
                     </div>`,
                    `<span class="badge-action ${getBadgeClass(log.action_type)}">${escapeHtml(log.action_type || '')}</span>`,
                    `<span class="text-muted"><i class="fa-regular fa-clock me-1"></i>${escapeHtml(log.data_hora || '')}</span>`,
                    `<span class="badge bg-light text-secondary border">${accuracyTxt}</span>`,
                    `<code class="text-secondary bg-light px-2 py-1 rounded small">${lat}, ${lng}</code>`,
                    `<div class="text-end">
                        <a href="${mapLink}" target="_blank" class="btn btn-map shadow-sm">
                            <i class="fa-solid fa-location-arrow"></i> Trajeto
                        </a>
                     </div>`
                ]);
            });
            dataTableInstance.draw();
        }
    }

    function populateShopperFilter() {
        var currentSelected = $('#shopperSelect').val();
        var shoppersSet = {};
        allLogs.forEach(function(l) {
            if (l.username) shoppersSet[l.username] = true;
        });

        var select = $('#shopperSelect');
        select.find('option:not([value="ALL"])').remove();
        Object.keys(shoppersSet).sort().forEach(function(u) {
            select.append(`<option value="${escapeHtml(u)}">${escapeHtml(u)}</option>`);
        });

        if (shoppersSet[currentSelected]) {
            select.val(currentSelected);
        } else {
            select.val('ALL');
            currentShopperFilter = 'ALL';
        }
    }

    function fetchLogsFromClient() {
        $('#refreshIcon').addClass('fa-spin');
        var apiUrl = 'http://165.227.173.57:8080/auth/gps-logs-json';

        $.getJSON(apiUrl)
            .done(function(data) {
                if (Array.isArray(data) && data.length > 0) {
                    allLogs = data;
                    $('#logCount').text(allLogs.length);
                    $('#lastUpdate').text(new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
                    $('#connectionAlert').hide();
                    populateShopperFilter();
                    updateMapAndTable();
                }
            })
            .fail(function(err) {
                console.log("Client fetch error:", err);
                if (allLogs.length === 0) {
                    $('#connectionAlert').show();
                    $('#alertIcon').removeClass('fa-circle-notch fa-spin').addClass('fa-triangle-exclamation');
                    $('#alertText').html('<strong>Aviso de Conexão:</strong> Não foi possível carregar os registos de GPS. Verifique a conectividade de rede à porta 8080.');
                }
            })
            .always(function() {
                setTimeout(function() {
                    $('#refreshIcon').removeClass('fa-spin');
                }, 400);
            });
    }

    $(document).ready(function() {
        initMap();

        dataTableInstance = $('#gpsTable').DataTable({
            "language": {
                "url": "https://cdn.datatables.net/plug-ins/1.13.6/i18n/pt-PT.json"
            },
            "order": [[0, "desc"]],
            "pageLength": 10
        });

        $('.filter-pill').click(function() {
            $('.filter-pill').removeClass('active');
            $(this).addClass('active');
            currentActionFilter = $(this).data('action');
            updateMapAndTable();
        });

        $('#shopperSelect').change(function() {
            currentShopperFilter = $(this).val();
            updateMapAndTable();
        });

        $('#onlyLatestSwitch').change(function() {
            updateMapAndTable();
        });

        $('#btnRefresh').click(function() {
            fetchLogsFromClient();
        });

        // Se o PHP já obteve logs com sucesso, renderiza logo; senão, o cliente tenta de imediato
        if (allLogs && allLogs.length > 0) {
            populateShopperFilter();
            updateMapAndTable();
        } else {
            fetchLogsFromClient();
        }

        // Auto-refresh a cada 30 segundos
        setInterval(fetchLogsFromClient, 30000);
    });
</script>
</body>
</html>
