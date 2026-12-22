@echo off
chcp 65001 >nul
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
cd /d "%~dp0"
echo Smart Keys - встановлення Office 2019 Professional Plus українською (без інтернету).
echo Інші версії Office буде видалено. Не закривайте це вікно.
echo.
setup.exe /configure "%~dp0configuration.xml"
echo.
echo Готово. Відкрийте Word - Файл - Обліковий запис - Змінити ключ продукту і введіть ключ із листа.
echo Підтримка: t.me/roman_support_ua
pause
