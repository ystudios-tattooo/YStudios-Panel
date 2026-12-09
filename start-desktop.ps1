$panelDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $panelDir
$env:PATH = "C:\Program Files\nodejs;" + $env:PATH
Start-Process "http://127.0.0.1:3000"
& "C:\Program Files\nodejs\node.exe" server.js
