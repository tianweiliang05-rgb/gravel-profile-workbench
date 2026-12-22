@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Gravel Workbench v5.6.0

echo Starting Gravel Workbench...

if exist "%~dp0.venv_cellpose\Scripts\python.exe" (
  echo Using local environment: .venv_cellpose
  "%~dp0.venv_cellpose\Scripts\python.exe" "%~dp0launch.py"
  if errorlevel 1 goto FAIL
  goto END
)

where conda >nul 2>nul
if not errorlevel 1 (
  conda run -n imagegrains python --version >nul 2>nul
  if not errorlevel 1 (
    echo Using Conda environment: imagegrains
    conda run --no-capture-output -n imagegrains python "%~dp0launch.py"
    if errorlevel 1 goto FAIL
    goto END
  )
)

where py >nul 2>nul
if not errorlevel 1 (
  echo Cellpose environment not found; starting with system Python.
  py -3 "%~dp0launch.py"
  if errorlevel 1 goto FAIL
  goto END
)

where python >nul 2>nul
if not errorlevel 1 (
  echo Cellpose environment not found; starting with system Python.
  python "%~dp0launch.py"
  if errorlevel 1 goto FAIL
  goto END
)

echo Python 3 is not installed. Opening offline tools only.
start "" "%~dp0index.html"
pause
goto END

:FAIL
echo.
echo [ERROR] The local service stopped unexpectedly.
echo Run INSTALL_CellposeSAM.cmd first, then try again.
echo.
pause

:END
endlocal

