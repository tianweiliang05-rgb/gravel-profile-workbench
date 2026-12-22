@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Gravel Workbench - Cellpose-SAM Installer

echo ============================================================
echo Gravel Workbench v5.6.0 - ImageGrains / Cellpose-SAM Installer
echo ============================================================
echo.
echo Installer started successfully.
echo Working directory: %CD%
echo.

set "LOG=%~dp0install_CellposeSAM.log"
>"%LOG%" echo ==== Cellpose-SAM install log ====
>>"%LOG%" echo Started: %DATE% %TIME%
>>"%LOG%" echo Folder: %CD%

if exist "%~dp0.venv_cellpose\Scripts\python.exe" goto VENV_READY

where conda >nul 2>nul
if not errorlevel 1 goto CONDA_INSTALL

echo [1/4] Conda not found. Looking for Python 3.10/3.11...
set "BASEPY="

where py >nul 2>nul
if errorlevel 1 goto TRY_PYTHON_CMD
py -3.11 -c "import sys; print(sys.version)" >nul 2>nul
if not errorlevel 1 set "BASEPY=py -3.11"
if defined BASEPY goto VENV_INSTALL
py -3.10 -c "import sys; print(sys.version)" >nul 2>nul
if not errorlevel 1 set "BASEPY=py -3.10"
if defined BASEPY goto VENV_INSTALL
py -3 -c "import sys; print(sys.version)" >nul 2>nul
if not errorlevel 1 set "BASEPY=py -3"
if defined BASEPY goto VENV_INSTALL

:TRY_PYTHON_CMD
where python >nul 2>nul
if errorlevel 1 goto NO_PYTHON
python -c "import sys; print(sys.version)" >nul 2>nul
if errorlevel 1 goto NO_PYTHON
set "BASEPY=python"
goto VENV_INSTALL

:VENV_INSTALL
echo [2/4] Python found: %BASEPY%
%BASEPY% -c "import sys; print('Python:',sys.version); print('Executable:',sys.executable)" >>"%LOG%" 2>&1

if exist "%~dp0.venv_cellpose\Scripts\python.exe" goto VENV_READY

echo [2/4] Creating local environment .venv_cellpose ...
%BASEPY% -m venv "%~dp0.venv_cellpose" >>"%LOG%" 2>&1
if errorlevel 1 goto FAIL

:VENV_READY
set "VPY=%~dp0.venv_cellpose\Scripts\python.exe"
if not exist "%VPY%" goto FAIL

echo [3/4] Upgrading pip. This can take a minute...
"%VPY%" -m pip install --upgrade pip >>"%LOG%" 2>&1
if errorlevel 1 goto FAIL

echo [3/4] Installing ImageGrains 2.x and Cellpose-SAM...
echo       This may take several minutes. Please do not close this window.
"%VPY%" -m pip install "imagegrains>=2.0,<3" >>"%LOG%" 2>&1
if errorlevel 1 goto FAIL

echo [4/4] Verifying installation...
"%VPY%" -c "import cellpose, imagegrains, torch; print('cellpose import: OK'); print('imagegrains import: OK'); print('torch:', torch.__version__); print('CUDA available:', torch.cuda.is_available())" >>"%LOG%" 2>&1
if errorlevel 1 goto FAIL
>"%~dp0.cellpose_python.txt" echo %VPY%
goto SUCCESS

:CONDA_INSTALL
echo [1/4] Conda detected.
echo [2/4] Checking environment: imagegrains ...
call conda run -n imagegrains python --version >>"%LOG%" 2>&1
if not errorlevel 1 goto CONDA_READY

echo [2/4] Creating Conda environment imagegrains with Python 3.10 ...
call conda create -y -n imagegrains -c conda-forge python=3.10 imagecodecs nomkl >>"%LOG%" 2>&1
if errorlevel 1 goto FAIL

:CONDA_READY
echo [3/4] Installing ImageGrains 2.x and Cellpose-SAM...
echo       This may take several minutes. Please do not close this window.
call conda run -n imagegrains python -m pip install --upgrade pip >>"%LOG%" 2>&1
if errorlevel 1 goto FAIL
call conda run -n imagegrains python -m pip install "imagegrains>=2.0,<3" >>"%LOG%" 2>&1
if errorlevel 1 goto FAIL

echo [4/4] Verifying installation...
call conda run -n imagegrains python -c "import cellpose, imagegrains, torch; print('cellpose import: OK'); print('imagegrains import: OK'); print('torch:', torch.__version__); print('CUDA available:', torch.cuda.is_available())" >>"%LOG%" 2>&1
if errorlevel 1 goto FAIL
>"%~dp0.cellpose_python.txt" echo conda:imagegrains
goto SUCCESS

:NO_PYTHON
echo.
echo [ERROR] Python 3 and Conda were not found.
echo Install Python 3.10/3.11 or Miniforge, then run this installer again.
echo.
echo Diagnostic log: %LOG%
>>"%LOG%" echo ERROR: Python/Conda not found.
pause
exit /b 2

:FAIL
echo.
echo [ERROR] Installation failed.
echo The command window will stay open so you can read this message.
echo Diagnostic log: %LOG%
echo.
echo ---- Last lines of log ----
powershell.exe -NoProfile -Command "if(Test-Path -LiteralPath '%LOG%'){Get-Content -LiteralPath '%LOG%' -Tail 35}" 2>nul
echo ---------------------------
echo.
pause
exit /b 1

:SUCCESS
echo.
echo ============================================================
echo Installation completed successfully.
echo ============================================================
if exist "%~dp0models\IG2_full_set_cp_SAM" (
  echo Existing IG2 model found: models\IG2_full_set_cp_SAM
  echo No model download is needed.
) else (
  echo [WARNING] models\IG2_full_set_cp_SAM was not found.
)
echo Run test_ig2_model.py to verify model loading and inference.
echo Diagnostic log: %LOG%
echo.
pause
exit /b 0
