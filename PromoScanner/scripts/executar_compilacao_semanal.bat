@echo off
chcp 65001 > nul
title Promo-Scanner: Compilação Semanal Oficial
echo =======================================================
echo    Promo-Scanner: COMPILAÇÃO SEMANAL OFICIAL
echo =======================================================
echo.
cd /d "C:\Users\gonca\Desktop\site\Promo-Scanner"
python "PromoScanner\scripts\compilacao_semanal_oficial.py" --env prod
echo.
echo =======================================================
echo Concluido! Ficheiro gerado no Desktop e na pasta oficial.
echo =======================================================
if not "%1"=="--no-pause" pause
