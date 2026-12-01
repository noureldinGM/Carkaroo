@echo off
if defined AMEBA_RTOS_DIR if exist "%AMEBA_RTOS_DIR%\env.bat" (
    call "%AMEBA_RTOS_DIR%\env.bat"
    exit /b %ERRORLEVEL%
)
if exist "%~dp0..\ameba-rtos\env.bat" (
    call "%~dp0..\ameba-rtos\env.bat"
    exit /b %ERRORLEVEL%
)
if exist "C:\BW20_Development\ameba-rtos\env.bat" (
    call "C:\BW20_Development\ameba-rtos\env.bat"
    exit /b %ERRORLEVEL%
)
echo [ERROR] Realtek ameba-rtos SDK not found.
echo Set AMEBA_RTOS_DIR or clone ameba-rtos into firmware\ameba-rtos or C:\BW20_Development\ameba-rtos.
echo See firmware\README.md for setup instructions.
exit /b 1
