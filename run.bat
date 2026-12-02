@ECHO ON


npm run tauri build

echo %time%
timeout 5 > NUL
echo %time%

src-tauri\target\release\influxadmin.exe
