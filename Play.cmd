@echo off
rem ---------------------------------------------------------------------------
rem  KINETIC LAB launcher
rem  Opens the game in its own window (Microsoft Edge app mode, separate profile
rem  so it never touches your normal browsing data). Falls back to Chrome, then
rem  to your default browser.
rem ---------------------------------------------------------------------------
setlocal
set "GAME=%~dp0game\index.html"
if not exist "%GAME%" (
  echo Could not find "%GAME%".
  echo Keep Play.cmd next to the "game" folder.
  pause
  exit /b 1
)
set "PROFILE=%LOCALAPPDATA%\KineticLab\browser"
for /f "usebackq delims=" %%U in (`powershell -NoProfile -Command "[Uri]::new($env:GAME).AbsoluteUri"`) do set "URL=%%U"
if not defined URL set "URL=file:///%GAME:\=/%"
set "FLAGS=--app="%URL%" --user-data-dir="%PROFILE%" --start-maximized --no-first-run --no-default-browser-check --autoplay-policy=no-user-gesture-required"

set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (
  start "" "%EDGE%" %FLAGS%
  exit /b 0
)
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (
  start "" "%CHROME%" %FLAGS%
  exit /b 0
)
rem No Chromium browser found: open in the default browser
start "" "%URL%"
exit /b 0
