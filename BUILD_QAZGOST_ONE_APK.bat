@echo off
chcp 65001 >nul
title QazGost One - сборка приложения (все роли и модули, один вход)
setlocal
set "ROOT=%~dp0"
set "OUT=%USERPROFILE%\Downloads"
if not defined JAVA_HOME if exist "C:\Program Files\Android\Android Studio\jbr" set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
if not defined JAVA_HOME if exist "%LOCALAPPDATA%\Programs\Android Studio\jbr" set "JAVA_HOME=%LOCALAPPDATA%\Programs\Android Studio\jbr"
pushd "%ROOT%mobile-one" || goto :fail
if not exist android\local.properties (echo sdk.dir=C:\\Users\\SystemX\\android-sdk> android\local.properties)
call npm install --no-audit --no-fund || goto :fail
call npm run build || goto :fail
call npx cap sync android || goto :fail
pushd android
call gradlew.bat assembleDebug || (popd & goto :fail)
copy /y app\build\outputs\apk\debug\app-debug.apk "%OUT%\QazGost-One-v3.1.apk" >nul
popd
popd
echo   Готово: %OUT%\QazGost-One-v3.1.apk
pause
exit /b 0
:fail
popd
echo   ОШИБКА сборки
pause
exit /b 1
