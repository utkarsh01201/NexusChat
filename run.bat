@echo off
title SwingChat — MongoDB Edition
echo ============================================
echo  SwingChat - Real-Time Chat (Swing + MongoDB)
echo ============================================

echo.
echo [1/2] Compiling...
javac -cp ".;mongo-java-driver-3.12.14.jar" SwingChat.java
if %errorlevel% neq 0 (
    echo  ERROR: Compilation failed.
    pause
    exit /b 1
)
echo  Done!

echo.
echo [2/2] Launching SwingChat...
java -cp ".;mongo-java-driver-3.12.14.jar" SwingChat
