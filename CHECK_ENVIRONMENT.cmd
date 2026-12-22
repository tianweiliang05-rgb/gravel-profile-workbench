@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Gravel Workbench - Environment Diagnostics

echo Gravel Workbench environment diagnostics
echo Folder: %CD%
echo.
echo [Python launcher]
where py 2>nul
py -0p 2>nul
echo.
echo [Python]
where python 2>nul
python --version 2>nul
echo.
echo [Conda]
where conda 2>nul
conda --version 2>nul
echo.
echo [Local venv]
if exist "%~dp0.venv_cellpose\Scripts\python.exe" (
  "%~dp0.venv_cellpose\Scripts\python.exe" --version
  "%~dp0.venv_cellpose\Scripts\python.exe" -c "import importlib.util; print('cellpose:', bool(importlib.util.find_spec('cellpose'))); print('imagegrains:', bool(importlib.util.find_spec('imagegrains'))); import torch; print('torch:', torch.__version__); print('CUDA:', torch.cuda.is_available())" 2>nul
) else (
  echo Not created.
)
echo.
echo Press any key to close.
pause >nul
endlocal
