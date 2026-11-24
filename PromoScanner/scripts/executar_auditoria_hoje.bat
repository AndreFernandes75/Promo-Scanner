@echo off
chcp 65001 > nul
title Promo-Scanner: Auditoria Diária 20h30
echo =======================================================
echo    Promo-Scanner: AUDITORIA DIARIA DAS 20:30
echo =======================================================
echo.
cd /d "C:\Users\gonca\Desktop\site\Promo-Scanner"
python "PromoScanner\scripts\auditoria_diaria_20h30.py" --env prod
echo.
echo =======================================================
echo Concluido! Pode fechar esta janela.
echo =======================================================
if not "%1"=="--no-pause" pause
