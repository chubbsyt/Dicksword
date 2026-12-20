@echo off
cd /d "%~dp0"
"%windir%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /platform:x64 /optimize+ /r:System.Security.dll /r:System.Web.Extensions.dll /r:System.Net.Http.dll /r:NAudio.dll /r:Concentus.dll /r:BouncyCastle.Cryptography.dll /r:"%windir%\Microsoft.NET\Framework64\v4.0.30319\System.Runtime.dll" /target:winexe /win32icon:Dicksword.ico /out:Dicksword-Native.exe *.cs
