@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Download ImageGrains 2.0 IG2 model

echo ============================================================
echo Download ImageGrains 2.0 IG2 Cellpose-SAM model
echo File size is about 1.2 GB. Keep the network connected.
echo ============================================================
echo.

if exist "%~dp0.venv_cellpose\Scripts\python.exe" (
  "%~dp0.venv_cellpose\Scripts\python.exe" "%~dp0download_ig2_model.py"
  goto DONE
)

where conda >nul 2>nul
if not errorlevel 1 (
  conda run -n imagegrains python --version >nul 2>nul
  if not errorlevel 1 (
    conda run --no-capture-output -n imagegrains python "%~dp0download_ig2_model.py"
    goto DONE
  )
)

where py >nul 2>nul
if not errorlevel 1 (
  py -3 "%~dp0download_ig2_model.py"
  goto DONE
)

where python >nul 2>nul
if not errorlevel 1 (
  python "%~dp0download_ig2_model.py"
  goto DONE
)

echo [ERROR] Python was not found. Run INSTALL_CellposeSAM.cmd first.

:DONE
echo.
pause
endlocal
